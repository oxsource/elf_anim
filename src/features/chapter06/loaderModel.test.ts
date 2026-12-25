// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import type { SamplesManifest } from '../../data/samples';
import {
  INTERP_FIXED_BASE,
  PAGE_SIZE,
  PIE_FIXED_BASE,
  STACK_FIXED_TOP,
  TLB_CAPACITY,
  accessPage,
  alignDown,
  buildLoaderLayout,
  buildLoaderTimeline,
  buildPageLabTargets,
  findEntrySymbol,
  parseEntryInstructions,
  readInterpString,
  walkPageTable,
  type LoaderArtifact,
  type LoaderLayout,
} from './loaderModel';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;

function loadArtifact(id: string): LoaderArtifact {
  for (const sample of manifest.samples) {
    const artifact = sample.artifacts.find((candidate) => candidate.id === id);
    if (!artifact) continue;
    const bytes = readFileSync(path.resolve(process.cwd(), 'public/samples', artifact.path));
    const parsed = parseElf(new Uint8Array(bytes));
    if (!parsed.ok) throw new Error(parsed.error.message);
    const elf = parsed.value;
    const interp = readInterpString(elf, new Uint8Array(bytes));
    const entrySymbol = findEntrySymbol(elf);
    const { first, next } = parseEntryInstructions(
      artifact.objdump?.disassembly,
      elf.header.entry,
    );
    return {
      id: artifact.id,
      path: artifact.path,
      elf,
      bytes: new Uint8Array(bytes),
      ...(interp ? { interp } : {}),
      ...(entrySymbol ? { entrySymbol } : {}),
      ...(first ? { entryInstr: first } : {}),
      ...(next ? { nextInstr: next } : {}),
    };
  }
  throw new Error(`artifact not found: ${id}`);
}

const IDS = ['tiny_flat', 'tiny_merge', 'hello_pie', 'hello_nopie', 'greet'];
const artifacts = new Map(IDS.map((id) => [id, loadArtifact(id)]));

function layoutOf(id: string, aslr = false, seed = 7): LoaderLayout {
  return buildLoaderLayout(artifacts.get(id)!, { aslr, seed });
}

