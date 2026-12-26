import { describeSectionType } from '../../core/elf';
import { hexPad } from '../../lib/format';
import { buildCalcOutputFacts } from './linkFacts';
import {
  definedGlobalSymbols,
  parseMapInputSections,
  undefinedSymbols,
  type ArchiveLinkResult,
  type PatchResult,
  type RealPatchCheck,
} from './linkerModel';
import type { CalcLinkData } from './useCalcLinkData';

export type PuzzleTone = 'code' | 'rodata' | 'data' | 'bss';

export type PuzzlePiece = {
  id: string;
  objectId: string;
  section: string;
  label: string;
  address?: bigint;
  size: bigint;
  offset?: bigint;
  tone: PuzzleTone;
};

export type PuzzleModule = {
  id: string;
  path: string;
  kind: 'direct' | 'archive-member';
  extracted: boolean;
  skipped: boolean;
  defined: string[];
  references: string[];
  pieces: PuzzlePiece[];
};

export type PuzzleSectionSlot = {
  name: string;
  tone: PuzzleTone;
  addr?: bigint;
  size?: bigint;
  typeName?: string;
  pieces: PuzzlePiece[];
};

export type ModulePuzzle = {
  directModules: PuzzleModule[];
  archive: {
    id: string;
    path: string;
    members: PuzzleModule[];
  };
  sections: PuzzleSectionSlot[];
  resolution: Array<{ symbol: string; provider: string }>;
  summary: {
    artifactSize: number;
    isEtExec: boolean;
    entry: bigint;
    entrySymbol: string;
    programHeaderCount: number;
    loadCount: number;
    exitCode?: number;
    patchCount: number;
    realVerified: number;
    teachingMatches: number;
    totalChecks: number;
    startMainHex?: string;
    accumulatorTeachingHex?: string;
    accumulatorRealHex?: string;
  };
};

const SECTION_DEFS: Array<{ name: string; tone: PuzzleTone }> = [
  { name: '.text', tone: 'code' },
  { name: '.rodata', tone: 'rodata' },
  { name: '.data', tone: 'data' },
  { name: '.bss', tone: 'bss' },
];

function rodataLabel(
  data: CalcLinkData,
  objectId: string,
  sectionName: string,
): string | undefined {
  const artifact = data.objects[objectId];
  if (!artifact) return undefined;
  const section = artifact.elf.sections.find(
    (candidate) => candidate.index !== 0 && candidate.name === sectionName,
  );
  if (!section) return undefined;
  const start = Number(section.offset);
  const end = start + Number(section.size);
  if (start < 0 || end > artifact.bytes.length) return undefined;
  const text = new TextDecoder('utf-8')
    .decode(artifact.bytes.subarray(start, end))
    .split('\0')
    .filter(Boolean)
    .map((value) => `"${value}"`)
    .join(' / ');
  return text || undefined;
}

function labelForPiece(data: CalcLinkData, objectId: string, sectionName: string): string {
  const object = data.objects[objectId]?.layoutItem.object;
  if (object) {
    const symbol = definedGlobalSymbols(object).find(
      (candidate) => candidate.sectionName === sectionName,
    );
    if (symbol) return symbol.name;
  }
  if (sectionName === '.rodata') {
    const strings = rodataLabel(data, objectId, sectionName);
    if (strings) return strings;
  }
  return objectId;
}

