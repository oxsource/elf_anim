#!/usr/bin/env node
/**
 * Verify public/samples/manifest.json against the real artifacts inside the
 * pinned Ubuntu 24.04 container:
 *   - toolchain baseline matches the manifest
 *   - every artifact/source exists with the recorded size + SHA-256
 *   - readelf / objdump / ar / nm outputs can be reproduced byte-for-byte
 *   - golden facts derived from readelf still match
 *   - every runnable artifact reproduces exit code + stdout/stderr
 *
 * Run inside the container:
 *   node tools/samples/verify.mjs
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  BUILD_ENV,
  OUT_ROOT,
  REPO_ROOT,
  collectBaseline,
  filterLdDebugBindings,
} from './env.mjs';
import { collectFacts } from './readelf.mjs';

const MAX_BUFFER = 64 * 1024 * 1024;
const READELF_ARGS = {
  header: ['-h'],
  programHeaders: ['-lW'],
  sections: ['-SW'],
  symbols: ['-sW'],
  relocations: ['-rW'],
  dynamic: ['-dW'],
  notes: ['-nW'],
  versionInfo: ['-VW'],
};
const ELF_KINDS = new Set(['elf-executable', 'elf-shared', 'elf-object', 'elf-baremetal', 'elf-debug']);

const failures = [];
let checks = 0;

function check(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function normalizeText(text) {
  return text.replaceAll(REPO_ROOT, '<repo>');
}

function runTool(cmd, args, cwd = REPO_ROOT) {
  const result = spawnSync(cmd, args, {
    cwd,
    env: BUILD_ENV,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  if (result.error || result.status !== 0) {
    const detail = result.error ? result.error.message : result.stderr;
    throw new Error(`tool failed: ${cmd} ${args.join(' ')}: ${detail}`);
  }
  return result.stdout;
}

function verifyArtifact(sample, artifact) {
  const label = `${sample.id}/${artifact.path}`;
  const abs = path.resolve(OUT_ROOT, artifact.path);
  if (!abs.startsWith(`${OUT_ROOT}${path.sep}`)) {
    check(false, `${label}: artifact path escapes public/samples`);
    return;
  }
  if (!existsSync(abs)) {
    check(false, `${label}: missing artifact file`);
    return;
  }

  const stat = statSync(abs);
  check(stat.size === artifact.size, `${label}: size ${stat.size} != manifest ${artifact.size}`);
  check(sha256File(abs) === artifact.sha256, `${label}: sha256 mismatch`);

  const relToRepo = `public/samples/${artifact.path}`;

  if (ELF_KINDS.has(artifact.kind)) {
    const contexts = {};
    for (const key of ['header', 'programHeaders', 'sections', 'symbols', 'relocations']) {
      contexts[key] = runTool('readelf', [...READELF_ARGS[key], relToRepo]);
    }
    const dynamic = runTool('readelf', [...READELF_ARGS.dynamic, relToRepo]);
    if (dynamic.includes('Dynamic section')) contexts.dynamic = dynamic;
    const notes = runTool('readelf', [...READELF_ARGS.notes, relToRepo]);
    if (notes.trim().length > 0) contexts.notes = notes;
    for (const key of Object.keys(artifact.readelf)) {
      if (key in contexts) continue;
      if (READELF_ARGS[key]) contexts[key] = runTool('readelf', [...READELF_ARGS[key], relToRepo]);
    }

    check(
      isDeepStrictEqual(Object.keys(contexts).sort(), Object.keys(artifact.readelf).sort()),
      `${label}: readelf context keys changed`,
    );
    for (const key of Object.keys(artifact.readelf)) {
      if (key in contexts) {
        check(contexts[key] === artifact.readelf[key], `${label}: readelf ${key} output changed`);
      }
    }

    const freshFacts = collectFacts(contexts);
    check(isDeepStrictEqual(freshFacts, artifact.facts), `${label}: readelf golden facts changed`);

    if (artifact.objdump) {
      const base = artifact.kind === 'elf-object' ? ['-dr'] : ['-d'];
      const disassembly = runTool('objdump', [...base, '-M', 'intel', '-l', relToRepo]);
      check(
        disassembly === artifact.objdump.disassembly,
        `${label}: objdump disassembly changed`,
      );
    }

    if (artifact.run) {
      const run = spawnSync(abs, artifact.run.args, {
        cwd: path.dirname(abs),
        env: BUILD_ENV,
        encoding: 'utf8',
        maxBuffer: MAX_BUFFER,
      });
      check(run.status === artifact.run.exitCode, `${label}: exit code ${run.status} != ${artifact.run.exitCode}`);
      check(run.stdout === artifact.run.stdout, `${label}: stdout changed`);
      check(run.stderr === artifact.run.stderr, `${label}: stderr changed`);
    }
  } else if (artifact.kind === 'archive') {
    check(artifact.archive !== undefined, `${label}: archive metadata missing`);
    if (artifact.archive) {
      check(runTool('ar', ['t', relToRepo]) === artifact.archive.members, `${label}: ar t changed`);
      check(runTool('nm', ['-s', relToRepo]) === artifact.archive.symbolIndex, `${label}: nm -s changed`);
    }
  } else if (artifact.kind === 'text' || artifact.kind === 'image') {
    // Only existence + hash are checked for text/image artifacts.
  } else {
    check(false, `${label}: unknown artifact kind "${artifact.kind}"`);
  }
}

function verifyScenario(sample, scenario) {
  const label = `${sample.id}/scenario:${scenario.id}`;
  check(Array.isArray(scenario.argv) && scenario.argv.length > 0, `${label}: argv missing`);
  if (!Array.isArray(scenario.argv) || scenario.argv.length === 0) return;
  const [cmd, ...args] = scenario.argv;
  const result = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    env: BUILD_ENV,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  if (result.error) {
    check(false, `${label}: cannot re-run scenario: ${result.error.message}`);
    return;
  }
  check(result.status === scenario.exitCode, `${label}: exit code ${result.status} != ${scenario.exitCode}`);
  check(normalizeText(result.stdout) === scenario.stdout, `${label}: stdout changed`);
  check(normalizeText(result.stderr) === scenario.stderr, `${label}: stderr changed`);
  if (scenario.expect === 'error') {
    check(result.status !== 0, `${label}: expected a failing command`);
    if (scenario.output) {
      check(
        !existsSync(path.resolve(OUT_ROOT, scenario.output)),
        `${label}: failed link left an output file at ${scenario.output}`,
      );
    }
  }
}

function verifyExperiment(sample, experiment) {
  const label = `${sample.id}/experiment:${experiment.id}`;
  check(Array.isArray(experiment.argv) && experiment.argv.length > 0, `${label}: argv missing`);
  if (!Array.isArray(experiment.argv) || experiment.argv.length === 0) return;
  const cwd = path.resolve(OUT_ROOT, experiment.cwd ?? '');
  if (!cwd.startsWith(`${OUT_ROOT}${path.sep}`)) {
    check(false, `${label}: cwd escapes public/samples`);
    return;
  }
  const result = spawnSync(experiment.argv[0], experiment.argv.slice(1), {
    cwd,
    env: { ...BUILD_ENV, ...(experiment.env ?? {}) },
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  if (result.error) {
    check(false, `${label}: cannot re-run experiment: ${result.error.message}`);
    return;
  }
  check(result.status === experiment.exitCode, `${label}: exit code ${result.status} != ${experiment.exitCode}`);
  check(normalizeText(result.stdout) === experiment.stdout, `${label}: stdout changed`);
  check(normalizeText(result.stderr) === experiment.stderr, `${label}: stderr changed`);
}

function verifyLdDebugExcerpt() {
  const cwd = path.join(OUT_ROOT, 'greet');
  const result = spawnSync('./greet_lazy', ['ELF'], {
    cwd,
    env: { ...BUILD_ENV, LD_DEBUG: 'bindings' },
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  if (result.error) {
    check(false, `greet/ld_debug_bindings.txt: cannot re-run LD_DEBUG: ${result.error.message}`);
    return;
  }
  const expectedPath = path.join(cwd, 'ld_debug_bindings.txt');
  if (!existsSync(expectedPath)) {
    check(false, 'greet/ld_debug_bindings.txt: missing file');
    return;
  }
  const fresh = filterLdDebugBindings(result.stderr);
  const stored = readFileSync(expectedPath, 'utf8');
  check(result.status === 0, `greet/ld_debug_bindings.txt: greet_lazy exited ${result.status}`);
  check(fresh.length > 0, 'greet/ld_debug_bindings.txt: filtered LD_DEBUG output is empty');
  check(fresh === stored, 'greet/ld_debug_bindings.txt: filtered LD_DEBUG excerpt changed');
}

function verifySource(sample, source) {
  const label = `${sample.id}/${source.path}`;
  const abs = path.resolve(OUT_ROOT, source.path);
  if (!abs.startsWith(`${OUT_ROOT}${path.sep}`)) {
    check(false, `${label}: source path escapes public/samples`);
    return;
  }
  if (!existsSync(abs)) {
    check(false, `${label}: missing source file`);
    return;
  }
  const stat = statSync(abs);
  check(stat.size === source.size, `${label}: size ${stat.size} != manifest ${source.size}`);
  check(sha256File(abs) === source.sha256, `${label}: sha256 mismatch`);
}

function main() {
  if (!existsSync('/usr/bin/readelf')) {
    throw new Error('verify.mjs must run inside the Ubuntu 24.04 samples container (node tools/samples/verify.mjs)');
  }

  const manifestPath = path.join(OUT_ROOT, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error('public/samples/manifest.json not found; run bash tools/samples/build.sh first');
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

  check(manifest.schemaVersion === 1, `schemaVersion: unexpected ${manifest.schemaVersion}`);
  check(manifest.project === 'elf-anim', `project: unexpected ${manifest.project}`);

  const baseline = collectBaseline();
  check(
    isDeepStrictEqual(baseline, manifest.baseline),
    `toolchain baseline differs from manifest:\n  manifest: ${JSON.stringify(manifest.baseline.tools)}\n  current:  ${JSON.stringify(baseline.tools)}`,
  );

  let artifactCount = 0;
  let elfCount = 0;
  let runnableCount = 0;
  let sourceCount = 0;
  let scenarioCount = 0;
  let experimentCount = 0;

  for (const sample of manifest.samples) {
    for (const source of sample.sources) {
      sourceCount += 1;
      verifySource(sample, source);
    }
    for (const artifact of sample.artifacts) {
      artifactCount += 1;
      if (ELF_KINDS.has(artifact.kind)) elfCount += 1;
      if (artifact.run) runnableCount += 1;
      if (artifact.linkWarnings) {
        check(
          Array.isArray(artifact.linkWarnings) && artifact.linkWarnings.length > 0,
          `${sample.id}/${artifact.path}: linkWarnings must be a non-empty array`,
        );
      }
      verifyArtifact(sample, artifact);
    }
    for (const scenario of sample.scenarios ?? []) {
      scenarioCount += 1;
      verifyScenario(sample, scenario);
    }
    for (const experiment of sample.experiments ?? []) {
      experimentCount += 1;
      verifyExperiment(sample, experiment);
    }
    if (sample.id === 'greet') verifyLdDebugExcerpt();
  }

  if (failures.length > 0) {
    console.error(`\n[verify] FAILED: ${failures.length} problem(s) out of ${checks} checks`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exitCode = 1;
    return;
  }

  console.log(`[verify] OK: ${checks} checks passed`);
  console.log(
    `[verify] ${manifest.samples.length} samples, ${artifactCount} artifacts (${elfCount} ELF), ${sourceCount} sources, ${runnableCount} runnable outputs, ${scenarioCount} failing-link scenarios, ${experimentCount} runtime experiments reproduced`,
  );
  console.log(`[verify] image: ${manifest.baseline.image}`);
  console.log(`[verify] toolchain: ${manifest.baseline.tools.gcc}; ${manifest.baseline.tools.ld}; glibc ${manifest.baseline.tools.libc6}`);
}

try {
  main();
} catch (error) {
  console.error(`\n[verify] ERROR\n${error instanceof Error ? error.stack : error}`);
  process.exitCode = 1;
}