describe('loader model · real ELF mappings', () => {
  it('maps every real PT_LOAD with aligned, congruent, non-overlapping VMAs and .bss zero fill', () => {
    for (const id of IDS) {
      const artifact = artifacts.get(id)!;
      const layout = layoutOf(id);
      const realLoads = artifact.elf.programHeaders.filter((program) => program.type === 1);
      expect(layout.loads).toHaveLength(realLoads.length);

      for (const load of layout.loads) {
        const real = realLoads.find((program) => program.index === load.index)!;
        expect(load.congruent).toBe(true);
        expect(load.runtimeStart).toBe(layout.loadBias + real.vaddr);
        expect(load.mapStart % PAGE_SIZE).toBe(0n);
        expect(load.mapEnd % PAGE_SIZE).toBe(0n);
        expect(load.mapStart).toBeLessThanOrEqual(load.runtimeStart);
        expect(load.mapEnd).toBeGreaterThanOrEqual(load.runtimeStart + real.memsz);
        expect(load.zeroFillBytes).toBe(real.memsz - real.filesz);
        expect(load.perms).toBe(
          `${real.flags & 4 ? 'r' : '-'}${real.flags & 2 ? 'w' : '-'}${real.flags & 1 ? 'x' : '-'}p`,
        );
        if (real.memsz > real.filesz) {
          expect(load.zeroFillBytes).toBeGreaterThan(0n);
          expect(load.tailZeroSize > 0n || load.anonPageCount > 0).toBe(true);
        }
      }

      // All VMAs (LOADs + interp + vDSO + stack) must not overlap.
      const sorted = [...layout.mappings].sort((a, b) => (a.start < b.start ? -1 : 1));
      for (let i = 1; i < sorted.length; i += 1) {
        expect(sorted[i - 1].end <= sorted[i].start).toBe(true);
      }

      // Entry address is inside an executable PT_LOAD mapping and in the file-backed range.
      const entryLoad = layout.loads.find((load) => load.index === layout.entry.loadIndex)!;
      expect(entryLoad.flags & 1).toBe(1);
      expect(layout.entry.va).toBe(layout.loadBias + artifact.elf.header.entry);
      expect(layout.entry.va).toBeGreaterThanOrEqual(entryLoad.runtimeStart);
      expect(layout.entry.va).toBeLessThan(entryLoad.runtimeStart + entryLoad.filesz);
      expect(layout.entry.pageVa).toBe(alignDown(layout.entry.va, PAGE_SIZE));
      expect(entryLoad.sectionNames.length).toBeGreaterThan(0);

      // The objdump entry bytes are checked against the real file bytes at e_entry.
      if (layout.entry.firstInstr) {
        expect(layout.entry.fileOffset).not.toBeNull();
        const start = Number(layout.entry.fileOffset!);
        const slice = artifact.bytes.subarray(start, start + layout.entry.firstInstr.length);
        const fromFile = Array.from(slice)
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join(' ');
        expect(fromFile).toBe(layout.entry.firstInstr.bytesHex);
      }

      // The interpreter string read from the real PT_INTERP bytes matches readelf's output.
      if (layout.interp) {
        const manifestArtifact = manifest.samples
          .flatMap((sample) => sample.artifacts)
          .find((candidate) => candidate.id === id)!;
        expect(manifestArtifact.readelf?.programHeaders).toContain(
          `[Requesting program interpreter: ${layout.interp.path}]`,
        );
      }
    }
  });

  it('keeps concrete real facts for tiny_flat, tiny_merge, hello_pie and hello_nopie', () => {
    const flat = layoutOf('tiny_flat');
    expect(flat.isEtDyn).toBe(false);
    expect(flat.isPie).toBe(false);
    expect(flat.isDynamic).toBe(false);
    expect(flat.interp).toBeUndefined();
    expect(flat.loadBias).toBe(0n);
    expect(flat.entrySymbol).toBe('_start');
    expect(flat.entry.va).toBe(0x400000n);
    expect(flat.entry.firstInstr?.mnemonic).toContain('mov');
    expect(flat.loads.map((load) => load.mappingId)).toEqual(['load-0', 'load-1', 'load-2']);
    expect(flat.loads[0].mapStart).toBe(0x400000n);
    expect(flat.loads[0].mapEnd).toBe(0x401000n);
    expect(flat.loads[0].perms).toBe('r-xp');
    expect(flat.loads[1].mapStart).toBe(0x401000n);
    expect(flat.loads[1].perms).toBe('r--p');
    expect(flat.loads[2].mapStart).toBe(0x402000n);
    expect(flat.loads[2].mapEnd).toBe(0x403000n);
    expect(flat.loads[2].zeroFillBytes).toBe(0x48n);
    expect(flat.loads[2].tailZeroSize).toBe(0xff8n);
    expect(flat.loads[2].perms).toBe('rw-p');
    expect(flat.stackHasGnuStack).toBe(false);
    const stackMapping = flat.mappings.find((mapping) => mapping.id === 'stack')!;
    expect(stackMapping.perms).toBe('rw-p');
    expect(stackMapping.start).toBe(STACK_FIXED_TOP - 2n * PAGE_SIZE);
    expect(stackMapping.end).toBe(STACK_FIXED_TOP);

    const merge = layoutOf('tiny_merge');
    expect(merge.loads).toHaveLength(1);
    expect(merge.loads[0].flags).toBe(7);
    expect(merge.loads[0].perms).toBe('rwxp');
    expect(merge.mappings.find((mapping) => mapping.id === 'load-0')!.severity).toBe('rwx');
    expect(merge.mappings.find((mapping) => mapping.id === 'load-0')!.pteWritable).toBe(true);
    expect(merge.mappings.find((mapping) => mapping.id === 'load-0')!.pteNx).toBe(false);

    const pie = layoutOf('hello_pie');
    expect(pie.elfTypeName).toBe('ET_DYN');
    expect(pie.isEtDyn).toBe(true);
    expect(pie.isDynamic).toBe(true);
    expect(pie.isPie).toBe(true);
    expect(pie.df1Pie).toBe(true);
    expect(pie.interp?.path).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(pie.loadBias).toBe(PIE_FIXED_BASE);
    expect(pie.entry.va).toBe(PIE_FIXED_BASE + pie.realEntry);
    expect(pie.realEntry).toBe(0x1060n);
    expect(pie.entry.firstInstr?.mnemonic).toBe('endbr64');
    expect(pie.entry.firstInstr?.bytesHex).toBe('f3 0f 1e fa');
    expect(pie.loads).toHaveLength(4);
    expect(pie.interp?.base).toBe(INTERP_FIXED_BASE);
    expect(pie.auxv.find((entry) => entry.name === 'AT_PHDR')?.value).toBe(PIE_FIXED_BASE + 0x40n);
    expect(pie.auxv.find((entry) => entry.name === 'AT_PHDR')?.source).toBe('real');
    expect(pie.stackHasGnuStack).toBe(true);
    expect(pie.stackExecutable).toBe(false);

    const nopie = layoutOf('hello_nopie');
    expect(nopie.elfTypeName).toBe('ET_EXEC');
    expect(nopie.isPie).toBe(false);
    expect(nopie.isDynamic).toBe(true);
    expect(nopie.df1Pie).toBe(false);
    expect(nopie.loadBias).toBe(0n);
    expect(nopie.realEntry).toBe(0x401050n);
    expect(nopie.entry.va).toBe(0x401050n);
    expect(nopie.auxv.find((entry) => entry.name === 'AT_PHDR')?.value).toBe(0x400040n);
    expect(nopie.interp?.path).toBe('/lib64/ld-linux-x86-64.so.2');

    const greet = layoutOf('greet');
    expect(greet.isPie).toBe(true);
    expect(greet.df1Pie).toBe(true);
    expect(greet.entrySymbol).toBe('_start');
    expect(greet.realEntry).toBe(0x10a0n);
  });

  it('links real SHF_ALLOC sections to the containing PT_LOAD and runtime address', () => {
    const flat = layoutOf('tiny_flat');
    const byName = new Map(flat.sections.map((section) => [section.name, section]));
    expect(byName.get('.text')?.segmentIndex).toBe(0);
    expect(byName.get('.text')?.runtimeStart).toBe(0x400000n);
    expect(byName.get('.rodata')?.segmentIndex).toBe(1);
    expect(byName.get('.rodata')?.runtimeStart).toBe(0x401000n);
    expect(byName.get('.data')?.segmentIndex).toBe(2);
    expect(byName.get('.data')?.runtimeStart).toBe(0x402000n);
    expect(byName.get('.bss')?.segmentIndex).toBe(2);
    expect(byName.get('.bss')?.nobits).toBe(true);
    expect(byName.get('.bss')?.runtimeStart).toBe(0x402010n);
    expect(byName.get('.symtab')?.alloc).toBe(false);
    expect(byName.get('.symtab')?.segmentIndex).toBeNull();

    for (const id of IDS) {
      const layout = layoutOf(id);
      for (const section of layout.sections) {
        if (section.segmentIndex === null || !section.alloc) continue;
        const load = layout.loads.find((candidate) => candidate.index === section.segmentIndex)!;
        expect(section.addr).toBeGreaterThanOrEqual(load.vaddr);
        expect(section.addr + section.size).toBeLessThanOrEqual(load.vaddr + load.memsz);
        expect(section.runtimeStart).toBe(layout.loadBias + section.addr);
      }
    }

    const pie = layoutOf('hello_pie');
    const text = pie.sections.find((section) => section.name === '.text')!;
    const execLoad = pie.loads.find((load) => load.sectionNames.includes('.text'))!;
    expect(text.segmentIndex).toBe(execLoad.index);
    expect(execLoad.sectionNames).toContain('.text');
    const bss = pie.sections.find((section) => section.name === '.bss')!;
    expect(bss.segmentIndex).toBe(pie.loads[3].index);
    expect(bss.nobits).toBe(true);
  });
});

