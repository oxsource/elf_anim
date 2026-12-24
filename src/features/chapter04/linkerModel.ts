import type { ElfSymbol, ParsedElf } from '../../core/elf';

/* ------------------------------------------------------------------ */
/* Symbols of a relocatable object                                     */
/* ------------------------------------------------------------------ */

export type LinkBind = 'local' | 'global' | 'weak';

export function bindLabel(bind: number): LinkBind {
  if (bind === 0) return 'local';
  if (bind === 2) return 'weak';
  return 'global';
}

export type LinkSymbolInput = {
  name: string;
  bind: LinkBind;
  type: number;
  defined: boolean;
  sectionIndex: number;
  sectionName?: string;
  value: bigint;
  size: bigint;
};

export type LinkObjectInput = {
  /** Short id such as "main.o". */
  id: string;
  /** Path under public/samples, e.g. "calc/main.o". */
  path: string;
  symbols: LinkSymbolInput[];
};

const STT_SECTION = 3;
const STT_FILE = 4;

/** Extract the global/weak symbols (definitions + references) a linker sees. */
export function linkObjectFromElf(elf: ParsedElf, id: string, path: string): LinkObjectInput {
  const table =
    elf.symbolTables.find((candidate) => candidate.kind === 'symtab') ?? elf.symbolTables[0];
  const symbols: LinkSymbolInput[] = [];
  if (table) {
    for (const symbol of table.entries) {
      if (!symbol.name || symbol.type === STT_SECTION || symbol.type === STT_FILE) continue;
      const bind = bindLabel(symbol.bind);
      if (bind === 'local') continue;
      const defined = symbol.shndx !== 0;
      symbols.push({
        name: symbol.name,
        bind,
        type: symbol.type,
        defined,
        sectionIndex: symbol.sectionIndex,
        ...(defined && elf.sections[symbol.sectionIndex]?.name
          ? { sectionName: elf.sections[symbol.sectionIndex].name }
          : {}),
        value: symbol.value,
        size: symbol.size,
      });
    }
  }
  return { id, path, symbols };
}

export function definedGlobalSymbols(object: LinkObjectInput): LinkSymbolInput[] {
  return object.symbols.filter((symbol) => symbol.defined);
}

export function undefinedSymbols(object: LinkObjectInput): LinkSymbolInput[] {
  return object.symbols.filter((symbol) => !symbol.defined);
}

/* ------------------------------------------------------------------ */
/* Archive extraction simulation                                        */
/* ------------------------------------------------------------------ */

export type ArchiveInput = {
  id: string;
  path: string;
  members: LinkObjectInput[];
};

export type LinkInputStep =
  | { kind: 'object'; object: LinkObjectInput }
  | { kind: 'archive'; archive: ArchiveInput; wholeArchive?: boolean };

export type ArchiveExtraction = {
  archiveId: string;
  archivePath: string;
  memberId: string;
  memberPath: string;
  satisfies: string[];
  referencedBy: string[];
  reason: 'undefined-reference' | 'whole-archive';
};

export type SkippedMember = {
  archiveId: string;
  memberId: string;
  memberPath: string;
  defined: string[];
};

export type LinkTraceStep =
  | {
      kind: 'object';
      index: number;
      object: LinkObjectInput;
      defined: string[];
      referenced: string[];
    }
  | {
      kind: 'archive';
      index: number;
      archive: ArchiveInput;
      wholeArchive: boolean;
      extracted: ArchiveExtraction[];
      skipped: SkippedMember[];
    };

export type ArchiveLinkResult = {
  steps: LinkTraceStep[];
  includedObjects: LinkObjectInput[];
  extracted: ArchiveExtraction[];
  skipped: SkippedMember[];
  unresolved: Array<{ symbol: string; referencedBy: string[] }>;
  finalDefinitions: Record<string, { providerId: string; providerPath: string; bind: LinkBind }>;
  success: boolean;
};

