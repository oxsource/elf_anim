// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import {
  computeTeachingLayout,
  computeTeachingPatches,
  linkObjectFromElf,
  parseMapArchiveExtractions,
  parseMapInputSections,
  simulateArchiveLink,
  simulateSymbolResolution,
  verifyPatchesAgainstReal,
  type ArchiveInput,
  type LayoutInputItem,
  type LinkObjectInput,
  type LinkInputStep,
} from './linkerModel';

const ROOT = path.resolve(process.cwd(), 'public/samples');
const readText = (relative: string) => readFileSync(path.join(ROOT, relative), 'utf8');
const readBytes = (relative: string) => new Uint8Array(readFileSync(path.join(ROOT, relative)));

function parseArtifact(relative: string, id: string): LayoutInputItem {
  const bytes = readBytes(relative);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    object: linkObjectFromElf(parsed.value, id, relative),
    elf: parsed.value,
    bytes,
  };
}

function loadCalc() {
  const objectIds = [
    'start.o',
    'main.o',
    'add.o',
    'mul.o',
    'log.o',
    'pick_main.o',
    'weak.o',
    'strong.o',
    'strong2.o',
  ];
  const items = Object.fromEntries(
    objectIds.map((id) => [id, parseArtifact(`calc/${id}`, id)]),
  ) as Record<string, LayoutInputItem>;
  const archive: ArchiveInput = {
    id: 'libcalc.a',
    path: 'calc/libcalc.a',
    members: ['mul.o', 'log.o'].map((member) => items[member].object),
  };
  const calc = parseArtifact('calc/calc', 'calc');
  return { items, archive, calc, mapText: readText('calc/calc.map') };
}

const objectStep = (object: LinkObjectInput): LinkInputStep => ({ kind: 'object', object });

