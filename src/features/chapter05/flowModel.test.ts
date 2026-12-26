// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import { PRESETS, extractTinyInput, simulateLayout, type RealTinyFacts } from './sandboxModel';
import {
  buildFlatSimulation,
  buildScriptLinkSteps,
  buildTinySourceMap,
  stepCoversLine,
} from './flowModel';
import type { TinyScriptData, TinyRealArtifact } from './useTinyScriptData';

const ROOT = path.resolve(process.cwd(), 'public/samples');
const readBytes = (relative: string) => new Uint8Array(readFileSync(path.join(ROOT, relative)));
const readText = (relative: string) => readFileSync(path.join(ROOT, relative), 'utf8');

const manifest = JSON.parse(readText('manifest.json')) as {
  samples: Array<{
    id: string;
    artifacts: Array<{
      id: string;
      path: string;
      size: number;
      facts?: RealTinyFacts;
      readelf?: unknown;
      run?: { exitCode: number; stdout: string };
    }>;
    build: { commands: string[] };
  }>;
};

const tinySample = manifest.samples.find((sample) => sample.id === 'tiny')!;

function realOf(id: string): TinyRealArtifact {
  const artifact = tinySample.artifacts.find((candidate) => candidate.id === id)!;
  const bytes = readBytes(`tiny/${id}`);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    artifact: artifact as unknown as TinyRealArtifact['artifact'],
    bytes,
    elf: parsed.value,
    facts: artifact.facts!,
    readelf: artifact.readelf as TinyRealArtifact['readelf'],
  };
}

const objArtifact = tinySample.artifacts.find((candidate) => candidate.id === 'tiny.o')!;
const objBytes = readBytes('tiny/tiny.o');
const parsedObj = parseElf(objBytes);
if (!parsedObj.ok) throw new Error(parsedObj.error.message);
const input = extractTinyInput(parsedObj.value);

const data = {
  manifest,
  sample: tinySample,
  tinyObj: {
    artifact: objArtifact as unknown as TinyScriptData['tinyObj']['artifact'],
    elf: parsedObj.value,
    bytes: objBytes,
  },
  input,
  flat: realOf('tiny_flat'),
  script: readText('src/tiny/link_flat.ld'),
  sourceText: readText('src/tiny/tiny.S'),
  command: tinySample.build.commands.find((command) => command.includes('link_flat.ld')),
} as unknown as TinyScriptData;

