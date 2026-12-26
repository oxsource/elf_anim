// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import type { SampleReadelfContexts, SamplesManifest } from '../../data/samples';
import {
  analyzeHardening,
  buildFamilyCards,
  buildStripLab,
  type FamilyInput,
  type SecElf,
  type StripLabInput,
} from './secModel';
import { buildOverviewSummary, summarizeFamily, summarizeHardening, summarizeStrip } from './overviewModel';
import type { SecArtifactKey, SecData } from './useSecData';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;

function load(sampleId: string, artifactId: string): { input: SecElf; readelf?: SampleReadelfContexts } {
  const sample = manifest.samples.find((candidate) => candidate.id === sampleId)!;
  const artifact = sample.artifacts.find((candidate) => candidate.id === artifactId)!;
  const bytes = new Uint8Array(readFileSync(path.resolve(process.cwd(), 'public/samples', artifact.path)));
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    input: { id: artifactId, path: artifact.path, label: artifactId, elf: parsed.value, bytes },
    readelf: artifact.readelf,
  };
}

function buildData(): SecData {
  const hardeningIds: SecArtifactKey[] = [
    'greet_lazy',
    'greet',
    'greet_norelro',
    'greet_nopie',
    'greet_hardened',
    'libgreet.so.1',
    'ifunc_demo',
    'tiny_merge',
    'tiny_flat',
  ];
  const stripIds: SecArtifactKey[] = ['runtime', 'runtime_stripped', 'runtime_debuglink', 'runtime.debug'];
  const familyIds: SecArtifactKey[] = [
    'hello.o',
    'tiny_flat',
    'hello_nopie',
    'greet_nopie',
    'hello_pie',
    'greet',
    'runtime',
    'libgreet.so.1',
    'runtime.debug',
  ];
  const artifacts = {} as Record<SecArtifactKey, SecData['artifacts'][SecArtifactKey]>;
  const inputs = {} as Record<SecArtifactKey, SecElf>;
  for (const sample of manifest.samples) {
    for (const artifact of sample.artifacts) {
      if ((hardeningIds as string[]).includes(artifact.id) || (stripIds as string[]).includes(artifact.id) || (familyIds as string[]).includes(artifact.id)) {
        artifacts[artifact.id as SecArtifactKey] = artifact;
        const { input } = load(sample.id, artifact.id);
        inputs[artifact.id as SecArtifactKey] = input;
      }
    }
  }
  const reports = hardeningIds.map((id) => analyzeHardening(inputs[id], artifacts[id].readelf));
  const stripLab = buildStripLab(
    stripIds.map((id) => ({
      ...inputs[id],
      id,
      label: id,
      description: artifacts[id].description ?? '',
    })) satisfies StripLabInput[],
  );
  const familyCards = buildFamilyCards(
    familyIds.map((id) => ({ ...inputs[id], id, caption: artifacts[id].description ?? '' })) satisfies FamilyInput[],
  );
  const calc = manifest.samples.find((sample) => sample.id === 'calc')!;
  const archiveArtifact = calc.artifacts.find((artifact) => artifact.id === 'libcalc.a')!;
  return {
    manifest,
    inputs,
    artifacts,
    hardeningOrder: [],
    reports,
    stripLab,
    stripCommands: [],
    familyCards,
    archive: {
      path: archiveArtifact.path,
      members: archiveArtifact.archive?.members ?? '',
      symbolIndex: archiveArtifact.archive?.symbolIndex ?? '',
    },
  };
}

describe('CH09 overview / summary summary model', () => {
  const data = buildData();

  it('summarizes hardening counts, checks and first-report RELRO from real reports', () => {
    const summary = summarizeHardening(data.reports);
    expect(summary.total).toBe(9);
    expect(summary.checks).toBe(8);
    expect(summary.pass).toBe(4);
    expect(summary.warn).toBe(3);
    expect(summary.info).toBe(1);
    expect(summary.relro).toContain('partial RELRO');
    expect(summary.label).toBe('greet_lazy');
  });

  it('summarizes strip variants with .symtab / .debug_* counts and CRC32 bytes', () => {
    const summary = summarizeStrip(data);
    expect(summary.variantCount).toBe(4);
    expect(summary.symtabLabel).toBe('44 / 无 / 39 / 44');
    expect(summary.debugLabel).toBe('6 / 0 / 0 / 6');
    expect(summary.debuglink?.fileName).toBe('runtime.debug');
    expect(summary.debuglink?.paddingBytes).toBe(2);
    expect(summary.crcBytesHex).toBe('e9 29 af 53');
    expect(summary.debuglink?.crcMatches).toBe(true);
  });

  it('summarizes the family cards and libcalc.a archive members', () => {
    const summary = summarizeFamily(data);
    expect(summary.cardCount).toBe(9);
    expect(summary.archivePath).toBe('calc/libcalc.a');
    expect(summary.archiveMembers).toEqual(['mul.o', 'log.o']);
    expect(summary.categoryCounts.ET_DYN_PIE).toBe(3);
  });

  it('aggregates the overview summary from the full SecData', () => {
    const summary = buildOverviewSummary(data);
    expect(summary.sampleCount).toBe(manifest.samples.length);
    expect(summary.artifactCount).toBe(Object.keys(data.artifacts).length);
    expect(summary.hardening.total).toBe(9);
    expect(summary.strip.variantCount).toBe(4);
    expect(summary.family.cardCount).toBe(9);
  });
});
