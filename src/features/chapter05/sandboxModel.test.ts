// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import {
  PRESETS,
  buildCustomSnippet,
  compareSimulationWithReal,
  detectPreset,
  extractTinyInput,
  normalizeConfig,
  parseLdOverflow,
  parseReadelfSegmentMapping,
  simulateLayout,
  type RealTinyFacts,
} from './sandboxModel';

const ROOT = path.resolve(process.cwd(), 'public/samples');
const readBytes = (relative: string) => new Uint8Array(readFileSync(path.join(ROOT, relative)));
const manifest = JSON.parse(readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')) as {
  samples: Array<{
    id: string;
    artifacts: Array<{
      id: string;
      facts?: RealTinyFacts;
      readelf?: { programHeaders: string };
    }>;
    scenarios?: Array<{ id: string; stderr: string }>;
  }>;
};

const tinySample = manifest.samples.find((sample) => sample.id === 'tiny')!;
const objBytes = readBytes('tiny/tiny.o');
const parsedObj = parseElf(objBytes);
if (!parsedObj.ok) throw new Error(parsedObj.error.message);
const input = extractTinyInput(parsedObj.value);

function realArtifact(id: string) {
  const artifact = tinySample.artifacts.find((candidate) => candidate.id === id);
  if (!artifact?.facts || !artifact.readelf) throw new Error(`missing ${id}`);
  return artifact;
}