function sortUnique(values: Iterable<string>): string[] {
  return Array.from(new Set(values)).sort();
}

/**
 * Teaching model of GNU ld's static archive rule:
 *  - objects are processed in command-line order;
 *  - an archive is scanned only when it is reached, and only members that
 *    define a currently undefined symbol are extracted;
 *  - the scan repeats while extracting a member creates new undefined symbols;
 *  - --whole-archive extracts every member in archive order.
 */
export function simulateArchiveLink(inputs: LinkInputStep[]): ArchiveLinkResult {
  const steps: LinkTraceStep[] = [];
  const includedObjects: LinkObjectInput[] = [];
  const extracted: ArchiveExtraction[] = [];
  const skipped: SkippedMember[] = [];
  const unresolved = new Map<string, Set<string>>();
  const finalDefinitions: ArchiveLinkResult['finalDefinitions'] = {};

  const includeObject = (object: LinkObjectInput) => {
    includedObjects.push(object);
    for (const symbol of object.symbols) {
      if (!symbol.defined) continue;
      const existing = finalDefinitions[symbol.name];
      if (!existing) {
        finalDefinitions[symbol.name] = {
          providerId: object.id,
          providerPath: object.path,
          bind: symbol.bind,
        };
      } else if (existing.bind === 'weak' && symbol.bind === 'global') {
        finalDefinitions[symbol.name] = {
          providerId: object.id,
          providerPath: object.path,
          bind: symbol.bind,
        };
      }
      unresolved.delete(symbol.name);
    }
    for (const symbol of object.symbols) {
      if (symbol.defined) continue;
      if (finalDefinitions[symbol.name]) continue;
      const refs = unresolved.get(symbol.name) ?? new Set<string>();
      refs.add(object.id);
      unresolved.set(symbol.name, refs);
    }
  };

  inputs.forEach((input, index) => {
    if (input.kind === 'object') {
      includeObject(input.object);
      steps.push({
        kind: 'object',
        index,
        object: input.object,
        defined: definedGlobalSymbols(input.object).map((symbol) => symbol.name),
        referenced: undefinedSymbols(input.object).map((symbol) => symbol.name),
      });
      return;
    }

    const archive = input.archive;
    const stepExtracted: ArchiveExtraction[] = [];
    const usedMembers = new Set<string>();

    if (input.wholeArchive) {
      for (const member of archive.members) {
        const satisfies: string[] = [];
        stepExtracted.push({
          archiveId: archive.id,
          archivePath: archive.path,
          memberId: member.id,
          memberPath: member.path,
          satisfies,
          referencedBy: [],
          reason: 'whole-archive',
        });
        usedMembers.add(member.id);
        includeObject(member);
      }
    } else {
      let progress = true;
      while (progress) {
        progress = false;
        for (const member of archive.members) {
          if (usedMembers.has(member.id)) continue;
          const matching = definedGlobalSymbols(member)
            .map((symbol) => symbol.name)
            .filter((name) => unresolved.has(name));
          if (matching.length === 0) continue;
          const referencedBy = sortUnique(
            matching.flatMap((name) => Array.from(unresolved.get(name) ?? [])),
          );
          usedMembers.add(member.id);
          stepExtracted.push({
            archiveId: archive.id,
            archivePath: archive.path,
            memberId: member.id,
            memberPath: member.path,
            satisfies: matching,
            referencedBy,
            reason: 'undefined-reference',
          });
          includeObject(member);
          progress = true;
        }
      }
    }

    const stepSkipped: SkippedMember[] = archive.members
      .filter((member) => !usedMembers.has(member.id))
      .map((member) => ({
        archiveId: archive.id,
        memberId: member.id,
        memberPath: member.path,
        defined: definedGlobalSymbols(member).map((symbol) => symbol.name),
      }));

    extracted.push(...stepExtracted);
    skipped.push(...stepSkipped);
    steps.push({
      kind: 'archive',
      index,
      archive,
      wholeArchive: Boolean(input.wholeArchive),
      extracted: stepExtracted,
      skipped: stepSkipped,
    });
  });

  const unresolvedList = Array.from(unresolved.entries()).map(([symbol, refs]) => ({
    symbol,
    referencedBy: sortUnique(refs),
  }));

  return {
    steps,
    includedObjects,
    extracted,
    skipped,
    unresolved: unresolvedList,
    finalDefinitions,
    success: unresolvedList.length === 0,
  };
}