describe('loader model · ASLR, PIE and auxv', () => {
  it('randomizes only ET_DYN main bias, while stack / interpreter still vary for ET_EXEC', () => {
    const pieOff = layoutOf('hello_pie', false, 1);
    const pieOn = layoutOf('hello_pie', true, 1);
    const pieOnAgain = layoutOf('hello_pie', true, 1);
    const pieOnSeed2 = layoutOf('hello_pie', true, 2);

    expect(pieOff.loadBias).toBe(PIE_FIXED_BASE);
    expect(pieOn.loadBias).not.toBe(PIE_FIXED_BASE);
    expect(pieOn.loadBias % PAGE_SIZE).toBe(0n);
    expect(pieOn.loadBias).toBe(pieOnAgain.loadBias);
    expect(pieOn.loadBias).not.toBe(pieOnSeed2.loadBias);
    expect(pieOn.entry.va).toBe(pieOn.loadBias + pieOn.realEntry);
    expect(pieOn.entry.va).not.toBe(pieOnSeed2.entry.va);
    expect(pieOn.interp!.base % PAGE_SIZE).toBe(0n);
    expect(pieOn.interp!.base).not.toBe(pieOff.interp!.base);
    expect(pieOn.bases.stackTop).not.toBe(pieOff.bases.stackTop);
    expect(pieOn.bases.stackTop).not.toBe(pieOnSeed2.bases.stackTop);
    expect(pieOn.auxv.find((entry) => entry.name === 'AT_ENTRY')?.value).toBe(pieOn.entry.va);
    expect(pieOn.auxv.find((entry) => entry.name === 'AT_BASE')?.value).toBe(pieOn.interp!.base);
    expect(pieOn.auxv.find((entry) => entry.name === 'AT_ENTRY')?.source).toBe('real');

    const nopieOff = layoutOf('hello_nopie', false, 1);
    const nopieOn = layoutOf('hello_nopie', true, 1);
    const nopieSeed2 = layoutOf('hello_nopie', true, 2);
    expect(nopieOn.loadBias).toBe(0n);
    expect(nopieOn.entry.va).toBe(nopieOff.entry.va);
    expect(nopieOn.auxv.find((entry) => entry.name === 'AT_ENTRY')?.value).toBe(0x401050n);
    expect(nopieOn.interp!.base).not.toBe(nopieOff.interp!.base);
    expect(nopieOn.interp!.base).not.toBe(nopieSeed2.interp!.base);
    expect(nopieOn.bases.stackTop).not.toBe(nopieOff.bases.stackTop);
    expect(nopieOn.bases.stackTop).not.toBe(nopieSeed2.bases.stackTop);

    const flatOff = layoutOf('tiny_flat', false, 1);
    const flatOn = layoutOf('tiny_flat', true, 1);
    expect(flatOn.loadBias).toBe(0n);
    expect(flatOn.entry.va).toBe(0x400000n);
    expect(flatOn.bases.stackTop).not.toBe(flatOff.bases.stackTop);
    expect(flatOn.auxv.find((entry) => entry.name === 'AT_BASE')?.value).toBe(0n);
    expect(flatOff.auxv.find((entry) => entry.name === 'AT_BASE')?.value).toBe(0n);
    expect(flatOn.auxv.find((entry) => entry.name === 'AT_PHDR')?.value).toBe(0n);
    expect(flatOn.auxv.find((entry) => entry.name === 'AT_PHDR')?.source).toBe('sim');
  });

  it('builds a 16-byte aligned initial stack with argc/argv/envp/auxv and real AT_* fields', () => {
    const pie = layoutOf('hello_pie', true, 5);
    const { stack, auxv } = pie;
    expect(stack.rsp % 16n).toBe(0n);
    expect(stack.top % PAGE_SIZE).toBe(0n);
    expect(stack.start).toBe(stack.top - 2n * PAGE_SIZE);
    expect(stack.rsp).toBeGreaterThanOrEqual(stack.top - PAGE_SIZE);
    expect(stack.pages).toEqual([stack.start, stack.top - PAGE_SIZE]);
    expect(stack.words[0].addr).toBe(stack.rsp);
    expect(stack.words[0].kind).toBe('argc');
    expect(stack.words[0].value).toBe(1n);
    expect(stack.words[1].kind).toBe('argv');
    expect(stack.words[1].value).toBeGreaterThanOrEqual(stack.start);
    expect(stack.words[1].value).toBeLessThan(stack.top);
    expect(stack.words.some((word) => word.kind === 'auxv-type')).toBe(true);
    expect(stack.rsp + BigInt(stack.words.length) * 8n).toBeLessThanOrEqual(stack.lowestStringAddr);
    expect(stack.words.every((word, index) => word.addr === stack.rsp + BigInt(index) * 8n)).toBe(true);
    expect(auxv[auxv.length - 1].name).toBe('AT_NULL');
    expect(auxv.find((entry) => entry.name === 'AT_PHENT')?.value).toBe(56n);
    expect(auxv.find((entry) => entry.name === 'AT_PHNUM')?.value).toBe(13n);
    expect(auxv.find((entry) => entry.name === 'AT_PAGESZ')?.value).toBe(4096n);
    expect(auxv.find((entry) => entry.name === 'AT_RANDOM')?.value).toBe(stack.randomAddr);
    expect(auxv.find((entry) => entry.name === 'AT_EXECFN')?.value).toBeGreaterThanOrEqual(stack.start);
    expect(stack.strings.some((item) => item.text === 'x86_64')).toBe(true);
    expect(stack.strings.some((item) => item.text.includes('hello_pie'))).toBe(true);
    expect(stack.strings.find((item) => item.kind === 'random')?.hex?.split(' ')).toHaveLength(16);
    // ASLR off keeps the random bytes deterministic and stack fixed.
    const fixed = layoutOf('hello_pie', false, 99);
    expect(fixed.stack.rsp).toBe(layoutOf('hello_pie', false, 1).stack.rsp);
  });

  it('exposes the real page-table lab targets for each artifact', () => {
    const ids = new Set(buildPageLabTargets(layoutOf('tiny_flat')).map((target) => target.id));
    expect(ids).toEqual(new Set(['entry', 'rodata', 'data', 'stack']));
    const pieLayout = layoutOf('hello_pie', true, 3);
    const pieTargets = buildPageLabTargets(pieLayout);
    const entry = pieTargets.find((target) => target.id === 'entry')!;
    expect(entry.va).toBe(pieLayout.entry.va);
    expect(entry.pageVa).toBe(pieLayout.entry.pageVa);
    expect(pieTargets.every((target) => target.va >= target.pageVa && target.va < target.pageVa + PAGE_SIZE)).toBe(true);
    expect(buildPageLabTargets(layoutOf('tiny_merge')).map((target) => target.id)).toEqual(['entry', 'stack']);
  });
});