describe('sandboxModel · tiny linker-script layout', () => {
  it('extracts the four real tiny.o input sections with sizes, alignments and flags', () => {
    expect(
      input.map((section) => [section.name, `0x${section.size.toString(16)}`, section.align.toString(), section.pfFlags, section.nobits]),
    ).toEqual([
      ['.text', '0x2a', '1', 5, false],
      ['.rodata', '0x10', '1', 4, false],
      ['.data', '0x8', '8', 6, false],
      ['.bss', '0x40', '16', 6, true],
    ]);
  });

  it('matches real readelf -S -l facts for the default, flat, lma and merge presets', () => {
    const mapping: Array<[keyof typeof PRESETS, string]> = [
      ['default', 'tiny_default'],
      ['flat', 'tiny_flat'],
      ['lma', 'tiny_lma'],
      ['merge', 'tiny_merge'],
    ];
    for (const [preset, artifactId] of mapping) {
      const simulation = simulateLayout(PRESETS[preset], input);
      expect(simulation.ok, preset).toBe(true);
      expect(simulation.preset).toBe(preset);
      const real = realArtifact(artifactId);
      const comparison = compareSimulationWithReal(simulation, real.facts!);
      const mismatches = comparison.checks.filter((check) => !check.match);
      expect(mismatches, `${preset} mismatches: ${JSON.stringify(mismatches)}`).toEqual([]);
      expect(comparison.ok).toBe(true);

      // Section-to-segment mapping also matches real readelf output.
      const realMapping = parseReadelfSegmentMapping(real.readelf!.programHeaders);
      expect(simulation.segments.map((segment) => segment.sections)).toEqual(
        simulation.segments.map((_, index) => realMapping[index] ?? []),
      );
    }
  });

  it('merges everything into one RWX LOAD for the packed preset and warns like GNU ld', () => {
    const simulation = simulateLayout(PRESETS.merge, input);
    expect(simulation.segments).toHaveLength(2);
    expect(simulation.segments[0]).toMatchObject({
      pfFlags: 7,
      vaddr: 0x400000n,
      offset: 0x1000n,
      filesz: 0x48n,
      memsz: 0x90n,
    });
    expect(simulation.segments[0].sections).toEqual(['.text', '.rodata', '.data', '.bss']);
    expect(simulation.segments[1].typeName).toBe('GNU_STACK');
    expect(simulation.warnings.join(' ')).toContain('RWX permissions');
  });

  it('separates VMA and LMA with AT> ROM and a dedicated bss PHDR for the lma preset', () => {
    const simulation = simulateLayout(PRESETS.lma, input);
    expect(simulation.segments).toHaveLength(4);
    expect(simulation.segments[2]).toMatchObject({
      offset: 0x3000n,
      vaddr: 0x410000n,
      paddr: 0x401010n,
      filesz: 8n,
      memsz: 8n,
      pfFlags: 6,
      sections: ['.data'],
    });
    expect(simulation.segments[3]).toMatchObject({
      offset: 0x10n,
      vaddr: 0x410010n,
      paddr: 0x401018n,
      filesz: 0n,
      memsz: 0x40n,
      pfFlags: 6,
      sections: ['.bss'],
    });
  });

  it('predicts the overflow size and section that match the real ld diagnostic', () => {
    const simulation = simulateLayout(PRESETS.overflow, input);
    expect(simulation.ok).toBe(false);
    expect(simulation.segments).toEqual([]);
    expect(simulation.errors).toHaveLength(1);
    expect(simulation.errors[0]).toMatchObject({
      region: 'ROM',
      section: '.text',
      overflowBytes: 112n,
    });
    expect(simulation.errors[0].offendingSections).toEqual(['.text', '.rodata', '.data', '.bss']);

    const scenario = tinySample.scenarios?.find((candidate) => candidate.id === 'overflow');
    expect(scenario).toBeDefined();
    const realDiagnostic = parseLdOverflow(scenario!.stderr);
    expect(realDiagnostic).toEqual({ region: 'ROM', overflowBytes: 112, section: '.text' });
    expect(BigInt(realDiagnostic!.overflowBytes)).toBe(simulation.errors[0].overflowBytes);
  });

  it('supports custom toggling and preset detection', () => {
    // Flat config with PHDRS turned off becomes a custom auto-PHDR paged layout, not a real artifact preset.
    const auto = normalizeConfig({ ...PRESETS.flat, explicitPhdrs: false });
    expect(detectPreset(auto)).toBe('custom');
    const autoSim = simulateLayout(auto, input);
    expect(autoSim.ok).toBe(true);
    expect(autoSim.segments.map((segment) => segment.typeName)).toEqual([
      'LOAD',
      'LOAD',
      'LOAD',
      'GNU_STACK',
    ]);
    // Turning AT> on from flat is exactly the lma preset.
    const lma = normalizeConfig({ ...PRESETS.flat, dataAtRom: true });
    expect(detectPreset(lma)).toBe('lma');
    // Packed layout discards PHDRS / AT> settings.
    const packed = normalizeConfig({
      script: 'custom',
      explicitPhdrs: true,
      separatePages: false,
      dataAtRom: true,
      romLength: 0x2000n,
    });
    expect(detectPreset(packed)).toBe('merge');
    // Flat paged layout with the small ROM overflows by 4080 bytes (text ends at 0x40002a, rodata at 0x401010 vs ROM end 0x400020).
    const small = simulateLayout({ ...PRESETS.flat, romLength: 0x20n }, input);
    expect(small.ok).toBe(false);
    expect(small.errors[0].overflowBytes).toBe(0xff0n);
    expect(small.errors[0].section).toBe('.text');

    // With AT> ROM, the .data/.bss load images also count against ROM capacity:
    // .bss LMA ends at 0x401018 + 0x40 = 0x401058, so ROM 0x400020 overflows by 0x1038.
    const smallLma = simulateLayout({ ...PRESETS.lma, romLength: 0x20n }, input);
    expect(smallLma.ok).toBe(false);
    expect(smallLma.errors[0].overflowBytes).toBe(0x1038n);
    expect(smallLma.errors[0].offendingSections).toEqual(['.text', '.rodata', '.data', '.bss']);
  });

  it('generates teaching script fragments for custom configurations', () => {
    const autoPhdrs = buildCustomSnippet({ ...PRESETS.flat, explicitPhdrs: false });
    expect(autoPhdrs).toContain('未交给 GNU ld 重新链接');
    expect(autoPhdrs).toContain('未写 PHDRS：ld 按节权限自动合成 LOAD 段');
    expect(autoPhdrs).not.toContain('AT> ROM');

    const lma = buildCustomSnippet(PRESETS.lma);
    expect(lma).toContain('bss    PT_LOAD FLAGS(6);');
    expect(lma).toContain('.data : { *(.data .data.*) } > RAM AT> ROM :data');
    expect(lma).toContain('. = 0x410000;');

    const merge = buildCustomSnippet(PRESETS.merge);
    expect(merge).toContain('被 ld 合并为单个 RWE LOAD');
    expect(merge).not.toContain('MEMORY');

    const overflow = buildCustomSnippet(PRESETS.overflow);
    expect(overflow).toContain('MEMORY { ROM (rx) : ORIGIN = 0x400000, LENGTH = 0x20 }');
    expect(overflow).toContain('.text   : { *(.text .text.*) }       > ROM');
  });
});
