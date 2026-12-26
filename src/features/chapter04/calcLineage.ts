import { bytesHex, hexPad } from '../../lib/format';
import {
  SECTION_TYPES,
  describeProgramHeaderType,
  describeSectionFlags,
  describeSectionType,
  formatProgramFlags,
  symbolBindName,
  symbolTypeName,
} from '../../core/elf';
import {
  buildCalcOutputFacts,
  compareLayoutSections,
  findFinalSymbol,
  findOutputSection,
} from './linkFacts';
import {
  definedGlobalSymbols,
  parseMapInputSections,
  undefinedSymbols,
  type ArchiveLinkResult,
  type PatchResult,
  type RealPatchCheck,
  type TeachingLayout,
} from './linkerModel';
import { buildCalcSourceMaps } from './sourceMap';
import type { SourceMapTone } from '../../components/SourceMap';
import type { CalcLinkData } from './useCalcLinkData';

type PatchMode = 'symbol' | 'object-text' | 'object-data';

type ItemMeta = {
  objectId: string;
  primarySymbol?: string;
  sections: string[];
  patchMode?: PatchMode;
};

const ITEM_META: Record<string, ItemMeta> = {
  'start-entry': {
    objectId: 'start.o',
    primarySymbol: '_start',
    sections: ['.text'],
    patchMode: 'object-text',
  },
  names: {
    objectId: 'main.o',
    primarySymbol: 'names',
    sections: ['.data', '.rodata'],
    patchMode: 'object-data',
  },
  accumulator: {
    objectId: 'main.o',
    primarySymbol: 'calc_accumulator',
    sections: ['.bss'],
    patchMode: 'symbol',
  },
  main: { objectId: 'main.o', primarySymbol: 'main', sections: ['.text'], patchMode: 'symbol' },
  add: { objectId: 'add.o', primarySymbol: 'calc_add', sections: ['.text'], patchMode: 'symbol' },
  mul: { objectId: 'mul.o', primarySymbol: 'calc_mul', sections: ['.text'], patchMode: 'symbol' },
  log: { objectId: 'log.o', sections: [] },
};

export type CalcLineagePatch = {
  key: string;
  objectId: string;
  relocationSection: string;
  relocationIndex: number;
  targetSection: string;
  offset: bigint;
  type: string;
  typeCode?: number;
  info?: bigint;
  symbolIndex?: number;
  symbol: string;
  addend: bigint;
  symbolValueInSection: bigint;
  place: bigint;
  symbolAddress: bigint;
  teachingValue: bigint;
  placeholderHex: string;
  teachingHex: string;
  realHex?: string;
  realPlace?: bigint;
  realSymbolAddress?: bigint;
  realValue?: bigint;
  matchesReal?: boolean;
  matchesTeaching?: boolean;
  deltaFromTeaching?: bigint;
};

export type CalcLineageSymbol = {
  name: string;
  value: bigint;
  size: bigint;
  bind: string;
  bindName: string;
  type: number;
  typeName: string;
  stInfo: string;
  sectionIndex?: number;
  sectionName?: string;
};

export type CalcLineageOutputSymbol = {
  name: string;
  value: bigint;
  size: bigint;
  bind: number;
  bindName: string;
  type: number;
  typeName: string;
  stInfo: string;
  sectionIndex?: number;
  sectionName?: string;
  bytesHex?: string;
  bytesNote?: string;
  bytesOffset?: number;
  bytesTruncated?: boolean;
};

export type CalcLineageItem = {
  id: string;
  fileId: string;
  filePath: string;
  language: string;
  title: string;
  lineStart: number;
  lineEnd: number;
  tone: SourceMapTone;
  note: string;
  place: string;
  segment: string;
  objectId: string;
  objectPath: string;
  inputKind: 'direct' | 'extracted' | 'skipped';
  archive: {
    archivePath?: string;
    member?: string;
    action: 'direct' | 'extracted' | 'skipped';
    satisfies?: string[];
    referencedBy?: string[];
    skippedSymbols?: string[];
  };
  primarySymbol?: string;
  definedSymbols: CalcLineageSymbol[];
  undefinedSymbols: string[];
  resolutionStatus: 'resolved' | 'skipped' | 'unresolved';
  provider?: { objectId: string; objectPath: string; bind: string };
  referencedBy: string[];
  sections: Array<{
    name: string;
    sectionIndex?: number;
    typeCode?: number;
    typeName?: string;
    flagsRaw?: bigint;
    flags?: string[];
    offset?: bigint;
    addralign?: bigint;
    realAddr?: bigint;
    realSize?: bigint;
    teachingBase?: bigint;
    delta?: bigint;
    program?: {
      index: number;
      typeName: string;
      offset: bigint;
      vaddr: bigint;
      filesz: bigint;
      memsz: bigint;
      flagsRaw: number;
      flags: string;
      align: bigint;
    };
    contribution?: {
      objectFile: string;
      address: bigint;
      size: bigint;
      offsetFromBase: bigint;
      archive?: string;
    };
  }>;
  mapContributions: Array<{
    section: string;
    address: bigint;
    size: bigint;
    archive?: string;
  }>;
  patches: CalcLineagePatch[];
  outputSymbol?: CalcLineageOutputSymbol;
  linked: boolean;
};