/* ------------------------------------------------------------------ */
/* Strong / weak symbol resolution simulation                          */
/* ------------------------------------------------------------------ */

export type SymbolDefinition = {
  objectId: string;
  objectPath: string;
  bind: LinkBind;
  weak: boolean;
  value: bigint;
  sectionName?: string;
};

export type ResolutionStatus = 'strong' | 'weak' | 'conflict' | 'undefined';

export type ResolutionEntry = {
  symbol: string;
  definitions: SymbolDefinition[];
  referencedBy: string[];
  winner?: { objectId: string; objectPath: string; bind: LinkBind };
  status: ResolutionStatus;
};

export type SymbolConflict = {
  symbol: string;
  first: { objectId: string; objectPath: string };
  second: { objectId: string; objectPath: string };
};

export type SymbolResolutionResult = {
  entries: ResolutionEntry[];
  conflicts: SymbolConflict[];
  unresolved: Array<{ symbol: string; referencedBy: string[] }>;
  success: boolean;
};

/**
 * Teaching model of GNU ld strong/weak rules:
 *  - two strong definitions => multiple definition error;
 *  - one strong + any weak definitions => strong wins;
 *  - only weak definitions => the first weak definition wins;
 *  - references with no definition => undefined reference.
 */
export function simulateSymbolResolution(objects: LinkObjectInput[]): SymbolResolutionResult {
  const names: string[] = [];
  const definitions = new Map<string, SymbolDefinition[]>();
  const references = new Map<string, Set<string>>();

  const touch = (name: string) => {
    if (!definitions.has(name) && !references.has(name)) names.push(name);
  };

  for (const object of objects) {
    for (const symbol of object.symbols) {
      touch(symbol.name);
      if (symbol.defined) {
        const list = definitions.get(symbol.name) ?? [];
        list.push({
          objectId: object.id,
          objectPath: object.path,
          bind: symbol.bind,
          weak: symbol.bind === 'weak',
          value: symbol.value,
          ...(symbol.sectionName ? { sectionName: symbol.sectionName } : {}),
        });
        definitions.set(symbol.name, list);
      } else {
        const refs = references.get(symbol.name) ?? new Set<string>();
        refs.add(object.id);
        references.set(symbol.name, refs);
      }
    }
  }

  const conflicts: SymbolConflict[] = [];
  const unresolved: SymbolResolutionResult['unresolved'] = [];
  const entries: ResolutionEntry[] = [];

  for (const symbol of names) {
    const defs = definitions.get(symbol) ?? [];
    const refs = sortUnique(references.get(symbol) ?? []);
    if (defs.length === 0) {
      if (refs.length > 0) {
        unresolved.push({ symbol, referencedBy: refs });
        entries.push({ symbol, definitions: [], referencedBy: refs, status: 'undefined' });
      }
      continue;
    }

    const strong = defs.filter((definition) => !definition.weak);
    const weak = defs.filter((definition) => definition.weak);

    if (strong.length > 1) {
      for (let i = 1; i < strong.length; i += 1) {
        conflicts.push({
          symbol,
          first: { objectId: strong[0].objectId, objectPath: strong[0].objectPath },
          second: { objectId: strong[i].objectId, objectPath: strong[i].objectPath },
        });
      }
      entries.push({ symbol, definitions: defs, referencedBy: refs, status: 'conflict' });
      continue;
    }
    if (strong.length === 1) {
      const winner = strong[0];
      entries.push({
        symbol,
        definitions: defs,
        referencedBy: refs,
        winner: { objectId: winner.objectId, objectPath: winner.objectPath, bind: winner.bind },
        status: 'strong',
      });
      continue;
    }
    const winner = weak[0];
    entries.push({
      symbol,
      definitions: defs,
      referencedBy: refs,
      winner: { objectId: winner.objectId, objectPath: winner.objectPath, bind: winner.bind },
      status: 'weak',
    });
  }

  // Symbols that are referenced or defined first appear first; conflicts/undefined get priority in UI.
  return { entries, conflicts, unresolved, success: conflicts.length === 0 && unresolved.length === 0 };
}

