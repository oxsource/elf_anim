import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const OUT_ROOT = path.join(REPO_ROOT, 'public', 'samples');
export const BASE_IMAGE =
  'ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09';
export const SOURCE_DATE_EPOCH = 1767225600;

/** Deterministic environment for compilers and tools inside the Ubuntu 24.04 container. */
export const BUILD_ENV = {
  ...process.env,
  LC_ALL: 'C',
  LANG: 'C',
  TZ: 'UTC',
  SOURCE_DATE_EPOCH: String(SOURCE_DATE_EPOCH),
  ZERO_AR_DATE: '1',
};

export function firstLine(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: REPO_ROOT, env: BUILD_ENV, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`tool check failed: ${cmd} ${args.join(' ')}\n${result.stderr}`);
  }
  return result.stdout.split('\n')[0].trim();
}

export function collectToolchain() {
  const libcVersion = spawnSync('dpkg-query', ['-W', '-f=${Version}', 'libc6'], {
    cwd: REPO_ROOT,
    env: BUILD_ENV,
    encoding: 'utf8',
  });
  if (libcVersion.status !== 0) throw new Error(`dpkg-query libc6 failed: ${libcVersion.stderr}`);

  return {
    gcc: firstLine('gcc', ['--version']),
    gpp: firstLine('g++', ['--version']),
    ld: firstLine('ld', ['--version']),
    as: firstLine('as', ['--version']),
    ar: firstLine('ar', ['--version']),
    glibc: firstLine('ldd', ['--version']),
    libc6: libcVersion.stdout.trim(),
    node: process.version,
  };
}

/** Replace the absolute repository path so command output stays portable. */
export function normalizeSampleText(text) {
  return text.replaceAll(REPO_ROOT, '<repo>');
}

/**
 * Curated, deterministic excerpt of a real `LD_DEBUG=bindings` run:
 * keep binding events for greet's own symbols and for libgreet.so.1, drop the
 * PID prefix (it changes on every run) and normalize repository paths.
 */
export function filterLdDebugBindings(stderr) {
  const lines = stderr
    .split('\n')
    .map((line) => line.replace(/^\s*\d+:\s?/, ''))
    .filter((line) => {
      if (!line.startsWith('binding file')) return false;
      if (line.includes('libgreet.so.1 [0] to')) return true;
      return /binding file \.\/greet_lazy \[0\] to .*: normal symbol `(greet|greet_version|printf|__libc_start_main|__cxa_finalize)'/.test(
        line,
      );
    })
    .map((line) => normalizeSampleText(line));
  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}

export function collectBaseline() {
  const osRelease = readFileSync('/etc/os-release', 'utf8');
  const pretty = osRelease.match(/^PRETTY_NAME="?([^"\n]+)"?/m);

  // Note: the host/VM kernel is intentionally NOT part of the reproducible
  // manifest baseline — the container image and userland toolchain are pinned,
  // while CI runners and local VMs may use different kernels.
  return {
    image: BASE_IMAGE,
    distro: pretty ? pretty[1] : 'unknown',
    sourceDateEpoch: SOURCE_DATE_EPOCH,
    tools: collectToolchain(),
  };
}