describe('loader model · timeline, page table walk and TLB', () => {
  it('walks 4 levels and reconstructs the virtual and physical address', () => {
    const timeline = buildLoaderTimeline(artifacts.get('tiny_flat')!, { aslr: false, seed: 1 });
    const layout = timeline.layout;
    const entryWalk = walkPageTable(timeline.finalPageState.root, layout.entry.va);
    expect(entryWalk.present).toBe(true);
    expect(entryWalk.steps).toHaveLength(4);
    expect(entryWalk.steps.map((step) => step.level)).toEqual(['PML4', 'PDPT', 'PD', 'PT']);
    expect(entryWalk.steps.every((step) => step.present && !step.skipped && !step.failedHere)).toBe(true);

    const rebuilt =
      (BigInt(entryWalk.steps[0].entryIndex) << 39n) |
      (BigInt(entryWalk.steps[1].entryIndex) << 30n) |
      (BigInt(entryWalk.steps[2].entryIndex) << 21n) |
      (BigInt(entryWalk.steps[3].entryIndex) << 12n) |
      entryWalk.pageOffset;
    expect(rebuilt).toBe(layout.entry.va);
    expect(entryWalk.vpn).toBe(layout.entry.va >> 12n);
    const leaf = entryWalk.steps[3].entry!;
    expect(leaf.kind).toBe('leaf');
    if (leaf.kind === 'leaf') {
      expect(entryWalk.frameIndex).toBe(leaf.frameIndex);
      expect(entryWalk.physAddr).toBe(leaf.physBase + entryWalk.pageOffset);
      expect(leaf.flags).toEqual({ writable: false, user: true, nx: false });
      expect(entryWalk.steps[3].entryPhysAddr).toBe(
        entryWalk.steps[3].tablePhysBase + BigInt(entryWalk.steps[3].entryIndex) * 8n,
      );
      expect(entryWalk.steps[0].tablePhysBase).toBe(timeline.finalPageState.root.physBase);
      expect(entryWalk.steps[1].tablePhysBase).toBe(
        entryWalk.steps[0].entry?.kind === 'branch' ? entryWalk.steps[0].entry.child.physBase : 0n,
      );
    }
    expect(entryWalk.physAddr).toBe(
      layout.entry.firstInstr ? timeline.finalPageState.frames.find((f) => f.index === entryWalk.frameIndex)!.physBase + layout.entry.pageOffset : 0n,
    );
  });

  it('produces the expected execve timeline for static tiny_flat and dynamic hello_pie', () => {
    const flat = buildLoaderTimeline(artifacts.get('tiny_flat')!, { aslr: false, seed: 1 });
    expect(flat.steps.map((step) => step.id)).toEqual([
      'validate',
      'bias',
      'map-0',
      'map-1',
      'map-2',
      'stack',
      'registers',
      'fetch-fault',
      'walk',
      'tlb-fill',
      'tlb-hit',
    ]);
    const pie = buildLoaderTimeline(artifacts.get('hello_pie')!, { aslr: true, seed: 1 });
    expect(pie.steps.map((step) => step.id)).toEqual([
      'validate',
      'bias',
      'map-2',
      'map-3',
      'map-4',
      'map-5',
      'map-interp',
      'stack',
      'registers',
      'handoff',
      'fetch-fault',
      'walk',
      'tlb-fill',
      'tlb-hit',
    ]);

    // mappedIds only grow within a timeline, and every snapshot keeps its layout reference.
    for (const [timeline, steps] of [
      [flat, flat.steps],
      [pie, pie.steps],
    ] as const) {
      let previousMapped = 0;
      for (const step of steps) {
        expect(step.snapshot.layout).toBe(timeline.layout);
        expect(step.index).toBe(steps.indexOf(step));
        expect(step.snapshot.mappedIds.length).toBeGreaterThanOrEqual(previousMapped);
        previousMapped = step.snapshot.mappedIds.length;
      }
      expect(previousMapped).toBe(timeline.layout.mappings.length);
    }
    expect(flat.steps[0].snapshot.mappedIds).toEqual([]);
    expect(flat.steps[0].snapshot.registers.ready).toBe(false);
    expect(flat.steps[5].snapshot.stackReady).toBe(true);
    expect(flat.steps[5].snapshot.mappedIds).toEqual(['load-0', 'load-1', 'load-2', 'stack', 'vdso']);
    expect(pie.steps[7].id).toBe('stack');
    expect(pie.steps[6].snapshot.mappedIds).toContain('interp');
    expect(pie.steps[7].snapshot.mappedIds).toContain('stack');
    expect(pie.steps[pie.steps.length - 1].snapshot.mappedIds).toContain('interp');

    // Static registers jump straight to e_entry with rdx = 0.
    const flatRegisters = flat.steps.find((step) => step.id === 'registers')!;
    expect(flatRegisters.snapshot.registers.ready).toBe(true);
    expect(flatRegisters.snapshot.registers.rip).toBe(0x400000n);
    expect(flatRegisters.snapshot.registers.rdx).toBe(0n);
    expect(flatRegisters.snapshot.registers.rsp).toBe(flat.layout.stack.rsp);
    expect(flat.steps.find((step) => step.id === 'handoff')).toBeUndefined();

    // Dynamic registers start at the simulated interpreter entry, then hand off to main e_entry.
    const pieRegisters = pie.steps.find((step) => step.id === 'registers')!;
    const pieHandoff = pie.steps.find((step) => step.id === 'handoff')!;
    expect(pieRegisters.snapshot.registers.rip).toBe(pie.layout.interp!.entrySim);
    expect(pieRegisters.snapshot.registers.rdx).toBe(pie.layout.interp!.rtldFiniSim);
    expect(pieHandoff.snapshot.registers.rip).toBe(pie.layout.entry.va);
    expect(pieHandoff.snapshot.registers.rdx).toBe(pie.layout.interp!.rtldFiniSim);

    // First fetch faults with stack pages already mapped (2 frames, no TLB).
    const fetch = flat.steps.find((step) => step.id === 'fetch-fault')!;
    expect(fetch.snapshot.faults).toBe(1);
    expect(fetch.snapshot.walk?.present).toBe(false);
    expect(fetch.snapshot.walk?.failedAt).toBeDefined();
    expect(fetch.snapshot.pageState.frames).toHaveLength(2);
    expect(fetch.snapshot.pageState.tlb).toHaveLength(0);
    expect(fetch.snapshot.trace?.kind).toBe('tlb-miss');

    // Walk step installs tables + frame but does not fill the TLB yet.
    const walkStep = flat.steps.find((step) => step.id === 'walk')!;
    expect(walkStep.snapshot.walk?.present).toBe(true);
    expect(walkStep.snapshot.walk?.failedAt).toBeUndefined();
    expect(walkStep.snapshot.walk?.steps.every((step) => step.present)).toBe(true);
    expect(walkStep.snapshot.pageState.frames).toHaveLength(3);
    expect(walkStep.snapshot.pageState.tlb).toHaveLength(0);
    expect(walkStep.snapshot.trace?.kind).toBe('fault-handled');

    // TLB fill + next same-page fetch hit.
    const fill = flat.steps.find((step) => step.id === 'tlb-fill')!;
    expect(fill.snapshot.pageState.tlb).toHaveLength(1);
    expect(fill.snapshot.pageState.tlb[0].pageVa).toBe(flat.layout.entry.pageVa);
    expect(fill.snapshot.pageState.tlb[0].frameIndex).toBe(walkStep.snapshot.walk?.frameIndex);
    expect(fill.snapshot.trace?.kind).toBe('tlb-fill');

    const hit = flat.steps.find((step) => step.id === 'tlb-hit')!;
    expect(hit.snapshot.trace?.kind).toBe('tlb-hit');
    const trace = hit.snapshot.trace!;
    if (trace.kind === 'tlb-hit') {
      expect(trace.va).toBe(flat.layout.entry.va + BigInt(flat.layout.entry.firstInstrSize));
      expect(trace.pageVa).toBe(flat.layout.entry.pageVa);
      expect(trace.frameIndex).toBe(fill.snapshot.pageState.tlb[0].frameIndex);
      const fillTrace = fill.snapshot.trace!;
      if (fillTrace.kind === 'tlb-fill') {
        expect(trace.physAddr - fillTrace.physAddr).toBe(BigInt(flat.layout.entry.firstInstrSize));
      }
    }
    expect(hit.snapshot.pageState.tlb).toHaveLength(1);

    // Invariant: physical frames never exceed pages referenced by page tables + TLB.
    expect(flat.finalPageState.frames).toHaveLength(3);
    expect(pie.finalPageState.frames).toHaveLength(3); // 2 stack pages + entry page (ld.so tables not modelled)
  });

  it('handles TLB miss on present PTE, demand faults, protection faults and permission checks', () => {
    const timeline = buildLoaderTimeline(artifacts.get('tiny_flat')!, { aslr: false, seed: 1 });
    const { layout } = timeline;
    let state = timeline.finalPageState;
    const targets = buildPageLabTargets(layout);
    const rodata = targets.find((target) => target.id === 'rodata')!;
    const data = targets.find((target) => target.id === 'data')!;
    const stack = targets.find((target) => target.id === 'stack')!;

    // .rodata page is not present yet: walk stops at PT, demand fault installs it.
    const before = walkPageTable(state.root, rodata.va);
    expect(before.present).toBe(false);
    expect(before.failedAt).toBe('PT');
    expect(before.steps[3].failedHere).toBe(true);

    const framesBefore = state.frames.length;
    const fault = accessPage(state, layout, rodata.va, 'read');
    expect(fault.outcome).toBe('demand-fault');
    expect(fault.tlbHit).toBe(false);
    expect(fault.fault).toBe('demand');
    expect(fault.walkBefore.present).toBe(false);
    expect(fault.walkAfter?.present).toBe(true);
    expect(fault.frame?.index).toBe(framesBefore);
    expect(fault.physAddr).toBe(fault.frame!.physBase + (rodata.va & 0xfffn));
    expect(fault.flags).toEqual({ writable: false, user: true, nx: true });
    state = fault.state;
    expect(state.frames).toHaveLength(framesBefore + 1);
    expect(state.tlb.map((entry) => entry.pageVa)).toContain(rodata.pageVa);

    // Second read hits TLB; writing a read-only page raises a protection fault without changing state.
    const hit = accessPage(state, layout, rodata.va, 'read');
    expect(hit.outcome).toBe('tlb-hit');
    expect(hit.physAddr).toBe(fault.physAddr);
    const writeDenied = accessPage(state, layout, rodata.va, 'write');
    expect(writeDenied.outcome).toBe('protection-fault');
    expect(writeDenied.fault).toBe('protection');
    expect(writeDenied.state).toBe(state);
    expect(writeDenied.message).toContain('Writable=0');

    // .data page is writable, NX: write succeeds, exec is denied after mapping.
    const writeData = accessPage(state, layout, data.va, 'write');
    expect(writeData.outcome).toBe('demand-fault');
    expect(writeData.flags).toEqual({ writable: true, user: true, nx: true });
    state = writeData.state;
    const execDenied = accessPage(state, layout, data.va, 'exec');
    expect(execDenied.outcome).toBe('protection-fault');
    expect(execDenied.fault).toBe('protection');
    expect(execDenied.flags).toEqual({ writable: true, user: true, nx: true });
    expect(execDenied.state).toBe(state);
    expect(execDenied.message).toContain('NX');

    // Stack page PTE already exists (kernel wrote initial stack), but TLB was flushed at execve.
    const stackRead = accessPage(state, layout, stack.va, 'write');
    expect(stackRead.outcome).toBe('tlb-miss-walk-hit');
    expect(stackRead.tlbHit).toBe(false);
    expect(stackRead.walkBefore.present).toBe(true);
    expect(stackRead.fault).toBeUndefined();
    state = stackRead.state;
    const stackHit = accessPage(state, layout, stack.va, 'read');
    expect(stackHit.outcome).toBe('tlb-hit');
    expect(stackHit.tlbHit).toBe(true);

    // Unmapped address → segfault, state unchanged.
    const seg = accessPage(state, layout, 0xdeadbeef000n, 'read');
    expect(seg.outcome).toBe('segfault');
    expect(seg.fault).toBe('segfault');
    expect(seg.state).toBe(state);

    // Writing to a not-present read-only page: demand-installed, then protection fault (no TLB fill).
    const freshTimeline = buildLoaderTimeline(artifacts.get('tiny_flat')!, { aslr: false, seed: 1 });
    const freshState = freshTimeline.finalPageState;
    expect(freshState.tlb.some((entry) => entry.pageVa === rodata.pageVa)).toBe(false);
    const writeRodata = accessPage(freshState, layout, rodata.va, 'write');
    expect(writeRodata.outcome).toBe('protection-fault');
    expect(writeRodata.fault).toBe('protection');
    expect(writeRodata.walkBefore.failedAt).toBe('PT');
    expect(writeRodata.walkAfter?.present).toBe(true);
    expect(writeRodata.frame?.index).toBe(freshState.frames.length);
    expect(writeRodata.state.tlb.some((entry) => entry.pageVa === rodata.pageVa)).toBe(false);
    expect(writeRodata.state.frames).toHaveLength(freshState.frames.length + 1);
  });

  it('sets W+X PTE permissions for tiny_merge and enforces the TLB capacity', () => {
    const mergeTimeline = buildLoaderTimeline(artifacts.get('tiny_merge')!, { aslr: false, seed: 1 });
    const mergeWalk = walkPageTable(mergeTimeline.finalPageState.root, mergeTimeline.layout.entry.va);
    expect(mergeWalk.perms).toEqual({ writable: true, user: true, nx: false });
    const mergeWrite = accessPage(mergeTimeline.finalPageState, mergeTimeline.layout, 0x40002an, 'write');
    expect(mergeWrite.outcome).toBe('tlb-hit');
    const mergeExec = accessPage(mergeTimeline.finalPageState, mergeTimeline.layout, 0x40002an, 'exec');
    expect(mergeExec.outcome).toBe('tlb-hit');

    // ET_DYN interpreter VMA is 48 symbolic pages: cycle 9 pages through the 8-entry teaching TLB.
    const pie = buildLoaderTimeline(artifacts.get('hello_pie')!, { aslr: true, seed: 4 });
    let state = pie.finalPageState;
    const base = pie.layout.interp!.start;
    for (let i = 0; i < TLB_CAPACITY + 1; i += 1) {
      const result = accessPage(state, pie.layout, base + BigInt(i) * PAGE_SIZE + 4n, 'read');
      expect(result.outcome).toBe('demand-fault');
      state = result.state;
    }
    expect(state.tlb).toHaveLength(TLB_CAPACITY);
    expect(state.tlb.some((entry) => entry.pageVa === base)).toBe(false);
    expect(state.tlb.some((entry) => entry.pageVa === base + BigInt(TLB_CAPACITY) * PAGE_SIZE)).toBe(true);
    const revisit = accessPage(state, pie.layout, base + 8n, 'read');
    expect(revisit.outcome).toBe('tlb-miss-walk-hit');
    expect(revisit.tlbHit).toBe(false);
  });
});
