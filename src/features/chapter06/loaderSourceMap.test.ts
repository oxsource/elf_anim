// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import type { SamplesManifest } from '../../data/samples';
import {
  findEntrySymbol,
  parseEntryInstructions,
  readInterpString,
  type LoaderArtifact,
} from './loaderModel';
import { buildLoaderSourceFile, buildLoaderSourceMap } from './loaderSourceMap';
import type { LoaderArtifactSpec } from './useLoaderData';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;

function loadTinyFlatSpec(): LoaderArtifactSpec {
  const sample = manifest.samples.find((candidate) => candidate.id === 'tiny');
  const artifact = sample?.artifacts.find((candidate) => candidate.id === 'tiny_flat');
  if (!sample || !artifact) throw new Error('tiny_flat missing');
  const bytes = new Uint8Array(
    readFileSync(path.resolve(process.cwd(), 'public/samples', artifact.path)),
  );
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const elf = parsed.value;
  const interp = readInterpString(elf, bytes);
  const entrySymbol = findEntrySymbol(elf);
  const { first, next } = parseEntryInstructions(artifact.objdump?.disassembly, elf.header.entry);
  const loader: LoaderArtifact = {
    id: artifact.id,
    path: artifact.path,
    elf,
    bytes,
    ...(interp ? { interp } : {}),
    ...(entrySymbol ? { entrySymbol } : {}),
    ...(first ? { entryInstr: first } : {}),
    ...(next ? { nextInstr: next } : {}),
  };
  return {
    id: artifact.id,
    path: artifact.path,
    label: 'tiny_flat',
    blurb: '静态 ET_EXEC · 3 个 PT_LOAD',
    artifact,
    elf,
    bytes,
    loader,
    ...(artifact.readelf?.header ? { readelfHeader: artifact.readelf.header } : {}),
    ...(artifact.readelf?.programHeaders
      ? { readelfProgramHeaders: artifact.readelf.programHeaders }
      : {}),
  };
}

describe('chapter 6 source map · tiny.S → tiny_flat', () => {
  it('maps each real tiny.S section to actual tiny_flat sections, PT_LOADs and runtime VAs', () => {
    const source = readFileSync(
      path.resolve(process.cwd(), 'public/samples/src/tiny/tiny.S'),
      'utf8',
    );
    const map = buildLoaderSourceMap(loadTinyFlatSpec());
    expect(map.path).toBe('src/tiny/tiny.S');
    expect(map.items.map((item) => item.id)).toEqual([
      'note-stack',
      'rodata-message',
      'data-magic',
      'bss-scratch',
      'text-start',
    ]);
    const item = (id: string) => map.items.find((candidate) => candidate.id === id)!;

    expect(item('note-stack')).toMatchObject({
      lineStart: 1,
      lineEnd: 1,
      place: '.note.GNU-stack 被丢弃',
      segment: '不进入 tiny_flat · 不占任何 PT_LOAD',
    });
    expect(item('rodata-message')).toMatchObject({
      lineStart: 3,
      lineEnd: 6,
      place: '.rodata 0x401000 · 0x10（16 B）',
      segment: 'PT_LOAD[1] r--p · 文件偏移 0x2000 · 运行时 VA 0x000000401000',
    });
    expect(item('data-magic')).toMatchObject({
      lineStart: 8,
      lineEnd: 11,
      place: '.data 0x402000 · 0x8（8 B）',
      segment: 'PT_LOAD[2] rw-p · 文件偏移 0x3000 · 运行时 VA 0x000000402000',
    });
    expect(item('bss-scratch')).toMatchObject({
      lineStart: 13,
      lineEnd: 16,
      place: '.bss 0x402010 · 0x40（64 B）',
      segment: 'PT_LOAD[2] rw-p · 文件偏移 NOBITS（不占文件字节） · 运行时 VA 0x000000402010',
    });
    expect(item('text-start')).toMatchObject({
      lineStart: 18,
      lineEnd: 31,
      place: '.text 0x400000 · 0x2a（42 B）',
      segment: 'PT_LOAD[0] r-xp · 文件偏移 0x1000 · 运行时 VA 0x000000400000',
    });
    expect(item('text-start').note).toContain('48 c7 c0 01 00 00 00');
    expect(item('text-start').note).toMatch(/mov\s+rax,0x1/);
    expect(item('bss-scratch').note).toContain('SHT_NOBITS');

    const file = buildLoaderSourceFile(loadTinyFlatSpec(), source);
    expect(file.source).toBe(source);
    expect(file.source.trimEnd().split('\n')).toHaveLength(31);
  });
});