/* ------------------------------------------------------------------ */
/* Teaching layout (explicitly simulated addresses)                    */
/* ------------------------------------------------------------------ */

export type LayoutInputItem = {
  object: LinkObjectInput;
  elf: ParsedElf;
  bytes: Uint8Array;
};

export type SectionContribution = {
  objectId: string;
  objectPath: string;
  inputSectionIndex: number;
  offset: bigint;
  size: bigint;
  align: bigint;
};

export type OutputSectionLayout = {
  name: string;
  base: bigint;
  size: bigint;
  contributions: SectionContribution[];
};

export type ObjectSectionPlacement = {
  outputSection: string;
  inputSectionIndex: number;
  offset: bigint;
  base: bigint;
  size: bigint;
};

export type TeachingSymbolAddress = {
  address: bigint;
  objectId: string;
  objectPath: string;
  sectionName: string;
  valueInSection: bigint;
  size: bigint;
  bind: LinkBind;
  type: number;
};

export type TeachingLayout = {
  sections: OutputSectionLayout[];
  sectionByName: Record<string, OutputSectionLayout>;
  objectSections: Record<string, Record<number, ObjectSectionPlacement>>;
  symbols: Record<string, TeachingSymbolAddress>;
};

export const TEACHING_BASES: Record<string, bigint> = {
  '.text': 0x401000n,
  '.rodata': 0x402000n,
  '.data': 0x403000n,
};

export function alignUp(value: bigint, align: bigint): bigint {
  if (align <= 1n) return value;
  const remainder = value % align;
  return remainder === 0n ? value : value + (align - remainder);
}

const OUTPUT_SECTION_ORDER = ['.text', '.rodata', '.data', '.bss'] as const;

/** Deterministic, simplified output layout used only for teaching (marked 教学模拟 in the UI). */
export function computeTeachingLayout(items: LayoutInputItem[]): TeachingLayout {
  const sections: OutputSectionLayout[] = [];
  const sectionByName: Record<string, OutputSectionLayout> = {};
  const objectSections: TeachingLayout['objectSections'] = {};

  for (const objectItem of items) objectSections[objectItem.object.id] = {};

  const dataSection = (): OutputSectionLayout | undefined =>
    sections.find((section) => section.name === '.data');

  for (const name of OUTPUT_SECTION_ORDER) {
    let base: bigint;
    if (name === '.bss') {
      const data = dataSection();
      base = alignUp(data ? data.base + data.size : TEACHING_BASES['.data'], 4n);
    } else {
      base = TEACHING_BASES[name];
    }

    let cursor = 0n;
    const contributions: SectionContribution[] = [];

    for (const item of items) {
      const section = item.elf.sections.find(
        (candidate) => candidate.index !== 0 && candidate.name === name,
      );
      if (!section) continue;
      const align = section.addralign > 0n ? section.addralign : 1n;
      const offset = section.size > 0n ? alignUp(cursor, align) : cursor;
      const placementBase = base + offset;
      objectSections[item.object.id][section.index] = {
        outputSection: name,
        inputSectionIndex: section.index,
        offset,
        base: placementBase,
        size: section.size,
      };
      if (section.size > 0n) {
        contributions.push({
          objectId: item.object.id,
          objectPath: item.object.path,
          inputSectionIndex: section.index,
          offset,
          size: section.size,
          align,
        });
        cursor = offset + section.size;
      }
    }

    if (name === '.bss' && cursor > 0n) cursor = alignUp(cursor, 8n);
    const layout: OutputSectionLayout = { name, base, size: cursor, contributions };
    sections.push(layout);
    sectionByName[name] = layout;
  }

  const symbols: TeachingLayout['symbols'] = {};
  for (const item of items) {
    for (const symbol of item.object.symbols) {
      if (!symbol.defined || symbol.bind === 'local') continue;
      const placement = objectSections[item.object.id]?.[symbol.sectionIndex];
      if (!placement) continue;
      symbols[symbol.name] = {
        address: placement.base + symbol.value,
        objectId: item.object.id,
        objectPath: item.object.path,
        sectionName: symbol.sectionName ?? placement.outputSection,
        valueInSection: symbol.value,
        size: symbol.size,
        bind: symbol.bind,
        type: symbol.type,
      };
    }
  }

  return { sections, sectionByName, objectSections, symbols };
}