export type CalcLineageFile = {
  id: string;
  path: string;
  language: string;
  source: string;
  items: CalcLineageItem[];
};

export type CalcLineageSummary = {
  patchCount: number;
  realVerified: number;
  teachingMatches: number;
  totalChecks: number;
};

export type CalcLineage = {
  files: CalcLineageFile[];
  summary: CalcLineageSummary;
};

function symbolBytes(
  calcElf: CalcLinkData['finals']['calc']['elf'],
  calcBytes: Uint8Array,
  symbol: { value: bigint; size: bigint; sectionName?: string },
): { bytesHex?: string; bytesNote?: string; bytesOffset?: number; bytesTruncated?: boolean } {
  if (!symbol.sectionName) return { bytesNote: '没有定义节' };
  const section = findOutputSection(calcElf, symbol.sectionName);
  if (!section) return { bytesNote: `${symbol.sectionName} 节缺失` };
  if (section.type === SECTION_TYPES.SHT_NOBITS) {
    return { bytesNote: 'SHT_NOBITS · 文件里没有字节，装载时清零' };
  }
  const start = Number(section.offset) + Number(symbol.value - section.addr);
  const total = Number(symbol.size > 0n ? symbol.size : 8n);
  const take = Math.min(total, 16);
  if (start < 0 || start >= calcBytes.length) return { bytesNote: '字节范围超出文件' };
  const bytes = calcBytes.subarray(start, Math.min(calcBytes.length, start + take));
  return {
    bytesHex: bytesHex(bytes),
    bytesNote: total > take ? `前 ${take} / ${total} B` : `${total} B`,
    bytesOffset: start,
    bytesTruncated: total > take,
  };
}

