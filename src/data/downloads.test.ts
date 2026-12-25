import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SAMPLE_PACKAGE, SPEC_DOWNLOADS } from './downloads';

const DOWNLOADS_ROOT = path.resolve(process.cwd(), 'public', 'downloads');

function sha256File(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

describe('download attachments', () => {
  it('ships the fixed sample package with the recorded size, SHA-256 and ZIP signature', () => {
    const file = path.join(DOWNLOADS_ROOT, SAMPLE_PACKAGE.fileName);
    expect(statSync(file).size).toBe(SAMPLE_PACKAGE.size);
    expect(sha256File(file)).toBe(SAMPLE_PACKAGE.sha256);
    expect(readFileSync(file).subarray(0, 2).toString('latin1')).toBe('PK');
  });

  it('ships every ELF specification PDF with matching metadata', () => {
    expect(SPEC_DOWNLOADS.map((spec) => spec.id)).toEqual(['gabi41', 'x86-64-psabi', 'elf-1.2']);
    for (const spec of SPEC_DOWNLOADS) {
      expect(spec.href).toBe(`./downloads/specs/${spec.fileName}`);
      expect(spec.sha256).toMatch(/^[0-9a-f]{64}$/);
      const file = path.join(DOWNLOADS_ROOT, 'specs', spec.fileName);
      expect(statSync(file).size).toBe(spec.size);
      expect(sha256File(file)).toBe(spec.sha256);
      expect(readFileSync(file).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    }
  });

  it('keeps the fixed package layout counts and chapter-3 / chapter-10 paths consistent', () => {
    const sourceCount = SAMPLE_PACKAGE.familiesList.reduce(
      (sum, family) => sum + family.sourceCount,
      0,
    );
    expect(sourceCount).toBe(SAMPLE_PACKAGE.sourceCount);
    expect(SAMPLE_PACKAGE.familiesList.map((family) => family.dir)).toEqual([
      'src/hello/',
      'src/pipeline/',
      'src/calc/',
      'src/tiny/',
      'src/greet/',
      'src/runtime/',
    ]);
    // README.md + manifest.json + 30 sources + 52 artifacts
    expect(SAMPLE_PACKAGE.entries).toBe(
      SAMPLE_PACKAGE.sourceCount + SAMPLE_PACKAGE.artifactCount + 2,
    );
    expect(SAMPLE_PACKAGE.tree.join('\n')).toContain('src/hello/hello.c');
    expect(SAMPLE_PACKAGE.tree.join('\n')).toContain('src/pipeline/pipeline.c');
  });
});