/* ------------------------------------------------------------------ */
/* Relocation patching                                                 */
/* ------------------------------------------------------------------ */

export type PatchResult = {
  key: string;
  objectId: string;
  objectPath: string;
  relocationSection: string;
  targetSection: string;
  offset: bigint;
  type: string;
  symbol: string;
  addend: bigint;
  symbolIsSection: boolean;
  symbolSectionName?: string;
  symbolValueInSection: bigint;
  place: bigint;
  symbolAddress: bigint;
  formula: 'abs64' | 'pc32';
  value: bigint;
  width: number;
  bytes: number[];
  hex: string;
  placeholderBytes: number[];
  placeholderHex: string;
};

export function encodeLittleEndian(value: bigint, width: number): number[] {
  const masked = BigInt.asUintN(width * 8, value);
  const bytes: number[] = [];
  for (let i = 0; i < width; i += 1) {
    bytes.push(Number((masked >> BigInt(8 * i)) & 0xffn));
  }
  return bytes;
}

export function formatByteList(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
}

export function relocationWidth(type: string): number {
  return type === 'R_X86_64_64' ? 8 : 4;
}

export function relocationFormula(type: string): 'abs64' | 'pc32' {
  return type === 'R_X86_64_64' ? 'abs64' : 'pc32';
}

export function computeRelocationValue(
  formula: 'abs64' | 'pc32',
  symbolAddress: bigint,
  addend: bigint,
  place: bigint,
): bigint {
  return formula === 'abs64' ? symbolAddress + addend : symbolAddress + addend - place;
}

const PATCHABLE_SECTIONS = new Set(['.text', '.rodata', '.data', '.bss']);

/**
 * Apply the x86-64 relocation formulas (R_X86_64_64, PC32, PLT32) to the
 * teaching layout. relocations targeting debug sections are ignored.
 */
