// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import type { SamplesManifest } from '../../data/samples';
import { buildLoaderAnnotations } from './loaderAnnotations';
import {
  buildLoaderTimeline,
  findEntrySymbol,
  parseEntryInstructions,
  readInterpString,
  type LoaderArtifact,
} from './loaderModel';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;

function loadArtifact(id: string): LoaderArtifact {
  for (const sample of manifest.samples) {
    const artifact = sample.artifacts.find((candidate) => candidate.id === id);
    if (!artifact) continue;
    const bytes = new Uint8Array(
      readFileSync(path.resolve(process.cwd(), 'public/samples', artifact.path)),
    );
    const parsed = parseElf(bytes);
    if (!parsed.ok) throw new Error(parsed.error.message);
    const elf = parsed.value;
    const interp = readInterpString(elf, bytes);
    const entrySymbol = findEntrySymbol(elf);
    const { first, next } = parseEntryInstructions(artifact.objdump?.disassembly, elf.header.entry);
    return {
      id: artifact.id,
      path: artifact.path,
      elf,
      bytes,
      ...(interp ? { interp } : {}),
      ...(entrySymbol ? { entrySymbol } : {}),
      ...(first ? { entryInstr: first } : {}),
      ...(next ? { nextInstr: next } : {}),
    };
  }
  throw new Error(`artifact not found: ${id}`);
}

describe('chapter 6 loader annotations · one diagram, every step', () => {
  it('derives the 11 tiny_flat steps with real values and short labels', () => {
    const timeline = buildLoaderTimeline(loadArtifact('tiny_flat'), { aslr: false, seed: 1 });
    const annotations = buildLoaderAnnotations(timeline);
    expect(annotations).toHaveLength(11);
    expect(annotations.map((annotation) => annotation.kind)).toEqual([
      'validate',
      'bias',
      'map-load',
      'map-load',
      'map-load',
      'stack',
      'registers',
      'fetch-fault',
      'walk',
      'tlb-fill',
      'tlb-hit',
    ]);
    expect(annotations.map((annotation) => annotation.index)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
    expect(annotations[0].label).toContain('校验 ELF 头与 3 个程序头');
    expect(annotations[1].label).toBe('决定 load_bias = 0x000000000000');
    expect(annotations[2].label).toBe('映射 LOAD[0] r-xp @ 0x400000');
    expect(annotations[3].label).toBe('映射 LOAD[1] r--p @ 0x401000');
    expect(annotations[4].label).toBe('映射 LOAD[2] rw-p @ 0x402000');
    expect(annotations[2].tone).toBe('code');
    expect(annotations[3].tone).toBe('rodata');
    expect(annotations[4].tone).toBe('data');
    expect(annotations[5].label).toContain('建立初始栈与 auxv（rsp 0x');
    expect(annotations[6].label).toBe('设置寄存器 → e_entry 0x000000400000');
    expect(annotations[7].label).toBe('第一次取指：TLB miss → 页表缺失 P=0');
    expect(annotations[8].label).toBe('缺页处理：补齐 4 级页表 + 分配物理帧');
    expect(annotations[9].label).toBe('重试取指：回填 TLB');
    expect(annotations[10].label).toBe('同页下一条指令：TLB 命中，不访问页表');
    expect(annotations.every((annotation) => annotation.title.length > 0)).toBe(true);
    expect(annotations.every((annotation) => annotation.detail.length > 0)).toBe(true);
  });

  it('derives 14 hello_pie steps including interpreter mapping, handoff and dynamic labels', () => {
    const timeline = buildLoaderTimeline(loadArtifact('hello_pie'), { aslr: false, seed: 1 });
    const annotations = buildLoaderAnnotations(timeline);
    expect(annotations).toHaveLength(14);
    expect(annotations.map((annotation) => annotation.kind)).toEqual([
      'validate',
      'bias',
      'map-load',
      'map-load',
      'map-load',
      'map-load',
      'map-interp',
      'stack',
      'registers',
      'handoff',
      'fetch-fault',
      'walk',
      'tlb-fill',
      'tlb-hit',
    ]);
    const byKind = (kind: string) => annotations.find((annotation) => annotation.kind === kind)!;
    expect(byKind('bias').label).toContain('0x555555554000');
    expect(byKind('map-interp').label).toContain('ld-linux-x86-64.so.2 → AT_BASE');
    expect(byKind('map-interp').tone).toBe('dyn');
    expect(byKind('registers').label).toBe('设置寄存器 → 先跳到解释器入口');
    expect(byKind('handoff').label).toContain('ld.so 交接 → 主程序 e_entry');
    expect(byKind('handoff').label).toContain('0x555555555060');
    expect(byKind('tlb-hit').label).toContain('TLB 命中');
  });

  it('uses the ASLR-chosen load_bias in the bias annotation', () => {
    const timeline = buildLoaderTimeline(loadArtifact('hello_pie'), { aslr: true, seed: 7 });
    const annotations = buildLoaderAnnotations(timeline);
    const bias = annotations.find((annotation) => annotation.kind === 'bias')!;
    expect(bias.label).toBe(
      `决定 load_bias = 0x${timeline.layout.loadBias.toString(16).padStart(12, '0')}`,
    );
    expect(timeline.layout.loadBias).not.toBe(0n);
  });
});