/** Build the overall module-puzzle data from real calc objects, archive and relocations. */
export function buildModulePuzzle({
  data,
  okLink,
  patches,
  realChecks,
}: {
  data: CalcLinkData;
  okLink: ArchiveLinkResult;
  patches: PatchResult[];
  realChecks: RealPatchCheck[];
}): ModulePuzzle {
  const calc = data.finals.calc;
  const output = buildCalcOutputFacts(calc.elf);
  const mapSections = parseMapInputSections(data.mapText);
  const extractedIds = new Set(okLink.extracted.map((entry) => entry.memberId));
  const skippedIds = new Set(okLink.skipped.map((entry) => entry.memberId));
  const includedIds = new Set(okLink.includedObjects.map((object) => object.id));

  const sections: PuzzleSectionSlot[] = SECTION_DEFS.map(({ name, tone }) => {
    const fact =
      name === '.text'
        ? output.sections.text
        : name === '.rodata'
          ? output.sections.rodata
          : name === '.data'
            ? output.sections.data
            : output.sections.bss;
    const sectionAddr = fact?.addr;
    const pieces: PuzzlePiece[] = mapSections
      .filter(
        (entry) => entry.section === name && entry.size > 0n && includedIds.has(entry.objectFile),
      )
      .sort((a, b) => Number(a.address - b.address))
      .map((entry) => ({
        id: `${entry.objectFile.replace(/\.o$/, '')}-${name.slice(1)}`,
        objectId: entry.objectFile,
        section: name,
        label: labelForPiece(data, entry.objectFile, name),
        ...(sectionAddr !== undefined
          ? { address: entry.address, offset: entry.address - sectionAddr }
          : { address: entry.address }),
        size: entry.size,
        tone,
      }));
    return {
      name,
      tone,
      ...(fact?.addr !== undefined ? { addr: fact.addr } : {}),
      ...(fact?.size !== undefined ? { size: fact.size } : {}),
      ...(fact?.type !== undefined ? { typeName: describeSectionType(fact.type) } : {}),
      pieces,
    };
  });

  const moduleFromObject = (
    objectId: string,
    kind: PuzzleModule['kind'],
  ): PuzzleModule | undefined => {
    const artifact = data.objects[objectId];
    if (!artifact) return undefined;
    const object = artifact.layoutItem.object;
    return {
      id: objectId,
      path: artifact.artifact.path,
      kind,
      extracted: extractedIds.has(objectId),
      skipped: skippedIds.has(objectId),
      defined: definedGlobalSymbols(object).map((symbol) => symbol.name),
      references: undefinedSymbols(object).map((symbol) => symbol.name),
      pieces: sections.flatMap((section) =>
        section.pieces.filter((piece) => piece.objectId === objectId),
      ),
    };
  };

  const directModules = ['start.o', 'main.o', 'add.o']
    .map((id) => moduleFromObject(id, 'direct'))
    .filter((value): value is PuzzleModule => Boolean(value));
  const archiveMembers = data.archive.members
    .map((id) => moduleFromObject(id, 'archive-member'))
    .filter((value): value is PuzzleModule => Boolean(value));

  const resolution = Object.entries(okLink.finalDefinitions)
    .filter(([symbol]) =>
      ['_start', 'main', 'calc_add', 'calc_mul', 'names', 'calc_accumulator'].includes(symbol),
    )
    .map(([symbol, provider]) => ({ symbol, provider: provider.providerId }));

  const startMainPatch = patches.find(
    (patch) => patch.objectId === 'start.o' && patch.symbol === 'main',
  );
  const accumulatorPatch = patches.find((patch) => patch.symbol === 'calc_accumulator');
  const accumulatorCheck = realChecks.find((check) => check.patchKey === accumulatorPatch?.key);

  return {
    directModules,
    archive: {
      id: 'libcalc.a',
      path: data.archive.artifact.path,
      members: archiveMembers,
    },
    sections,
    resolution,
    summary: {
      artifactSize: calc.artifact.size,
      isEtExec: output.isEtExec,
      entry: output.entry,
      entrySymbol: output.entrySymbol?.name ?? '—',
      programHeaderCount: output.programHeaderCount,
      loadCount: output.loadSegments.length,
      ...(calc.artifact.run?.exitCode !== undefined
        ? { exitCode: calc.artifact.run.exitCode }
        : {}),
      patchCount: patches.length,
      realVerified: realChecks.filter((check) => check.matchesReal).length,
      teachingMatches: realChecks.filter((check) => check.matchesTeaching).length,
      totalChecks: realChecks.length,
      ...(startMainPatch ? { startMainHex: startMainPatch.hex } : {}),
      ...(accumulatorPatch ? { accumulatorTeachingHex: accumulatorPatch.hex } : {}),
      ...(accumulatorCheck ? { accumulatorRealHex: accumulatorCheck.realHex } : {}),
    },
  };
}

export function formatPuzzleAddr(value?: bigint): string {
  return value === undefined ? '—' : hexPad(value, 8);
}
