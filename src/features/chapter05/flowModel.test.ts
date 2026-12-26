// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import {
  PRESETS,
  extractTinyInput,
  simulateLayout,
  type RealTinyFacts,
} from './sandboxModel';
import {
  buildLayoutFlow,
  buildLinkingFlow,
  buildScriptFeatures,
  buildTinySourceMap,
  featureCoversLine,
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
      linkWarnings?: string[];
    }>;
    scenarios?: Array<{ id: string; stderr: string; exitCode: number; command: string }>;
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
  reals: {
    default: realOf('tiny_default'),
    flat: realOf('tiny_flat'),
    lma: realOf('tiny_lma'),
    merge: realOf('tiny_merge'),
  },
  scripts: {
    flat: readText('src/tiny/link_flat.ld'),
    lma: readText('src/tiny/link_lma.ld'),
    merge: readText('src/tiny/link_merge.ld'),
    overflow: readText('src/tiny/link_overflow.ld'),
  },
  sourceText: readText('src/tiny/tiny.S'),
  versionScript: readText('src/greet/greet.map'),
  overflowScenario: tinySample.scenarios?.find((scenario) => scenario.id === 'overflow'),
  commands: {},
} as unknown as TinyScriptData;

describe('flowModel · CH05 single-script flow, source map and annotated features', () => {
  it('describes the real compile → link → layout → ELF flow', () => {
    const stages = buildLinkingFlow(data);
    expect(stages.map((stage) => stage.id)).toEqual(['compile', 'link', 'layout', 'elf']);
    expect(stages[0].title).toContain('tiny.S → tiny.o');
    expect(stages[0].summary).toContain('脚本不改编译结果');
    expect(stages[0].facts.join(' ')).toContain('.text 0x2a');
    expect(stages[0].facts.join(' ')).toContain('R_X86_64_PC32 .rodata − 0x4 @ 0x11');
    expect(stages[0].facts.join(' ')).toContain('无程序头、sh_addr = 0');

    expect(stages[1].summary).toContain('-Wl,-T,src/tiny/link_flat.ld');
    expect(stages[1].facts.join(' ')).toContain('MEMORY：ROM 0x400000 / 0x2000');
    expect(stages[1].facts.join(' ')).toContain('PHDRS：text FLAGS(5)');
    expect(stages[1].facts.join(' ')).toContain('SECTIONS：> ROM :text');

    expect(stages[2].facts.join(' ')).toContain(
      '.text 0x00400000 → .rodata 0x00401000 → .data 0x00402000 → .bss 0x00402010',
    );
    expect(stages[2].facts.join(' ')).toContain('文件偏移 0x1000 / 0x2000 / 0x3000');
    expect(stages[2].facts.join(' ')).toContain('重定位目标 S = .rodata 0x00401000');

    expect(stages[3].facts.join(' ')).toContain('tiny_flat 13864 B');
    expect(stages[3].facts.join(' ')).toContain('3 个 PT_LOAD');
    expect(stages[3].facts.join(' ')).toContain('RW filesz 0x8 / memsz 0x50');
    expect(stages[3].facts.join(' ')).toContain('重定位补丁 eb 0f 00 00');
    expect(stages[3].facts.join(' ')).toContain('退出码 0');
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
    expect(byId.start.note).toContain('write');
    expect(byId.start.note).toContain('exit');
  });

  it('annotates five feature groups inside the single real link_flat.ld script', () => {
    const features = buildScriptFeatures(data);
    expect(features.map((feature) => feature.id)).toEqual([
      'layout-vars',
      'sections-align',
      'data-bss',
      'phdrs',
      'entry-discard',
    ]);
    const byId = Object.fromEntries(features.map((feature) => [feature.id, feature]));
    expect(byId['layout-vars'].evidence).toContain('ROM 0x400000 / 0x2000');
    expect(byId['layout-vars'].evidence).toContain('RAM 0x402000 / 0x2000');
    expect(byId['layout-vars'].evidence).toContain('37 / 37');
    expect(featureCoversLine(byId['layout-vars'], 27)).toBe(true);
    expect(featureCoversLine(byId['layout-vars'], 36)).toBe(true);
    expect(featureCoversLine(byId['layout-vars'], 32)).toBe(false);

    expect(byId['sections-align'].evidence).toContain('.text 0x00400000 · 0x2a（42 B）');
    expect(byId['sections-align'].evidence).toContain('.rodata 0x00401000 · 0x10（16 B）');
    expect(featureCoversLine(byId['sections-align'], 32)).toBe(true);

    expect(byId['data-bss'].evidence).toContain('.bss 0x00402010 · 0x40（64 B，NOBITS）');
    expect(byId['data-bss'].evidence).toContain('filesz 0x8 / memsz 0x50');
    expect(byId['data-bss'].evidence).toContain('0x48');
    expect(featureCoversLine(byId['data-bss'], 41)).toBe(true);

    expect(byId.phdrs.evidence).toContain('3 个 PT_LOAD');
    expect(byId.phdrs.evidence).toContain('R-E 0x00400000');
    expect(byId.phdrs.evidence).toContain('RW- 0x00402000');
    expect(featureCoversLine(byId.phdrs, 20)).toBe(true);

    expect(byId['entry-discard'].evidence).toContain('e_entry 0x00400000');
    expect(byId['entry-discard'].evidence).toContain('eb 0f 00 00');
    expect(byId['entry-discard'].evidence).toContain('退出码 0');
    expect(featureCoversLine(byId['entry-discard'], 46)).toBe(true);
    expect(featureCoversLine(byId['entry-discard'], 10)).toBe(true);
  });

  it('steps through real layout placement for link_flat.ld', () => {
    const flat = simulateLayout(PRESETS.flat, input);
    const steps = buildLayoutFlow(flat, data);
    expect(steps.map((step) => step.id)).toEqual([
      'origin',
      'text',
      'rodata',
      'data',
      'bss',
      'phdrs',
    ]);
    expect(steps[0].title).toContain('. = 0x400000');
    expect(steps[0].reveal).toEqual([]);
    expect(steps[1].reveal).toEqual(['.text']);
    expect(steps[2].title).toContain('ALIGN(0x1000)');
    expect(steps[2].note).toContain('VMA 0x00401000');
    expect(steps[3].title).toContain('. = 0x402000');
    expect(steps[4].note).toContain('VMA 0x00402010');
    expect(steps[4].note).toContain('NOBITS');
    expect(steps[5].reveal).toEqual(['.text', '.rodata', '.data', '.bss']);
    expect(steps[5].title).toContain('3 个 PT_LOAD');
    expect(steps[5].note).toContain('e_entry 0x00400000');

    const failed = simulateLayout({ ...PRESETS.flat, romLength: 0x20n }, input);
    const failedSteps = buildLayoutFlow(failed, data);
    expect(failedSteps).toHaveLength(1);
    expect(failedSteps[0].title).toContain('布局失败');
  });
});