/** Build the four-column lineage used by Overview: source → archive/symbol → layout → patches. */
export function buildCalcLineage({
  data,
  layout,
  patches,
  realChecks,
  okLink,
}: {
  data: CalcLinkData;
  layout: TeachingLayout;
  patches: PatchResult[];
  realChecks: RealPatchCheck[];
  okLink: ArchiveLinkResult;
}): CalcLineage {
  const calc = data.finals.calc;
  const output = buildCalcOutputFacts(calc.elf);
  const sectionRows = compareLayoutSections(layout, calc.elf);
  const mapSections = parseMapInputSections(data.mapText);
  const sourceFiles = buildCalcSourceMaps(calc.elf, data.sources);

  const files: CalcLineageFile[] = sourceFiles.map((file) => ({
    id: file.id,
    path: file.path,
    language: file.language,
    source: file.source,
    items: file.items.map((sourceItem) => {
      const meta = ITEM_META[sourceItem.id] ?? {
        objectId: 'main.o',
        sections: [],
      };
      const objectArtifact = data.objects[meta.objectId];
      const object = objectArtifact?.layoutItem.object;
      const definedSymbols: CalcLineageSymbol[] = object
        ? definedGlobalSymbols(object).map((symbol) => {
            const bindCode = symbol.bind === 'global' ? 1 : symbol.bind === 'weak' ? 2 : 0;
            return {
              name: symbol.name,
              value: symbol.value,
              size: symbol.size,
              bind: symbol.bind,
              bindName: symbolBindName(bindCode),
              type: symbol.type,
              typeName: symbolTypeName(symbol.type),
              stInfo: `0x${((bindCode << 4) | symbol.type).toString(16).padStart(2, '0')}`,
              ...(symbol.sectionIndex > 0 ? { sectionIndex: symbol.sectionIndex } : {}),
              ...(symbol.sectionName ? { sectionName: symbol.sectionName } : {}),
            };
          })
        : [];
      const undefinedSymbolsList = object
        ? undefinedSymbols(object).map((symbol) => symbol.name)
        : [];

      const extracted = okLink.extracted.find((entry) => entry.memberId === meta.objectId);
      const skipped = okLink.skipped.find((entry) => entry.memberId === meta.objectId);
      const inputKind: CalcLineageItem['inputKind'] = extracted
        ? 'extracted'
        : skipped
          ? 'skipped'
          : 'direct';
      const archive = {
        ...(extracted || skipped ? { archivePath: 'calc/libcalc.a' } : {}),
        ...(extracted || skipped ? { member: extracted?.memberId ?? skipped?.memberId } : {}),
        action: inputKind,
        ...(extracted
          ? { satisfies: extracted.satisfies, referencedBy: extracted.referencedBy }
          : {}),
        ...(skipped ? { skippedSymbols: skipped.defined } : {}),
      };

      const provider = meta.primarySymbol ? okLink.finalDefinitions[meta.primarySymbol] : undefined;
      const linked = Boolean(meta.primarySymbol && provider);
      const referencedBy = meta.primarySymbol
        ? [
            ...new Set([
              ...patches
                .filter((patch) => patch.symbol === meta.primarySymbol)
                .map((patch) => patch.objectId),
              ...(output.entrySymbol?.name === meta.primarySymbol ? ['e_entry'] : []),
            ]),
          ]
        : [];

      const matchingPatches = patches.filter((patch) => {
        if (meta.patchMode === 'object-text') {
          return patch.objectId === meta.objectId && patch.targetSection === '.text';
        }
        if (meta.patchMode === 'object-data') {
          return patch.objectId === meta.objectId && patch.targetSection === '.data';
        }
        if (meta.patchMode === 'symbol') {
          return patch.symbol === meta.primarySymbol;
        }
        return false;
      });

      const lineagePatches: CalcLineagePatch[] = matchingPatches.map((patch) => {
        const check = realChecks.find((candidate) => candidate.patchKey === patch.key);
        const objectElf = data.objects[patch.objectId]?.layoutItem.elf;
        const relocationIndex = Number(patch.key.split('|').pop() ?? '0');
        const relocationEntry = objectElf?.relocations
          .find((section) => section.sectionName === patch.relocationSection)
          ?.entries.find((entry) => entry.index === relocationIndex);
        return {
          key: patch.key,
          objectId: patch.objectId,
          relocationSection: patch.relocationSection,
          relocationIndex,
          targetSection: patch.targetSection,
          offset: patch.offset,
          type: patch.type,
          ...(relocationEntry
            ? {
                typeCode: relocationEntry.type,
                info: relocationEntry.info,
                symbolIndex: relocationEntry.symbolIndex,
              }
            : {}),
          symbol: patch.symbol,
          addend: patch.addend,
          symbolValueInSection: patch.symbolValueInSection,
          place: patch.place,
          symbolAddress: patch.symbolAddress,
          teachingValue: patch.value,
          placeholderHex: patch.placeholderHex,
          teachingHex: patch.hex,
          ...(check
            ? {
                realHex: check.realHex,
                realPlace: check.realPlace,
                realSymbolAddress: check.realSymbolAddress,
                realValue: check.realValue,
                matchesReal: check.matchesReal,
                matchesTeaching: check.matchesTeaching,
                deltaFromTeaching: check.deltaFromTeaching,
              }
            : {}),
        };
      });

      const mapContributions = mapSections
        .filter(
          (entry) =>
            entry.objectFile === meta.objectId &&
            (meta.sections.length === 0 || meta.sections.includes(entry.section)),
        )
        .map((entry) => ({
          section: entry.section,
          address: entry.address,
          size: entry.size,
          ...(entry.archive ? { archive: entry.archive } : {}),
        }));

      const sections = meta.sections
        .map((name) => {
          const row = sectionRows.find((candidate) => candidate.name === name);
          if (!row) return null;
          const realSection = findOutputSection(calc.elf, name);
          const program =
            realSection && realSection.addr !== 0n
              ? calc.elf.programHeaders.find(
                  (candidate) =>
                    candidate.type === 1 &&
                    realSection.addr >= candidate.vaddr &&
                    realSection.addr < candidate.vaddr + candidate.memsz,
                )
              : undefined;
          const contribution = mapContributions.find((entry) => entry.section === name);
          return {
            name,
            ...(realSection
              ? {
                  sectionIndex: realSection.index,
                  typeCode: realSection.type,
                  typeName: describeSectionType(realSection.type),
                  flagsRaw: realSection.flags,
                  flags: describeSectionFlags(realSection.flags),
                  offset: realSection.offset,
                  addralign: realSection.addralign,
                }
              : {}),
            ...(row.realAddr !== undefined ? { realAddr: row.realAddr } : {}),
            ...(row.realSize !== undefined ? { realSize: row.realSize } : {}),
            teachingBase: row.teachingBase,
            ...(row.delta !== undefined ? { delta: row.delta } : {}),
            ...(program
              ? {
                  program: {
                    index: program.index,
                    typeName: describeProgramHeaderType(program.type),
                    offset: program.offset,
                    vaddr: program.vaddr,
                    filesz: program.filesz,
                    memsz: program.memsz,
                    flagsRaw: program.flags,
                    flags: formatProgramFlags(program.flags).trim() || '—',
                    align: program.align,
                  },
                }
              : {}),
            ...(contribution && realSection
              ? {
                  contribution: {
                    objectFile: meta.objectId,
                    address: contribution.address,
                    size: contribution.size,
                    offsetFromBase: contribution.address - realSection.addr,
                    ...(contribution.archive ? { archive: contribution.archive } : {}),
                  },
                }
              : {}),
          };
        })
        .filter((value): value is NonNullable<typeof value> => Boolean(value));

      const outputFact = meta.primarySymbol ? output.symbols[meta.primarySymbol] : undefined;
      const outputElfSymbol = outputFact ? findFinalSymbol(calc.elf, outputFact.name) : undefined;
      const outputSymbol: CalcLineageOutputSymbol | undefined = outputFact
        ? {
            name: outputFact.name,
            value: outputFact.value,
            size: outputFact.size,
            bind: outputFact.bind,
            bindName: symbolBindName(outputFact.bind),
            type: outputFact.type,
            typeName: symbolTypeName(outputFact.type),
            stInfo: `0x${(((outputFact.bind << 4) | outputFact.type) & 0xff).toString(16).padStart(2, '0')}`,
            ...(outputElfSymbol ? { sectionIndex: outputElfSymbol.sectionIndex } : {}),
            ...(outputFact.sectionName ? { sectionName: outputFact.sectionName } : {}),
            ...symbolBytes(calc.elf, calc.bytes, outputFact),
          }
        : undefined;

      return {
        id: sourceItem.id,
        fileId: file.id,
        filePath: file.path,
        language: file.language,
        title: sourceItem.title,
        lineStart: sourceItem.lineStart,
        lineEnd: sourceItem.lineEnd,
        tone: sourceItem.tone,
        note: sourceItem.note,
        place: sourceItem.place,
        segment: sourceItem.segment,
        objectId: meta.objectId,
        objectPath: object?.path ?? `calc/${meta.objectId}`,
        inputKind,
        archive,
        ...(meta.primarySymbol ? { primarySymbol: meta.primarySymbol } : {}),
        definedSymbols,
        undefinedSymbols: undefinedSymbolsList,
        resolutionStatus: inputKind === 'skipped' ? 'skipped' : linked ? 'resolved' : 'unresolved',
        ...(provider
          ? {
              provider: {
                objectId: provider.providerId,
                objectPath: provider.providerPath,
                bind: provider.bind,
              },
            }
          : {}),
        referencedBy,
        sections,
        mapContributions,
        patches: lineagePatches,
        ...(outputSymbol ? { outputSymbol } : {}),
        linked,
      };
    }),
  }));

  return {
    files,
    summary: {
      patchCount: patches.length,
      realVerified: realChecks.filter((check) => check.matchesReal).length,
      teachingMatches: realChecks.filter((check) => check.matchesTeaching).length,
      totalChecks: realChecks.length,
    },
  };
}

export function formatLineageAddend(addend: bigint): string {
  if (addend === 0n) return '';
  return addend > 0n ? ` + 0x${addend.toString(16)}` : ` − 0x${(-addend).toString(16)}`;
}

export function formatLineageValue(value: bigint): string {
  return hexPad(value, 8);
}