describe('linkerModel · archive extraction and symbol resolution on real calc objects', () => {
  it('extracts mul.o (not log.o) in the correct archive order and matches calc.map', () => {
    const { items, archive, mapText } = loadCalc();
    const result = simulateArchiveLink([
      objectStep(items['start.o'].object),
      objectStep(items['main.o'].object),
      objectStep(items['add.o'].object),
      { kind: 'archive', archive },
    ]);

    expect(result.success).toBe(true);
    expect(result.unresolved).toEqual([]);
    expect(result.includedObjects.map((object) => object.id)).toEqual([
      'start.o',
      'main.o',
      'add.o',
      'mul.o',
    ]);
    expect(result.extracted).toHaveLength(1);
    expect(result.extracted[0]).toMatchObject({
      memberId: 'mul.o',
      satisfies: ['calc_mul'],
      referencedBy: ['main.o'],
      reason: 'undefined-reference',
    });
    expect(result.skipped.map((member) => member.memberId)).toEqual(['log.o']);

    const mapExtractions = parseMapArchiveExtractions(mapText);
    expect(mapExtractions).toEqual([
      {
        archive: 'libcalc.a',
        member: 'mul.o',
        referencedByObject: 'main.o',
        symbol: 'calc_mul',
      },
    ]);
  });

  it('fails with an undefined calc_mul when -lcalc comes before the objects (matches real ld error)', () => {
    const { items, archive } = loadCalc();
    const result = simulateArchiveLink([
      { kind: 'archive', archive },
      objectStep(items['start.o'].object),
      objectStep(items['main.o'].object),
      objectStep(items['add.o'].object),
    ]);
    expect(result.success).toBe(false);
    expect(result.extracted).toEqual([]);
    expect(result.unresolved.map((entry) => entry.symbol)).toEqual(['calc_mul']);
    expect(result.unresolved[0].referencedBy).toEqual(['main.o']);
  });

  it('extracts both archive members with --whole-archive', () => {
    const { items, archive, calc } = loadCalc();
    const result = simulateArchiveLink([
      objectStep(items['start.o'].object),
      objectStep(items['main.o'].object),
      objectStep(items['add.o'].object),
      { kind: 'archive', archive, wholeArchive: true },
    ]);
    expect(result.success).toBe(true);
    expect(result.extracted.map((entry) => entry.memberId)).toEqual(['mul.o', 'log.o']);
    expect(result.extracted.every((entry) => entry.reason === 'whole-archive')).toBe(true);
    const whole = parseArtifact('calc/calc_whole', 'calc_whole');
    const names = whole.elf.symbolTables
      .flatMap((table) => table.entries)
      .map((symbol) => symbol.displayName);
    expect(names).toEqual(expect.arrayContaining(['calc_checksum', 'calc_log_tag']));
    // Real calc (without --whole-archive) must not contain log.o symbols.
    const calcNames = calc.elf.symbolTables
      .flatMap((table) => table.entries)
      .map((symbol) => symbol.displayName);
    expect(calcNames).not.toContain('calc_checksum');
  });

  it('resolves strong/weak symbols exactly like the real calc_weak / calc_strong artifacts', () => {
    const { items } = loadCalc();
    const weakOnly = simulateSymbolResolution([
      items['start.o'].object,
      items['pick_main.o'].object,
      items['weak.o'].object,
    ]);
    expect(weakOnly.success).toBe(true);
    const weakEntry = weakOnly.entries.find((entry) => entry.symbol === 'calc_pick');
    expect(weakEntry).toMatchObject({ status: 'weak', referencedBy: ['pick_main.o'] });
    expect(weakEntry?.winner).toMatchObject({ objectId: 'weak.o', bind: 'weak' });

    const override = simulateSymbolResolution([
      items['start.o'].object,
      items['pick_main.o'].object,
      items['weak.o'].object,
      items['strong.o'].object,
    ]);
    expect(override.success).toBe(true);
    const strongEntry = override.entries.find((entry) => entry.symbol === 'calc_pick');
    expect(strongEntry?.status).toBe('strong');
    expect(strongEntry?.winner).toMatchObject({ objectId: 'strong.o', bind: 'global' });
    expect(strongEntry?.definitions.map((def) => def.objectId)).toEqual(['weak.o', 'strong.o']);

    const duplicate = simulateSymbolResolution([
      items['start.o'].object,
      items['pick_main.o'].object,
      items['strong.o'].object,
      items['strong2.o'].object,
    ]);
    expect(duplicate.success).toBe(false);
    expect(duplicate.conflicts).toEqual([
      {
        symbol: 'calc_pick',
        first: { objectId: 'strong.o', objectPath: 'calc/strong.o' },
        second: { objectId: 'strong2.o', objectPath: 'calc/strong2.o' },
      },
    ]);

    // Real artifacts: weak-only stays WEAK (exit 11), override becomes GLOBAL (exit 22).
    const weakFinal = parseArtifact('calc/calc_weak', 'calc_weak');
    const strongFinal = parseArtifact('calc/calc_strong', 'calc_strong');
    const bindOf = (item: LayoutInputItem) =>
      item.elf.symbolTables
        .flatMap((table) => table.entries)
        .find((symbol) => symbol.displayName === 'calc_pick')?.bind;
    expect(bindOf(weakFinal)).toBe(2);
    expect(bindOf(strongFinal)).toBe(1);
  });

  it('computes teaching layout and patches, then verifies real calc bytes with the same formulas', () => {
    const { items, calc, mapText } = loadCalc();
    const link = simulateArchiveLink([
      objectStep(items['start.o'].object),
      objectStep(items['main.o'].object),
      objectStep(items['add.o'].object),
      { kind: 'archive', archive: loadCalc().archive },
    ]);
    const layout = computeTeachingLayout(
      link.includedObjects.map((object) => {
        const item = Object.values(items).find((candidate) => candidate.object.id === object.id);
        if (!item) throw new Error(`missing item ${object.id}`);
        return item;
      }),
    );

    expect(
      layout.sections.map((section) => [section.name, `0x${section.base.toString(16)}`, `0x${section.size.toString(16)}`]),
    ).toEqual([
      ['.text', '0x401000', '0xaf'],
      ['.rodata', '0x402000', '0xd'],
      ['.data', '0x403000', '0x18'],
      ['.bss', '0x403018', '0x8'],
    ]);
    expect(layout.symbols._start.address).toBe(0x401000n);
    expect(layout.symbols.main.address).toBe(0x40100fn);
    expect(layout.symbols.calc_add.address).toBe(0x401062n);
    expect(layout.symbols.calc_mul.address).toBe(0x40107an);
    expect(layout.symbols.names.address).toBe(0x403000n);
    expect(layout.symbols.calc_accumulator.address).toBe(0x403018n);

    const linkItems = link.includedObjects.map((object) => items[object.id]);
    const patches = computeTeachingPatches(linkItems, layout);
    expect(patches).toHaveLength(8);
    expect(patches.map((patch) => `${patch.objectId}:${patch.targetSection}:${patch.type}:${patch.symbol}`)).toEqual([
      'start.o:.text:R_X86_64_PLT32:main',
      'main.o:.text:R_X86_64_PLT32:calc_add',
      'main.o:.text:R_X86_64_PLT32:calc_mul',
      'main.o:.text:R_X86_64_PC32:calc_accumulator',
      'main.o:.text:R_X86_64_PC32:names',
      'main.o:.data:R_X86_64_64:.rodata',
      'main.o:.data:R_X86_64_64:.rodata',
      'main.o:.data:R_X86_64_64:.rodata',
    ]);

    const mapSections = parseMapInputSections(mapText);
    expect(
      mapSections.filter((entry) => entry.section === '.text').map((entry) => `${entry.objectFile}@${entry.address.toString(16)}+${entry.size.toString(16)}`),
    ).toEqual([
      'start.o@401000+f',
      'main.o@40100f+53',
      'add.o@401062+18',
      'mul.o@40107a+35',
    ]);

    const checks = verifyPatchesAgainstReal({
      patches,
      calcElf: calc.elf,
      calcBytes: calc.bytes,
      mapSections,
    });
    expect(checks).toHaveLength(8);
    expect(checks.every((check) => check.matchesReal)).toBe(true);
    expect(checks.every((check) => check.actualHex === check.realHex)).toBe(true);
    // Text-target patches and .data absolute pointers match the teaching layout too;
    // only the two RIP-relative references into .data differ by the 0x10 base shift.
    const mismatched = checks.filter((check) => !check.matchesTeaching);
    expect(mismatched).toHaveLength(2);
    expect(mismatched.every((check) => check.deltaFromTeaching === 0x10n)).toBe(true);
  });
});