export function computeTeachingPatches(
  items: LayoutInputItem[],
  layout: TeachingLayout,
): PatchResult[] {
  const patches: PatchResult[] = [];

  for (const item of items) {
    const objectId = item.object.id;
    const objectPlacements = layout.objectSections[objectId] ?? {};

    for (const relocationSection of item.elf.relocations) {
      if (!PATCHABLE_SECTIONS.has(relocationSection.targetSectionName)) continue;
      const targetPlacement = objectPlacements[relocationSection.targetSectionIndex];
      if (!targetPlacement) continue;
      const table = item.elf.symbolTables.find(
        (candidate) => candidate.sectionIndex === relocationSection.symbolTableSectionIndex,
      );
      const targetSectionHeader = item.elf.sections[relocationSection.targetSectionIndex];
      if (!table || !targetSectionHeader) continue;

      for (const entry of relocationSection.entries) {
        const symbol: ElfSymbol | undefined = table.entries[entry.symbolIndex];
        if (!symbol) continue;
        const width = relocationWidth(entry.typeName);
        const formula = relocationFormula(entry.typeName);

        let symbolAddress: bigint | undefined;
        let symbolName: string;
        let isSectionSymbol = false;
        let symbolSectionName: string | undefined;
        let symbolValueInSection = symbol.value;

        if (symbol.shndx !== 0) {
          const placement = objectPlacements[symbol.sectionIndex];
          if (!placement) continue;
          symbolAddress = placement.base + symbol.value;
          isSectionSymbol = symbol.type === 3;
          symbolSectionName = placement.outputSection;
          symbolName = symbol.displayName || symbol.name || placement.outputSection;
        } else {
          symbolName = symbol.displayName || symbol.name;
          const resolved = layout.symbols[symbolName];
          if (!resolved) continue;
          symbolAddress = resolved.address;
          symbolSectionName = resolved.sectionName;
          symbolValueInSection = resolved.valueInSection;
        }

        const place = targetPlacement.base + entry.offset;
        const value = computeRelocationValue(formula, symbolAddress, entry.addend, place);
        const bytes = encodeLittleEndian(value, width);

        const fileStart = Number(targetSectionHeader.offset) + Number(entry.offset);
        const placeholderBytes = Array.from(
          item.bytes.subarray(fileStart, fileStart + width),
        );

        patches.push({
          key: `${objectId}|${relocationSection.sectionName}|${entry.index}`,
          objectId,
          objectPath: item.object.path,
          relocationSection: relocationSection.sectionName,
          targetSection: relocationSection.targetSectionName,
          offset: entry.offset,
          type: entry.typeName,
          symbol: symbolName,
          addend: entry.addend,
          symbolIsSection: isSectionSymbol,
          ...(symbolSectionName ? { symbolSectionName } : {}),
          symbolValueInSection,
          place,
          symbolAddress,
          formula,
          value,
          width,
          bytes,
          hex: formatByteList(bytes),
          placeholderBytes,
          placeholderHex: formatByteList(placeholderBytes),
        });
      }
    }
  }

  return patches;
}

/* ------------------------------------------------------------------ */
/* Real calc.map parsing + real byte validation                        */
/* ------------------------------------------------------------------ */

export type MapInputSection = {
  section: string;
  address: bigint;
  size: bigint;
  objectFile: string;
  archive?: string;
};

/**
 * Extract the input-section lines of the "Linker script and memory map"
 * from a real GNU ld -Map file:
 *   .text  0x000000000040100f  0x53 public/samples/calc/main.o
 *   .text  0x000000000040107a  0x35 public/samples/calc/libcalc.a(mul.o)
 */
export function parseMapInputSections(mapText: string): MapInputSection[] {
  const results: MapInputSection[] = [];
  for (const line of mapText.split('\n')) {
    const match = line.match(
      /^\s+(\.(?:text|rodata|data|bss))\s+0x([0-9a-f]+)\s+0x([0-9a-f]+)\s+(\S+)\s*$/,
    );
    if (!match) continue;
    const [, section, addressHex, sizeHex, objectArg] = match;
    if (!objectArg.startsWith('public/samples/calc/')) continue;
    const archiveMatch = objectArg.match(/libcalc\.a\(([^)]+)\)$/);
    const objectFile = archiveMatch ? archiveMatch[1] : objectArg.split('/').pop();
    if (!objectFile) continue;
    results.push({
      section,
      address: BigInt(`0x${addressHex}`),
      size: BigInt(`0x${sizeHex}`),
      objectFile,
      ...(archiveMatch ? { archive: 'libcalc.a' } : {}),
    });
  }
  return results;
}

export type MapArchiveExtraction = {
  archive: string;
  member: string;
  referencedByObject: string;
  symbol: string;
};

