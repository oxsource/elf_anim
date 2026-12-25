import type { ParsedElf } from '../../core/elf';
import {
  formatPerms,
  programTypeLabel,
  type EntryInstruction,
} from './loaderModel';

/** Minimal structural view of a loaded artifact; LoaderArtifactSpec satisfies it. */
export type RealSpecLike = {
  id: string;
  path: string;
  label?: string;
  elf: ParsedElf;
  loader: {
    interp?: string;
    entrySymbol?: string;
    entryInstr?: EntryInstruction;
    nextInstr?: EntryInstruction;
  };
  artifact: {
    size: number;
    run?: { args: string[]; exitCode: number; stdout: string; stderr: string };
    linkWarnings?: string[];
  };
};

export type RealLoadFact = {
  index: number;
  offset: bigint;
  vaddr: bigint;
  filesz: bigint;
  memsz: bigint;
  flags: number;
  perms: string;
  zeroFill: bigint;
};

export type RealSpecFacts = {
  id: string;
  path: string;
  size: number;
  typeName: string;
  isEtDyn: boolean;
  isDynamic: boolean;
  isPie: boolean;
  entry: bigint;
  entrySymbol: string;
  phoff: bigint;
  phnum: number;
  phentsize: number;
  loads: RealLoadFact[];
  otherHeaders: string[];
  interp?: string;
  entryBytes?: string;
  entryMnemonic?: string;
  entryInstrSize?: number;
  runExitCode?: number;
  runStdout?: string;
  runArgs?: string[];
  linkWarning?: string;
};

function typeNameOf(type: number): string {
  if (type === 3) return 'ET_DYN';
  if (type === 2) return 'ET_EXEC';
  return `e_type=${type}`;
}

/** Derive the reader-facing facts shown in overview, walkthrough and boundary from real ELF fields. */
export function buildRealSpecFacts(spec: RealSpecLike): RealSpecFacts {
  const { elf, loader, artifact } = spec;
  const typeName = typeNameOf(elf.header.type);
  const isEtDyn = elf.header.type === 3;
  const isDynamic = elf.programHeaders.some((program) => program.type === 3);
  const loads: RealLoadFact[] = elf.programHeaders
    .filter((program) => program.type === 1)
    .map((program) => ({
      index: program.index,
      offset: program.offset,
      vaddr: program.vaddr,
      filesz: program.filesz,
      memsz: program.memsz,
      flags: program.flags,
      perms: formatPerms(program.flags),
      zeroFill: program.memsz > program.filesz ? program.memsz - program.filesz : 0n,
    }));
  const otherHeaders = elf.programHeaders
    .filter((program) => program.type !== 1)
    .map((program) => programTypeLabel(program.type));
  const run = artifact.run;
  const linkWarning = artifact.linkWarnings?.[0];
  return {
    id: spec.id,
    path: spec.path,
    size: artifact.size,
    typeName,
    isEtDyn,
    isDynamic,
    isPie: isEtDyn && isDynamic,
    entry: elf.header.entry,
    entrySymbol: loader.entrySymbol ?? '—',
    phoff: elf.header.phoff,
    phnum: elf.header.phnum,
    phentsize: elf.header.phentsize,
    loads,
    otherHeaders,
    ...(loader.interp ? { interp: loader.interp } : {}),
    ...(loader.entryInstr
      ? {
          entryBytes: loader.entryInstr.bytesHex,
          entryMnemonic: loader.entryInstr.mnemonic,
          entryInstrSize: loader.entryInstr.length,
        }
      : {}),
    ...(run
      ? {
          runExitCode: run.exitCode,
          runStdout: run.stdout,
          runArgs: run.args,
        }
      : {}),
    ...(linkWarning ? { linkWarning } : {}),
  };
}

export function findRealSection(elf: ParsedElf, name: string) {
  return elf.sections.find((section) => section.index !== 0 && section.name === name);
}

export function loadByIndex(facts: RealSpecFacts, index: number): RealLoadFact | undefined {
  return facts.loads.find((load) => load.index === index);
}

export function runSummary(facts: RealSpecFacts): string {
  if (facts.runExitCode === undefined) return '无运行记录';
  const firstLine = (facts.runStdout ?? '').trim().split('\n')[0] ?? '';
  const args = facts.runArgs && facts.runArgs.length > 0 ? ` ${facts.runArgs.join(' ')}` : '';
  return `退出码 ${facts.runExitCode} · ${firstLine}${args ? `（参数${args}）` : ''}`;
}

export function layoutBlurb(facts: RealSpecFacts): string {
  if (!facts.isDynamic) return facts.isEtDyn ? 'ET_DYN · 无 PT_INTERP' : '静态 ET_EXEC';
  return facts.isPie ? 'PIE · ET_DYN + PT_INTERP' : '动态 ET_EXEC + PT_INTERP';
}