describe('flowModel · one link_flat.ld script mapped to tiny_flat sections and PT_LOADs', () => {
  it('builds six ordered steps from the real script and real ELF facts', () => {
    const simulation = simulateLayout(PRESETS.flat, input);
    expect(buildFlatSimulation(data).ok).toBe(true);
    const steps = buildScriptLinkSteps(data, simulation);
    expect(steps.map((step) => step.id)).toEqual([
      'regions',
      'text',
      'rodata',
      'data-bss',
      'phdrs',
      'entry-discard',
    ]);
    expect(steps.map((step) => step.lineRanges)).toEqual([
      [
        [12, 16],
        [25, 27],
      ],
      [[28, 30]],
      [[32, 34]],
      [[36, 44]],
      [[18, 23]],
      [
        [10, 10],
        [46, 51],
      ],
    ]);
    expect(steps.map((step) => step.reveal)).toEqual([
      [],
      ['.text'],
      ['.text', '.rodata'],
      ['.text', '.rodata', '.data', '.bss'],
      ['.text', '.rodata', '.data', '.bss'],
      ['.text', '.rodata', '.data', '.bss'],
    ]);
    expect(steps.map((step) => step.focusSections)).toEqual([
      [],
      ['.text'],
      ['.rodata'],
      ['.data', '.bss'],
      [],
      [],
    ]);
    expect(steps.map((step) => step.focusSegments)).toEqual([[], [0], [1], [2], [0, 1, 2], []]);
    expect(steps.map((step) => step.focusEntry)).toEqual([false, false, false, false, false, true]);

    expect(steps[0].effect).toContain('ROM 0x00400000 / 0x2000');
    expect(steps[0].effect).toContain('RAM 0x00402000 / 0x2000');
    expect(steps[1].effect).toContain('.text 0x00400000');
    expect(steps[1].effect).toContain('file offset 0x1000');
    expect(steps[1].effect).toContain('R-E LOAD[0]');
    expect(steps[2].note).toContain('ALIGN(0x1000)');
    expect(steps[2].effect).toContain('.rodata 0x00401000');
    expect(steps[2].effect).toContain('R-- LOAD[1]');
    expect(steps[3].note).toContain('. = 0x402000');
    expect(steps[3].effect).toContain('.data 0x00402000');
    expect(steps[3].effect).toContain('.bss 0x00402010');
    expect(steps[3].effect).toContain('filesz 0x8 / memsz 0x50');
    expect(steps[4].title).toContain('3 个 PT_LOAD');
    expect(steps[4].effect).toContain('R-E @ 0x00400000');
    expect(steps[4].effect).toContain('R-- @ 0x00401000');
    expect(steps[4].effect).toContain('RW- @ 0x00402000');
    expect(steps[5].effect).toContain('e_entry 0x00400000');
    expect(steps[5].effect).toContain('PC32 补丁 eb 0f 00 00');
    expect(steps[5].effect).toContain('readelf 37 / 37');

    expect(stepCoversLine(steps[0], 14)).toBe(true);
    expect(stepCoversLine(steps[0], 27)).toBe(true);
    expect(stepCoversLine(steps[1], 29)).toBe(true);
    expect(stepCoversLine(steps[2], 33)).toBe(true);
    expect(stepCoversLine(steps[3], 41)).toBe(true);
    expect(stepCoversLine(steps[4], 20)).toBe(true);
    expect(stepCoversLine(steps[5], 10)).toBe(true);
    expect(stepCoversLine(steps[5], 48)).toBe(true);
    expect(stepCoversLine(steps[0], 1)).toBe(false);
  });

  it('maps the real tiny.S source to tiny_flat sections and segments', () => {
    const file = buildTinySourceMap(data);
    expect(file.path).toBe('src/tiny/tiny.S');
    expect(file.source).toContain('.section .rodata');
    expect(file.source).toContain('_start:');
    expect(file.items.map((item) => item.id)).toEqual(['message', 'magic', 'scratch', 'start']);

    const byId = Object.fromEntries(file.items.map((item) => [item.id, item]));
    expect(byId.message.lineStart).toBe(3);
    expect(byId.message.lineEnd).toBe(6);
    expect(byId.message.place).toBe('.rodata 0x00401000 · 0x10（16 B）');
    expect(byId.message.segment).toBe('PT_LOAD[1] R-- · 文件偏移 0x2000');
    expect(byId.message.note).toContain('R_X86_64_PC32');

    expect(byId.magic.lineStart).toBe(8);
    expect(byId.magic.place).toBe('.data 0x00402000 · 0x8（8 B）');
    expect(byId.magic.segment).toBe('PT_LOAD[2] RW- · 文件偏移 0x3000');
    expect(byId.magic.note).toContain('88 77 66 55 44 33 22 11');

    expect(byId.scratch.place).toBe('.bss 0x00402010 · 0x40（64 B，NOBITS）');
    expect(byId.scratch.segment).toBe('PT_LOAD[2] RW- · filesz 0x8 / memsz 0x50');
    expect(byId.scratch.note).toContain('0x48');

    expect(byId.start.lineStart).toBe(18);
    expect(byId.start.lineEnd).toBe(31);
    expect(byId.start.place).toBe('.text 0x00400000 · 0x2a（42 B）· e_entry');
    expect(byId.start.segment).toBe('PT_LOAD[0] R-E · 文件偏移 0x1000 · 入口 0x00400000');
  });
});