/** Parse the "Archive member included to satisfy reference by file (symbol)" block of calc.map. */
export function parseMapArchiveExtractions(mapText: string): MapArchiveExtraction[] {
  const results: MapArchiveExtraction[] = [];
  const lines = mapText.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const memberMatch = lines[i].match(/^\s*\S*libcalc\.a\(([^)]+)\)\s*$/);
    if (!memberMatch) continue;
    const reason = lines[i + 1]?.match(/^\s+\S*calc\/([^\s(]+)\s+\(([^)]+)\)\s*$/);
    if (!reason) continue;
    results.push({
      archive: 'libcalc.a',
      member: memberMatch[1],
      referencedByObject: reason[1],
      symbol: reason[2],
    });
  }
  return results;
}

export type RealPatchCheck = {
  patchKey: string;
  realPlace: bigint;
  realSymbolAddress: bigint;
  realValue: bigint;
  realBytes: number[];
  realHex: string;
  actualBytes: number[];
  actualHex: string;
  matchesReal: boolean;
  matchesTeaching: boolean;
  deltaFromTeaching: bigint;
};

/**
 * Validate the relocation formulas against the real linked `calc` file:
 *  - P and S come from calc.map input-section addresses and calc's own .symtab;
 *  - the expected bytes are computed with the same x86-64 formula;
 *  - those bytes must equal the actual bytes stored in calc.
 */
export function verifyPatchesAgainstReal(options: {
  patches: PatchResult[];
  calcElf: ParsedElf;
  calcBytes: Uint8Array;
  mapSections: MapInputSection[];
}): RealPatchCheck[] {
  const { patches, calcElf, calcBytes, mapSections } = options;
  const realBases = new Map<string, bigint>();
  for (const entry of mapSections) {
    const key = `${entry.objectFile}|${entry.section}`;
    if (!realBases.has(key)) realBases.set(key, entry.address);
  }

  const finalSymbols = new Map<string, bigint>();
  for (const table of calcElf.symbolTables) {
    for (const symbol of table.entries) {
      if (!symbol.name) continue;
      if (!finalSymbols.has(symbol.name)) finalSymbols.set(symbol.name, symbol.value);
    }
  }

  const checks: RealPatchCheck[] = [];
  for (const patch of patches) {
    const realPlaceBase = realBases.get(`${patch.objectId}|${patch.targetSection}`);
    if (realPlaceBase === undefined) continue;
    const realPlace = realPlaceBase + patch.offset;

    let realSymbolAddress: bigint | undefined;
    if (patch.symbolIsSection && patch.symbolSectionName) {
      const sectionBase = realBases.get(`${patch.objectId}|${patch.symbolSectionName}`);
      if (sectionBase !== undefined) realSymbolAddress = sectionBase + patch.symbolValueInSection;
    } else {
      realSymbolAddress = finalSymbols.get(patch.symbol);
    }
    if (realSymbolAddress === undefined) continue;

    const realValue = computeRelocationValue(
      patch.formula,
      realSymbolAddress,
      patch.addend,
      realPlace,
    );
    const expectedBytes = encodeLittleEndian(realValue, patch.width);

    const targetSection = calcElf.sections.find(
      (section) => section.index !== 0 && section.name === patch.targetSection,
    );
    if (!targetSection) continue;
    const fileOffset = Number(targetSection.offset) + Number(realPlace - targetSection.addr);
    const actualBytes = Array.from(calcBytes.subarray(fileOffset, fileOffset + patch.width));

    checks.push({
      patchKey: patch.key,
      realPlace,
      realSymbolAddress,
      realValue,
      realBytes: expectedBytes,
      realHex: formatByteList(expectedBytes),
      actualBytes,
      actualHex: formatByteList(actualBytes),
      matchesReal:
        expectedBytes.length === actualBytes.length &&
        expectedBytes.every((byte, index) => byte === actualBytes[index]),
      matchesTeaching:
        actualBytes.length === patch.bytes.length &&
        actualBytes.every((byte, index) => byte === patch.bytes[index]),
      deltaFromTeaching: realValue - patch.value,
    });
  }

  return checks;
}
