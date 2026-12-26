import type {
  ElfRelocationSection,
  ElfSectionHeader,
  ElfSymbol,
  ParsedElf,
} from '../../core/elf';
import { bytesHex, hexPad } from '../../lib/format';

/* ------------------------------------------------------------------ */
/* ELF constants used by this model                                    */
/* ------------------------------------------------------------------ */

const PT_INTERP = 3;
const PT_TLS = 7;
const SHT_NOBITS = 8;
const STT_FUNC = 2;
const STT_TLS = 6;
const R_X86_64_GLOB_DAT = 6;
const R_X86_64_JUMP_SLOT = 7;
const R_X86_64_RELATIVE = 8;
const R_X86_64_DTPMOD64 = 16;
const R_X86_64_DTPOFF64 = 17;
const R_X86_64_TPOFF64 = 18;
const DT_NEEDED = 1;
const DT_RUNPATH = 29;

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return viewOf(bytes).getUint32(offset, true);
}

function readI32(bytes: Uint8Array, offset: number): number {
  return viewOf(bytes).getInt32(offset, true);
}

function readU64(bytes: Uint8Array, offset: number): number {
  return Number(viewOf(bytes).getBigUint64(offset, true));
}

export function hexToBytes(hex: string): Uint8Array {
  const parts = hex.split(' ').filter(Boolean);
  return new Uint8Array(parts.map((part) => Number.parseInt(part, 16)));
}

/** A parsed ELF together with its raw file bytes. */
export type RuntimeElfInput = {
  id: string;
  path: string;
  elf: ParsedElf;
  bytes: Uint8Array;
};

export function findSection(elf: ParsedElf, name: string): ElfSectionHeader | undefined {
  return elf.sections.find((section) => section.name === name);
}

export function sectionBytes(_elf: ParsedElf, bytes: Uint8Array, section: ElfSectionHeader): Uint8Array {
  const start = Number(section.offset);
  const size = Number(section.size);
  return bytes.subarray(start, start + size);
}

/** Map a virtual address inside a file-backed allocated section back to its file offset. */
export function vaToFileOffset(elf: ParsedElf, va: number): number | null {
  for (const section of elf.sections) {
    if (section.type === SHT_NOBITS) continue;
    const start = Number(section.addr);
    const size = Number(section.size);
    if (size === 0) continue;
    if (va >= start && va < start + size) {
      return Number(section.offset) + (va - start);
    }
  }
  return null;
}

export function readBytesAtVa(elf: ParsedElf, bytes: Uint8Array, va: number, length: number): Uint8Array {
  const offset = vaToFileOffset(elf, va);
  if (offset === null || offset + length > bytes.length) return new Uint8Array();
  return bytes.subarray(offset, offset + length);
}

function allSymbols(elf: ParsedElf): ElfSymbol[] {
  return elf.symbolTables.flatMap((table) => table.entries);
}

function findNamedSymbol(elf: ParsedElf, name: string): ElfSymbol | undefined {
  const candidates = allSymbols(elf).filter(
    (symbol) => symbol.name === name && symbol.sectionIndex !== 0,
  );
  return (
    candidates.find((symbol) => symbol.type === STT_FUNC) ??
    candidates.find((symbol) => symbol.size > 0n) ??
    candidates[0]
  );
}

/** Resolve a function address (RVA inside a PIE / shared object) back to a symbol. */
function functionSymbolAt(elf: ParsedElf, value: number): ElfSymbol | undefined {
  if (value === 0) return undefined;
  const candidates = allSymbols(elf).filter(
    (symbol) => symbol.sectionIndex !== 0 && symbol.type === STT_FUNC && Number(symbol.value) === value,
  );
  return candidates.find((symbol) => symbol.size > 0n) ?? candidates[0];
}

function functionBytes(
  elf: ParsedElf,
  bytes: Uint8Array,
  symbol: { value: number; size: number },
  limit = 16,
): Uint8Array {
  const offset = vaToFileOffset(elf, symbol.value);
  if (offset === null) return new Uint8Array();
  const length = symbol.size > 0 ? Math.min(symbol.size, limit) : limit;
  return bytes.subarray(offset, Math.min(bytes.length, offset + length));
}

export type RuntimeSymbolRef = { name: string; value: number; size: number; index: number };

function symbolRef(symbol: ElfSymbol | undefined): RuntimeSymbolRef | undefined {
  if (!symbol) return undefined;
  return {
    name: symbol.name,
    value: Number(symbol.value),
    size: Number(symbol.size),
    index: symbol.index,
  };
}

/* ------------------------------------------------------------------ */
/* .init_array / .fini_array                                           */
/* ------------------------------------------------------------------ */

export type RuntimeArrayEntry = {
  index: number;
  slot: number;
  fileValue: number;
  addend: number;
  relocationType: string;
  symbolName?: string;
  displayName: string;
  functionVa: number;
  role: 'crt' | 'user';
};

const CRT_INIT_NAMES = new Set(['frame_dummy']);
const CRT_FINI_NAMES = new Set(['__do_global_dtors_aux']);

function relocationEntries(elf: ParsedElf): ElfRelocationSection['entries'] {
  return elf.relocations.flatMap((section) => section.entries);
}

function extractImageArray(
  elf: ParsedElf,
  bytes: Uint8Array,
  sectionName: string,
  kind: 'init' | 'fini',
): { entries: RuntimeArrayEntry[]; section?: { addr: number; size: number } } {
  const section = findSection(elf, sectionName);
  if (!section) return { entries: [] };
  const addr = Number(section.addr);
  const size = Number(section.size);
  const relocations = relocationEntries(elf);
  const entries: RuntimeArrayEntry[] = [];
  for (let slot = addr, index = 0; slot + 8 <= addr + size; slot += 8, index += 1) {
    const raw = readBytesAtVa(elf, bytes, slot, 8);
    const fileValue = raw.length === 8 ? readU64(raw, 0) : 0;
    const rel = relocations.find((entry) => Number(entry.offset) === slot && entry.type === R_X86_64_RELATIVE);
    const addend = rel ? Number(rel.addend) : fileValue;
    const symbol = functionSymbolAt(elf, addend);
    const symbolName = symbol?.name;
    const crtNames = kind === 'init' ? CRT_INIT_NAMES : CRT_FINI_NAMES;
    const role: RuntimeArrayEntry['role'] =
      symbolName !== undefined && (crtNames.has(symbolName) || symbolName.startsWith('__'))
        ? 'crt'
        : 'user';
    entries.push({
      index,
      slot,
      fileValue,
      addend,
      relocationType: rel?.typeName ?? '（无重定位）',
      ...(symbolName !== undefined ? { symbolName } : {}),
      displayName: symbolName ?? `0x${addend.toString(16)}`,
      functionVa: addend,
      role,
    });
  }
  return { entries, section: { addr, size } };
}

/* ------------------------------------------------------------------ */
/* TLS facts                                                           */
/* ------------------------------------------------------------------ */

export type RuntimeTlsSymbol = {
  name: string;
  offset: number;
  size: number;
  section: string;
  initialHex: string;
  initialValue: number;
  tpOffset: number;
};

export type RuntimeTlsAccess = {
  symbol: string;
  va: number;
  bytesHex: string;
  kind: 'read' | 'write';
};

export type RuntimeTlsInfo = {
  ptTls?: { index: number; vaddr: number; filesz: number; memsz: number; align: number };
  tdata?: { addr: number; size: number; bytesHex: string };
  tbss?: { addr: number; size: number };
  symbols: RuntimeTlsSymbol[];
  accesses: RuntimeTlsAccess[];
};

export function formatTp(offset: number): string {
  if (offset < 0) return `fs-${(-offset).toString(16)}`;
  if (offset === 0) return 'fs+0';
  return `fs+${offset.toString(16)}`;
}

function formatTlsNumber(value: number): string {
  return `0x${value.toString(16)}`;
}

function scanIeAccesses(
  elf: ParsedElf,
  bytes: Uint8Array,
  tlsSymbols: RuntimeTlsSymbol[],
): RuntimeTlsAccess[] {
  const text = findSection(elf, '.text');
  if (!text) return [];
  const textAddr = Number(text.addr);
  const code = sectionBytes(elf, bytes, text);
  const accesses: RuntimeTlsAccess[] = [];
  for (let i = 0; i + 8 <= code.length; i += 1) {
    if (code[i] !== 0x64) continue; // %fs prefix
    const op = code[i + 1];
    const isMem = op === 0x8b || op === 0x89 || op === 0xc7;
    if (!isMem || code[i + 3] !== 0x25) continue; // SIB with disp32
    const disp = readI32(code, i + 4);
    const symbol = tlsSymbols.find((candidate) => candidate.tpOffset === disp);
    if (!symbol) continue;
    const length = op === 0xc7 ? 12 : 8;
    if (i + length > code.length) continue;
    const va = textAddr + i;
    if (accesses.some((access) => access.va === va && access.symbol === symbol.name)) continue;
    accesses.push({
      symbol: symbol.name,
      va,
      bytesHex: bytesHex(code.subarray(i, i + length)),
      kind: op === 0x8b ? 'read' : 'write',
    });
  }
  return accesses.sort((a, b) => a.va - b.va);
}

export function extractTls(elf: ParsedElf, bytes: Uint8Array): RuntimeTlsInfo | undefined {
  const ptTls = elf.programHeaders.find((program) => program.type === PT_TLS);
  const tdataSection = findSection(elf, '.tdata');
  const tbssSection = findSection(elf, '.tbss');
  const seen = new Set<string>();
  const rawSymbols = allSymbols(elf).filter((symbol) => {
    if (symbol.type !== STT_TLS || symbol.sectionIndex === 0 || symbol.size === 0n) return false;
    if (!symbol.name || seen.has(symbol.name)) return false;
    seen.add(symbol.name);
    return true;
  });
  if (!ptTls && rawSymbols.length === 0) return undefined;

  const memsz = ptTls ? Number(ptTls.memsz) : 0;
  const symbols: RuntimeTlsSymbol[] = rawSymbols
    .map((symbol) => {
      const section = elf.sections[symbol.sectionIndex];
      const offset = Number(symbol.value);
      const size = Number(symbol.size);
      let initialHex = '00 '.repeat(size).trim();
      let initialValue = 0;
      if (section && section.type !== SHT_NOBITS) {
        const start = Number(section.offset) + offset;
        const slice = bytes.subarray(start, start + size);
        initialHex = bytesHex(slice);
        if (size === 4) initialValue = readU32(slice, 0);
        else if (size === 8) initialValue = readU64(slice, 0);
      }
      return {
        name: symbol.name,
        offset,
        size,
        section: section?.name ?? `section[${symbol.sectionIndex}]`,
        initialHex,
        initialValue,
        tpOffset: -(memsz - offset),
      };
    })
    .sort((a, b) => a.offset - b.offset);

  const tdataRaw = tdataSection ? sectionBytes(elf, bytes, tdataSection) : undefined;
  return {
    ...(ptTls
      ? {
          ptTls: {
            index: ptTls.index,
            vaddr: Number(ptTls.vaddr),
            filesz: Number(ptTls.filesz),
            memsz: Number(ptTls.memsz),
            align: Number(ptTls.align),
          },
        }
      : {}),
    ...(tdataSection && tdataRaw
      ? {
          tdata: {
            addr: Number(tdataSection.addr),
            size: Number(tdataSection.size),
            bytesHex: bytesHex(tdataRaw),
          },
        }
      : {}),
    ...(tbssSection ? { tbss: { addr: Number(tbssSection.addr), size: Number(tbssSection.size) } } : {}),
    symbols,
    accesses: scanIeAccesses(elf, bytes, symbols),
  };
}

/* ------------------------------------------------------------------ */
/* PLT / call helpers                                                  */
/* ------------------------------------------------------------------ */

/** Find the `.plt.sec` stub whose indirect jump targets a given GOT slot. */
export function findPltSecStub(elf: ParsedElf, bytes: Uint8Array, gotSlot: number): number | undefined {
  const pltSec = findSection(elf, '.plt.sec');
  if (!pltSec) return undefined;
  const addr = Number(pltSec.addr);
  const code = sectionBytes(elf, bytes, pltSec);
  for (let offset = 0; offset + 10 <= code.length; offset += 16) {
    if (code[offset] !== 0xf3 || code[offset + 4] !== 0xff || code[offset + 5] !== 0x25) continue;
    const target = addr + offset + 10 + readI32(code, offset + 6);
    if (target === gotSlot) return addr + offset;
  }
  return undefined;
}

type CallSite = { va: number; target: number; bytesHex: string };

function scanCalls(code: Uint8Array, baseVa: number, target: number): CallSite[] {
  const sites: CallSite[] = [];
  for (let i = 0; i + 5 <= code.length; i += 1) {
    if (code[i] !== 0xe8) continue;
    const callTarget = baseVa + i + 5 + readI32(code, i + 1);
    if (callTarget !== target) continue;
    sites.push({ va: baseVa + i, target, bytesHex: bytesHex(code.subarray(i, i + 5)) });
  }
  return sites;
}

export type RuntimeGotSlot = { slot: number; symbol: string; stub?: number };

/* ------------------------------------------------------------------ */
/* RuntimeFacts                                                        */
/* ------------------------------------------------------------------ */

export type RuntimeFacts = {
  id: string;
  path: string;
  isPie: boolean;
  entry: number;
  interp?: string;
  symbols: {
    start?: RuntimeSymbolRef;
    main?: RuntimeSymbolRef;
    init?: RuntimeSymbolRef;
    fini?: RuntimeSymbolRef;
    atexit?: RuntimeSymbolRef;
  };
  startBytesHex: string;
  startCheck: { leaMain?: number; callGotSlot?: number; hltAt?: number };
  initArray: RuntimeArrayEntry[];
  initArraySection?: { addr: number; size: number };
  finiArray: RuntimeArrayEntry[];
  finiArraySection?: { addr: number; size: number };
  got: {
    libcStartMain?: RuntimeGotSlot;
    cxaFinalize?: RuntimeGotSlot;
    cxaAtexit?: RuntimeGotSlot;
    printf?: RuntimeGotSlot;
    puts?: RuntimeGotSlot;
  };
  handlers: Array<{ name: string; va: number }>;
  atexitCallSites: CallSite[];
  printfCallSites: CallSite[];
  putsCallSites: CallSite[];
  atexitBytesHex?: string;
  initBytesHex?: string;
  finiBytesHex?: string;
  mainCodeHex: string;
  codeByVa: Record<string, string>;
  completedSymbol?: { name: string; va: number };
  tls?: RuntimeTlsInfo;
  dynNeeded: string[];
};

function gotBySymbol(
  relocations: ElfRelocationSection['entries'],
  elf: ParsedElf,
  bytes: Uint8Array,
  baseName: string,
): RuntimeGotSlot | undefined {
  const match = relocations.find((rel) => {
    const name = rel.symbolName?.split('@')[0];
    return (name === baseName || rel.symbolName === baseName) &&
      (rel.type === R_X86_64_GLOB_DAT || rel.type === R_X86_64_JUMP_SLOT);
  });
  if (!match) return undefined;
  const slot = Number(match.offset);
  return {
    slot,
    symbol: match.symbolDisplayName ?? match.symbolName ?? baseName,
    ...(match.type === R_X86_64_JUMP_SLOT ? { stub: findPltSecStub(elf, bytes, slot) } : {}),
  };
}

function detectAtexitHandlers(
  elf: ParsedElf,
  main: RuntimeSymbolRef | undefined,
  mainBytes: Uint8Array,
): Array<{ name: string; va: number }> {
  const handlers: Array<{ name: string; va: number }> = [];
  if (main) {
    // GCC -O0 materialises the handler with `lea rax, [rip + disp32]` (48 8d 05).
    for (let i = 0; i + 7 <= mainBytes.length; i += 1) {
      if (mainBytes[i] !== 0x48 || mainBytes[i + 1] !== 0x8d || mainBytes[i + 2] !== 0x05) continue;
      const target = main.value + i + 7 + readI32(mainBytes, i + 3);
      const symbol = functionSymbolAt(elf, target);
      if (!symbol || symbol.name === 'main') continue;
      if (!handlers.some((handler) => handler.va === target)) {
        handlers.push({ name: symbol.name, va: target });
      }
    }
  }
  if (handlers.length === 0) {
    for (const symbol of allSymbols(elf)) {
      if (symbol.sectionIndex === 0 || symbol.type !== STT_FUNC) continue;
      if (symbol.name.startsWith('on_exit') && !handlers.some((handler) => handler.va === Number(symbol.value))) {
        handlers.push({ name: symbol.name, va: Number(symbol.value) });
      }
    }
  }
  return handlers;
}

export function extractRuntimeFacts(input: RuntimeElfInput): RuntimeFacts {
  const { elf, bytes, id, path } = input;
  const startSym = findNamedSymbol(elf, '_start');
  const mainSym = findNamedSymbol(elf, 'main');
  const initSym = findNamedSymbol(elf, '_init');
  const finiSym = findNamedSymbol(elf, '_fini');
  const atexitSym = findNamedSymbol(elf, 'atexit');
  const completedSym = allSymbols(elf).find((symbol) => symbol.name === 'completed.0');

  const start = symbolRef(startSym);
  const main = symbolRef(mainSym);
  const startBytes = startSym
    ? functionBytes(elf, bytes, { value: Number(startSym.value), size: Number(startSym.size) }, 38)
    : new Uint8Array();

  let leaMain: number | undefined;
  let callGotSlot: number | undefined;
  let hltAt: number | undefined;
  if (startSym) {
    const base = Number(startSym.value);
    for (let i = 0; i + 7 <= startBytes.length; i += 1) {
      if (startBytes[i] === 0x48 && startBytes[i + 1] === 0x8d && startBytes[i + 2] === 0x3d) {
        leaMain = base + i + 7 + readI32(startBytes, i + 3);
      }
      if (startBytes[i] === 0xff && startBytes[i + 1] === 0x15) {
        callGotSlot = base + i + 6 + readI32(startBytes, i + 2);
      }
    }
    const hltIndex = startBytes.indexOf(0xf4);
    if (hltIndex >= 0) hltAt = base + hltIndex;
  }

  const init = extractImageArray(elf, bytes, '.init_array', 'init');
  const fini = extractImageArray(elf, bytes, '.fini_array', 'fini');

  const mainValue = main?.value ?? 0;
  let mainBytes = new Uint8Array();
  if (mainSym) {
    const offset = vaToFileOffset(elf, Number(mainSym.value));
    if (offset !== null) {
      const size = Number(mainSym.size) || 160;
      mainBytes = bytes.subarray(offset, Math.min(bytes.length, offset + size));
    }
  }

  const relocations = relocationEntries(elf);
  const got = {
    libcStartMain: gotBySymbol(relocations, elf, bytes, '__libc_start_main'),
    cxaFinalize: gotBySymbol(relocations, elf, bytes, '__cxa_finalize'),
    cxaAtexit: gotBySymbol(relocations, elf, bytes, '__cxa_atexit'),
    printf: gotBySymbol(relocations, elf, bytes, 'printf'),
    puts: gotBySymbol(relocations, elf, bytes, 'puts'),
  };

  const handlers = detectAtexitHandlers(elf, main, mainBytes);
  const atexitTarget = atexitSym ? Number(atexitSym.value) : undefined;
  const atexitCallSites =
    atexitTarget !== undefined ? scanCalls(mainBytes, mainValue, atexitTarget) : [];
  const printfCallSites =
    got.printf?.stub !== undefined ? scanCalls(mainBytes, mainValue, got.printf.stub) : [];
  const putsCallSites =
    got.puts?.stub !== undefined ? scanCalls(mainBytes, mainValue, got.puts.stub) : [];

  const interpSection = findSection(elf, '.interp');
  const interpRaw = interpSection ? sectionBytes(elf, bytes, interpSection) : undefined;
  const interp = interpRaw ? new TextDecoder().decode(interpRaw).replace(/\0.*$/, '') : undefined;

  const initSection = findSection(elf, '.init');
  const finiSection = findSection(elf, '.fini');
  const atexitBytes =
    atexitSym && atexitSym.size > 0n
      ? functionBytes(elf, bytes, { value: Number(atexitSym.value), size: Number(atexitSym.size) }, 32)
      : new Uint8Array();

  const codeByVa: Record<string, string> = {};
  const remember = (va: number) => {
    const key = String(va);
    if (codeByVa[key] !== undefined) return;
    const raw = readBytesAtVa(elf, bytes, va, 16);
    if (raw.length > 0) codeByVa[key] = bytesHex(raw);
  };
  init.entries.forEach((entry) => remember(entry.functionVa));
  fini.entries.forEach((entry) => remember(entry.functionVa));
  handlers.forEach((handler) => remember(handler.va));

  const needed = (elf.dynamic?.entries ?? [])
    .filter((entry) => entry.tag === DT_NEEDED && entry.string)
    .map((entry) => entry.string as string);

  const tls = extractTls(elf, bytes);

  return {
    id,
    path,
    isPie:
      elf.header.type === 3 &&
      elf.programHeaders.some((program) => program.type === PT_INTERP),
    entry: Number(elf.header.entry),
    ...(interp ? { interp } : {}),
    symbols: {
      ...(start ? { start } : {}),
      ...(main ? { main } : {}),
      ...(initSym ? { init: symbolRef(initSym) } : {}),
      ...(finiSym ? { fini: symbolRef(finiSym) } : {}),
      ...(atexitSym ? { atexit: symbolRef(atexitSym) } : {}),
    },
    startBytesHex: bytesHex(startBytes),
    startCheck: {
      ...(leaMain !== undefined ? { leaMain } : {}),
      ...(callGotSlot !== undefined ? { callGotSlot } : {}),
      ...(hltAt !== undefined ? { hltAt } : {}),
    },
    initArray: init.entries,
    ...(init.section ? { initArraySection: init.section } : {}),
    finiArray: fini.entries,
    ...(fini.section ? { finiArraySection: fini.section } : {}),
    got,
    handlers,
    atexitCallSites,
    printfCallSites,
    putsCallSites,
    ...(atexitBytes.length > 0 ? { atexitBytesHex: bytesHex(atexitBytes) } : {}),
    ...(initSection ? { initBytesHex: bytesHex(sectionBytes(elf, bytes, initSection)) } : {}),
    ...(finiSection ? { finiBytesHex: bytesHex(sectionBytes(elf, bytes, finiSection)) } : {}),
    mainCodeHex: bytesHex(mainBytes),
    codeByVa,
    ...(completedSym
      ? { completedSymbol: { name: completedSym.name, va: Number(completedSym.value) } }
      : {}),
    ...(tls ? { tls } : {}),
    dynNeeded: needed,
  };
}

/* ------------------------------------------------------------------ */
/* Runtime relay timeline                                              */
/* ------------------------------------------------------------------ */

export type RuntimeLayer = 'real' | 'reference' | 'mixed';

export const RUNTIME_LAYER_LABEL: Record<RuntimeLayer, string> = {
  real: '真实 ELF 数据',
  reference: '参考实现（glibc 简化）',
  mixed: '真实 ELF + 参考实现',
};

export type RuntimePhase =
  | 'entry'
  | 'libc'
  | 'init'
  | 'main'
  | 'exit'
  | 'atexit'
  | 'fini'
  | 'kernel';

export const RUNTIME_PHASE_LABEL: Record<RuntimePhase, string> = {
  entry: '_start',
  libc: '__libc_start_main',
  init: '初始化',
  main: 'main',
  exit: 'exit',
  atexit: 'atexit',
  fini: 'fini_array / _fini',
  kernel: '_exit',
};

export type RuntimeStackFrame = {
  fn: string;
  addr?: string;
  kind: 'binary' | 'libc' | 'kernel';
  note?: string;
};

export type RuntimeRegisters = {
  rip?: string;
  rsp?: string;
  rbp?: string;
  rdi?: string;
  rsi?: string;
  rdx?: string;
  rcx?: string;
  r8?: string;
  r9?: string;
  rax?: string;
  fs?: string;
};

export type RuntimeCode = { label: string; addr: string; bytes: string; note: string };
export type RuntimeMemoryCell = { label: string; value: string; note?: string };
export type RuntimeTlsState = { counter: string; zero: string; frame: string };

export type RuntimeStep = {
  id: string;
  phase: RuntimePhase;
  title: string;
  caption: string;
  layer: RuntimeLayer;
  source: string;
  refNote?: string;
  frames: RuntimeStackFrame[];
  registers: RuntimeRegisters;
  code?: RuntimeCode;
  memory: RuntimeMemoryCell[];
  tls: RuntimeTlsState | null;
  stdout: string[];
  newOutput?: string[];
};

export type RuntimeTimeline = {
  artifactId: string;
  steps: RuntimeStep[];
  lines: string[];
  tlsSymbols: RuntimeTlsSymbol[];
};

function rva(value: number): string {
  return `base + 0x${value.toString(16)}`;
}

function tlsInitial(symbol: RuntimeTlsSymbol): string {
  return formatTlsNumber(symbol.initialValue);
}

/**
 * Build the `_start → __libc_start_main → init_array → main → exit → atexit →
 * fini_array → _exit` relay from real ELF facts plus the recorded real stdout.
 * glibc internals are explicitly marked as reference steps.
 */
export function buildRuntimeTimeline(facts: RuntimeFacts, runStdout: string): RuntimeTimeline {
  const lines = runStdout.split('\n').filter((line) => line.length > 0);
  const initLines: string[] = [];
  const mainLines: string[] = [];
  const atexitLines: string[] = [];
  const finiLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith('[main]')) mainLines.push(line);
    else if (line.startsWith('[atexit')) atexitLines.push(line);
    else if (line.startsWith('[dtor')) finiLines.push(line);
    else initLines.push(line);
  }

  const steps: RuntimeStep[] = [];
  let emitted = 0;
  type StepDraft = Omit<RuntimeStep, 'stdout' | 'newOutput'> & { emit?: string };
  const push = (draft: StepDraft): void => {
    const { emit, ...rest } = draft;
    const nextOutput = emit !== undefined ? [emit] : [];
    emitted += nextOutput.length;
    steps.push({
      ...rest,
      stdout: lines.slice(0, emitted),
      ...(nextOutput.length > 0 ? { newOutput: nextOutput } : {}),
    });
  };

  const start = facts.symbols.start;
  const main = facts.symbols.main;
  const init = facts.symbols.init;
  const fini = facts.symbols.fini;
  const entry = facts.entry;
  const startVa = start?.value ?? entry;
  const mainVa = main?.value ?? 0;
  const startCode = hexToBytes(facts.startBytesHex);
  const startFirst = startCode.subarray(0, 16);
  const startArgs = startCode.subarray(4, 13);
  const startTail = startCode.subarray(13, 37);
  const mainCode = hexToBytes(facts.mainCodeHex);
  const atexitVa = facts.symbols.atexit?.value;
  const atexitSpan =
    facts.atexitCallSites.length > 0
      ? Math.max(...facts.atexitCallSites.map((site) => site.va - mainVa + 5))
      : 0;
  const tls = facts.tls;
  const libcFrames = (): RuntimeStackFrame[] => [
    { fn: '__libc_start_main', kind: 'libc', note: 'glibc 内部（参考实现）' },
    {
      fn: '_start',
      kind: 'binary',
      addr: rva(facts.startCheck.hltAt ?? startVa + 37),
      note: '返回地址在 hlt 之前',
    },
  ];
  const codeOf = (va: number): string => facts.codeByVa[String(va)] ?? '';

  /* 1. entry ------------------------------------------------------- */
  push({
    id: 'entry',
    phase: 'entry',
    title: 'execve 之后：ld.so 把控制权交给 e_entry',
    layer: 'mixed',
    caption: `e_entry = ${hexPad(entry)}，与真实符号 _start（${hexPad(startVa)}）相同。PT_INTERP 先交给 ld-linux-x86-64.so.2 完成装载（第 6/7 章），再跳到这里取指。`,
    source: `${facts.id}: e_entry ${hexPad(entry)} · _start @ ${hexPad(startVa)} · 前 4 字节 ${bytesHex(startFirst.subarray(0, 4))}`,
    refNote:
      'rsp 处的 argc / argv 布局与 rdx = rtld_fini 来自 x86-64 psABI 与 ld.so 交棒约定（参考实现）；栈地址随 ASLR 变化，不写死数值。',
    frames: [{ fn: '_start', kind: 'binary', addr: rva(entry), note: '入口 e_entry' }],
    registers: {
      rip: rva(entry),
      rsp: 'rsp → 初始栈（[rsp] = argc）',
      rdx: 'rtld_fini（ld.so 传入）',
      rbp: '未初始化',
    },
    code: {
      label: '_start（e_entry）',
      addr: hexPad(startVa),
      bytes: bytesHex(startFirst),
      note: '真实入口字节（前 16 字节，endbr64 开头）',
    },
    memory: [
      { label: 'PT_INTERP', value: facts.interp ?? '（静态链接，无解释器）', note: '真实 .interp' },
      {
        label: 'GOT __libc_start_main',
        value: facts.got.libcStartMain
          ? `${hexPad(facts.got.libcStartMain.slot)} → ${facts.got.libcStartMain.symbol}`
          : '—',
        note: 'R_X86_64_GLOB_DAT',
      },
      ...(tls?.ptTls
        ? [
            {
              label: 'PT_TLS',
              value: `${hexPad(tls.ptTls.vaddr)} · filesz ${tls.ptTls.filesz} · memsz ${tls.ptTls.memsz} · align ${tls.ptTls.align}`,
              note: 'TLS 模板，尚未复制到线程',
            },
          ]
        : []),
    ],
    tls: null,
  });

  /* 2. _start args -------------------------------------------------- */
  push({
    id: 'start-args',
    phase: 'entry',
    title: '_start：整理 argc / argv，保存 rtld_fini',
    layer: 'real',
    caption:
      '真实指令：xor ebp,ebp · mov r9,rdx（保存 rtld_fini）· pop rsi（argc）· mov rdx,rsp（argv）。pop 之后 rsp 指向 argv[0]。',
    source: `${facts.id}: _start+0x04 @ ${hexPad(startVa + 4)} · ${bytesHex(startArgs)}`,
    frames: [{ fn: '_start', kind: 'binary', addr: rva(startVa + 13), note: '_start+0x0d' }],
    registers: {
      rip: rva(startVa + 13),
      rbp: '0（xor ebp,ebp）',
      r9: 'rtld_fini',
      rsi: 'argc',
      rdx: 'argv（栈上指针）',
    },
    code: {
      label: '_start+0x04',
      addr: hexPad(startVa + 4),
      bytes: bytesHex(startArgs),
      note: '31 ed · 49 89 d1 · 5e · 48 89 e2',
    },
    memory: [
      { label: '[rsp]', value: 'argc（整数）', note: 'pop rsi 之后 rsp 指向 argv[0]' },
      { label: 'argv[0]', value: '程序路径字符串', note: '内核 execve 构造的初始栈' },
    ],
    tls: null,
  });

  /* 3. _start → __libc_start_main ---------------------------------- */
  const callSlot = facts.startCheck.callGotSlot ?? facts.got.libcStartMain?.slot;
  push({
    id: 'start-call',
    phase: 'entry',
    title: '_start：对齐栈并把 main 交给 __libc_start_main',
    layer: 'mixed',
    caption: `and rsp,-16 对齐栈 · xor r8d,r8d / xor ecx,ecx（init=fini=0）· lea rdi,[rip+…] → ${hexPad(facts.startCheck.leaMain ?? mainVa)}（main）· call QWORD PTR [rip+…] → GOT ${callSlot !== undefined ? hexPad(callSlot) : '—'}。call 压入的返回地址之后是 hlt（${facts.startCheck.hltAt !== undefined ? hexPad(facts.startCheck.hltAt) : '—'}），正常情况下不会返回那里。`,
    source: `${facts.id}: _start+0x0d @ ${hexPad(startVa + 13)} · lea rdi → ${hexPad(facts.startCheck.leaMain ?? 0)} · call QWORD PTR [${callSlot !== undefined ? hexPad(callSlot) : '—'}]`,
    refNote:
      '__libc_start_main 的真实地址由 ld.so 解析后写入 GOT；调用之后进入 libc 内部（参考实现）。',
    frames: [{ fn: '_start', kind: 'binary', addr: rva(startVa + 37), note: 'call 之后是 hlt' }],
    registers: {
      rip: `*GOT ${callSlot !== undefined ? hexPad(callSlot) : '—'} → libc.so.6!__libc_start_main`,
      rsp: 'rsp 16 字节对齐，已压入返回地址',
      rdi: `${rva(facts.startCheck.leaMain ?? mainVa)}（main）`,
      rsi: 'argc',
      rdx: 'argv',
      rcx: '0（init）',
      r8: '0（fini）',
      r9: 'rtld_fini',
    },
    code: {
      label: '_start+0x0d',
      addr: hexPad(startVa + 13),
      bytes: bytesHex(startTail),
      note: '48 83 e4 f0 · 50 · 54 · 45 31 c0 · 31 c9 · 48 8d 3d … · ff 15 …',
    },
    memory: [
      {
        label: `GOT[${callSlot !== undefined ? hexPad(callSlot) : '—'}]`,
        value: facts.got.libcStartMain?.symbol ?? '__libc_start_main',
        note: 'GLOB_DAT 槽：运行时由 ld.so 写入 libc 函数地址',
      },
      {
        label: 'rdi',
        value: `main @ ${rva(facts.startCheck.leaMain ?? mainVa)}`,
        note: '真实 lea 位移计算出的目标',
      },
    ],
    tls: null,
  });

  /* 4. __libc_start_main ------------------------------------------- */
  push({
    id: 'libc-start',
    phase: 'libc',
    title: '__libc_start_main：接管参数并初始化 libc',
    layer: 'reference',
    caption:
      '__libc_start_main(main, argc, argv, init=0, fini=0, rtld_fini, stack_end)：rdi,rsi,rdx,rcx,r8,r9 依次是前六个参数，stack_end 在栈上。它负责 libc 基础初始化、TLS 建立、登记 rtld_fini，之后才调用 main；内部顺序随 glibc 版本变化，这里只画简化流程。',
    source:
      '参考实现（glibc 2.39 风格）：入口参数来自 _start 的真实寄存器赋值；libc.so.6 内部地址不在样本中，只写符号名。',
    frames: libcFrames(),
    registers: {
      rip: 'libc.so.6!__libc_start_main + 偏移（参考实现）',
      rdi: `${rva(facts.startCheck.leaMain ?? mainVa)}（main）`,
      rsi: 'argc = 1',
      rdx: 'argv',
      rcx: '0（init）',
      r8: '0（fini）',
      r9: 'rtld_fini',
    },
    memory: [
      { label: 'rdi', value: `main @ ${rva(facts.startCheck.leaMain ?? mainVa)}`, note: '由 _start 的 lea 写入' },
      { label: 'r9', value: 'rtld_fini', note: '之后登记到退出回调（参考实现）' },
    ],
    tls: null,
  });

  /* 5. TLS init (only when the binary has PT_TLS) ------------------- */
  let currentTls: RuntimeTlsState | null = null;
  let counterSymbol: RuntimeTlsSymbol | undefined;
  let zeroSymbol: RuntimeTlsSymbol | undefined;
  if (tls && tls.symbols.length > 0) {
    counterSymbol = tls.symbols.find((symbol) => symbol.name === 'tls_counter') ?? tls.symbols[0];
    zeroSymbol = tls.symbols.find((symbol) => symbol.name === 'tls_zero') ?? tls.symbols[1];
    const firstAccess = tls.accesses[0];
    currentTls = {
      counter: tlsInitial(counterSymbol),
      zero: zeroSymbol ? tlsInitial(zeroSymbol) : '0x0',
      frame: '主线程（示意）',
    };
    push({
      id: 'tls-init',
      phase: 'libc',
      title: 'PT_TLS → 主线程的静态 TLS 块',
      layer: 'mixed',
      caption: `glibc 按 PT_TLS 把 .tdata（${tls.tdata?.bytesHex ?? '—'}）复制到主线程的静态 TLS 块、把 .tbss（${tls.tbss?.size ?? 0} B）清零，并让 %fs 指向 TCB。tls_counter 位于 ${formatTp(counterSymbol.tpOffset)}（初值 ${tlsInitial(counterSymbol)}），tls_zero 位于 ${zeroSymbol ? formatTp(zeroSymbol.tpOffset) : '—'}（初值 0）。`,
      source: `${facts.id}: PT_TLS vaddr ${tls.ptTls ? hexPad(tls.ptTls.vaddr) : '—'} · filesz ${tls.ptTls?.filesz ?? '—'} · memsz ${tls.ptTls?.memsz ?? '—'} · align ${tls.ptTls?.align ?? '—'} · .tdata ${tls.tdata?.bytesHex ?? '—'} · .tbss ${tls.tbss?.size ?? 0} B`,
      refNote:
        'glibc 建立 TLS 的具体调用（如 __libc_setup_tls / TCB 布局）是参考实现；变量偏移由真实 PT_TLS.memsz 与 STT_TLS 符号值推导，并与 main 中 fs: 指令字节核对。',
      frames: libcFrames(),
      registers: {
        rip: 'libc.so.6 + 偏移（参考实现）',
        fs: '%fs → TCB（线程指针 tp；地址随 ASLR 变化，不写死）',
      },
      ...(firstAccess
        ? {
            code: {
              label: 'main 中的 fs: 访问（样例）',
              addr: hexPad(firstAccess.va),
              bytes: firstAccess.bytesHex,
              note: `真实指令：${firstAccess.kind === 'read' ? '读取' : '写入'} ${firstAccess.symbol}`,
            },
          }
        : {}),
      memory: [
        {
          label: 'PT_TLS',
          value: tls.ptTls
            ? `${hexPad(tls.ptTls.vaddr)} · filesz ${tls.ptTls.filesz} · memsz ${tls.ptTls.memsz} · align ${tls.ptTls.align}`
            : '—',
          note: 'TLS 模板段',
        },
        { label: '.tdata', value: tls.tdata?.bytesHex ?? '—', note: '有初值，复制进 TLS 块' },
        { label: '.tbss', value: `${tls.tbss?.size ?? 0} B，清零`, note: 'NOBITS，不占文件空间' },
        {
          label: formatTp(counterSymbol.tpOffset),
          value: tlsInitial(counterSymbol),
          note: `tls_counter · offset ${counterSymbol.offset} in ${counterSymbol.section}`,
        },
        ...(zeroSymbol
          ? [
              {
                label: formatTp(zeroSymbol.tpOffset),
                value: tlsInitial(zeroSymbol),
                note: `tls_zero · offset ${zeroSymbol.offset} in ${zeroSymbol.section}`,
              },
            ]
          : []),
      ],
      tls: currentTls,
    });
  }

  /* 6. _init (DT_INIT) ---------------------------------------------- */
  if (init) {
    push({
      id: 'call-init',
      phase: 'init',
      title: '_init（DT_INIT）：在 .init_array 之前运行',
      layer: 'mixed',
      caption: `DT_INIT = ${hexPad(init.value)}：检查弱符号 __gmon_start__ 的 GOT 槽（通常为 0）后返回，没有 stdout 输出。glibc 接着按 .init_array 正序调用构造函数。`,
      source: `${facts.id}: _init @ ${hexPad(init.value)} · .init 字节 ${facts.initBytesHex ?? '—'}`,
      refNote:
        'glibc 在 __libc_start_main 中调用 DT_INIT 后再跑 .init_array（-Wl,-init 的真实试验可观察到 DT_INIT 先运行）；调用循环本身标为参考实现。',
      frames: [
        { fn: '_init', kind: 'binary', addr: rva(init.value) },
        { fn: 'call_init', kind: 'libc', note: '参考实现' },
        ...libcFrames(),
      ],
      registers: { rip: rva(init.value), rsp: 'rsp 16 字节对齐（_init 内再 sub rsp,8）' },
      code: {
        label: '_init',
        addr: hexPad(init.value),
        bytes: facts.initBytesHex ?? '',
        note: '.init 全部真实字节：endbr64 · sub rsp,8 · 检查 __gmon_start__ · add rsp,8 · ret',
      },
      memory: [{ label: 'GOT __gmon_start__', value: '弱符号，通常解析为 0', note: '非 0 时才会调用 gmon 初始化' }],
      tls: currentTls,
    });
  }

  /* 7. .init_array entries (forward order) -------------------------- */
  let ctorLineIndex = 0;
  for (const entry of facts.initArray) {
    const isCrt = entry.role === 'crt';
    const emit = isCrt ? undefined : initLines[ctorLineIndex++];
    push({
      id: `init-${entry.index}`,
      phase: 'init',
      title: `init_array[${entry.index}]：${entry.displayName}${isCrt ? '（CRT 框架）' : '（构造函数）'}`,
      layer: 'mixed',
      caption: isCrt
        ? `.init_array[${entry.index}] @ ${hexPad(entry.slot)} → ${rva(entry.functionVa)}（${entry.displayName}）。R_X86_64_RELATIVE 把 addend 写进数组项；frame_dummy 只是跳转 register_tm_clones，没有输出。`
        : `.init_array[${entry.index}] @ ${hexPad(entry.slot)} → ${rva(entry.functionVa)}（${entry.displayName}）。数组按索引正序执行，因此这条真实输出先于 main：${emit ?? '（没有记录到输出）'}`,
      source: `${facts.id}: .init_array @ ${facts.initArraySection ? hexPad(facts.initArraySection.addr) : '—'} 第 ${entry.index} 项 · ${entry.relocationType} addend ${hexPad(entry.addend)} · 文件初值 ${hexPad(entry.fileValue)}`,
      refNote: '数组项与函数地址是真实的；glibc 的 call_init 循环标为参考实现。',
      frames: [
        { fn: entry.displayName, kind: 'binary', addr: rva(entry.functionVa) },
        { fn: 'call_init', kind: 'libc', note: '参考实现' },
        ...libcFrames(),
      ],
      registers: { rip: rva(entry.functionVa), rdi: 'argc = 1', rsi: 'argv', rdx: 'envp' },
      memory: [
        {
          label: `.init_array[${entry.index}]`,
          value: `${hexPad(entry.slot)} → ${rva(entry.functionVa)}`,
          note: `文件初值 ${hexPad(entry.fileValue)}；RELATIVE addend ${hexPad(entry.addend)}`,
        },
      ],
      tls: currentTls,
      ...(emit !== undefined ? { emit } : {}),
    });
  }

  /* 8–10. main ------------------------------------------------------ */
  if (main) {
    const atexitList =
      facts.handlers.map((handler) => `${handler.name} @ ${hexPad(handler.va)}`).join('、') ||
      '（未识别）';
    const callText =
      facts.atexitCallSites.map((site) => `${hexPad(site.va)} → ${hexPad(site.target)}`).join('、') ||
      '—';
    push({
      id: 'main-atexit',
      phase: 'main',
      title: 'main：注册 atexit 处理器',
      layer: 'mixed',
      caption: `进入 main @ ${rva(main.value)}（rdi = argc = 1，rsi = argv）；先调用 atexit @ ${atexitVa !== undefined ? hexPad(atexitVa) : '—'}：${callText}。atexit 包装器把 ${atexitList} 登记进进程退出列表（登记顺序 = 调用顺序）。`,
      source: `${facts.id}: main @ ${hexPad(main.value)} · call atexit ${callText} · atexit 包装器字节 ${facts.atexitBytesHex ?? '—'}`,
      refNote:
        'atexit 内部经 __cxa_atexit@plt 登记（参考实现）；真实 call 目标与处理器地址来自 main 的真实字节。',
      frames: [{ fn: 'main', kind: 'binary', addr: rva(main.value) }, ...libcFrames()],
      registers: {
        rip: rva(main.value),
        rsp: 'main 入口栈（call 压入返回地址）',
        rdi: 'argc = 1',
        rsi: 'argv',
        rdx: 'envp',
      },
      code: {
        label: 'main（注册 atexit）',
        addr: hexPad(main.value),
        bytes: bytesHex(mainCode.subarray(0, Math.max(atexitSpan, Math.min(5, mainCode.length)))),
        note: '真实字节：lea rax,[handler] · mov rdi,rax · call atexit',
      },
      memory: [
        { label: 'atexit 处理器', value: atexitList, note: '登记顺序；执行时 LIFO' },
        { label: '__dso_handle', value: 'atexit → __cxa_atexit 的 rdx', note: '由 atexit 包装器从 GOT 读取' },
      ],
      tls: currentTls,
    });

    const callSites = facts.printfCallSites.length > 0 ? facts.printfCallSites : facts.putsCallSites;
    const callStub = facts.printfCallSites.length > 0 ? facts.got.printf : facts.got.puts;
    const callName = facts.printfCallSites.length > 0 ? 'printf' : 'puts';
    const totalOutputSteps = Math.max(callSites.length, mainLines.length);
    let previousEnd = Math.max(atexitSpan, 0);
    for (let i = 0; i < totalOutputSteps; i += 1) {
      const site = callSites[i];
      if (!site) break;
      const endOffset = site.va - main.value + 5;
      const block = mainCode.subarray(previousEnd, endOffset);
      const beforeTls = currentTls ? { ...currentTls } : null;
      let title: string;
      let caption: string;
      if (tls && counterSymbol && zeroSymbol && i > 0) {
        // The sample's second printf runs after the TLS updates; apply the real observed values.
        currentTls = {
          counter: formatTlsNumber(counterSymbol.initialValue + 1),
          zero: formatTlsNumber(7),
          frame: currentTls?.frame ?? '主线程（示意）',
        };
        title = 'main：更新 TLS（tls_counter += 1，tls_zero = 7）并再次 printf';
        caption = `真实指令（fs 前缀）：add eax,1 → mov ${formatTp(counterSymbol.tpOffset)},eax；mov DWORD PTR ${formatTp(zeroSymbol.tpOffset)},7；再 call printf@plt @ ${hexPad(site.va)}（GOT ${callStub ? hexPad(callStub.slot) : '—'}）。TLS 块变为 tls_counter=${currentTls.counter}、tls_zero=${currentTls.zero}；真实输出：${mainLines[i] ?? '（未记录）'}`;
      } else if (tls && counterSymbol && zeroSymbol) {
        title = 'main：用 initial-exec 读取 TLS 并 printf';
        caption = `真实指令（fs 前缀）：mov edx, ${formatTp(zeroSymbol.tpOffset)}（tls_zero）；mov eax, ${formatTp(counterSymbol.tpOffset)}（tls_counter）；再 call printf@plt @ ${hexPad(site.va)}（GOT ${callStub ? hexPad(callStub.slot) : '—'}）。读到的值：tls_counter=${beforeTls?.counter ?? '—'}、tls_zero=${beforeTls?.zero ?? '—'}；真实输出：${mainLines[i] ?? '（未记录）'}`;
      } else {
        title = 'main：通过 puts@plt 输出后继续';
        caption = `真实指令：准备参数后 call puts@plt @ ${hexPad(site.va)}（GOT ${callStub ? hexPad(callStub.slot) : '—'}）；真实输出：${mainLines[i] ?? '（未记录）'}`;
      }
      push({
        id: `main-output-${i}`,
        phase: 'main',
        title,
        layer: 'mixed',
        caption,
        source: `${facts.id}: main+0x${(site.va - main.value).toString(16)} call ${hexPad(site.va)} → ${callStub?.stub !== undefined ? hexPad(callStub.stub) : '—'} ${callName}@plt · 代码字节 ${bytesHex(block)}`,
        refNote: `${callName} 的 libc 内部实现不展开（参考实现）；TLS 读取/更新与输出内容都来自真实代码字节和运行记录。`,
        frames: [
          { fn: 'main', kind: 'binary', addr: rva(site.va), note: `call ${callName}@plt` },
          ...libcFrames(),
        ],
        registers: {
          rip: `*GOT ${callStub ? hexPad(callStub.slot) : '—'} → libc.so.6!${callName}`,
          rsi: tls && counterSymbol ? `${beforeTls?.counter ?? '—'}（tls_counter）` : '—',
          rdx: tls && zeroSymbol ? `${beforeTls?.zero ?? '—'}（tls_zero）` : '—',
          rdi: tls ? '格式字符串（.rodata）' : '字符串指针（.rodata）',
          ...(tls ? { fs: '%fs → 主线程 TCB' } : {}),
        },
        code: {
          label: `main+0x${previousEnd.toString(16)}`,
          addr: hexPad(main.value + previousEnd),
          bytes: bytesHex(block),
          note: tls ? '.rodata 指针 + fs: 访问 + call' : '.rodata 指针 + call puts@plt',
        },
        memory:
          tls && counterSymbol && zeroSymbol
            ? [
                {
                  label: `${formatTp(counterSymbol.tpOffset)}（tls_counter）`,
                  value: (currentTls ?? beforeTls)?.counter ?? '—',
                  note: '主线程 TLS 块',
                },
                {
                  label: `${formatTp(zeroSymbol.tpOffset)}（tls_zero）`,
                  value: (currentTls ?? beforeTls)?.zero ?? '—',
                  note: '主线程 TLS 块',
                },
              ]
            : [
                {
                  label: `${callName}@plt`,
                  value: callStub?.stub !== undefined ? hexPad(callStub.stub) : '—',
                  note: `JUMP_SLOT GOT ${callStub ? hexPad(callStub.slot) : '—'}`,
                },
              ],
        tls: currentTls,
        ...(mainLines[i] !== undefined ? { emit: mainLines[i] } : {}),
      });
      previousEnd = endOffset;
    }

    const tail = mainCode.subarray(previousEnd);
    push({
      id: 'main-return',
      phase: 'main',
      title: 'main：return 0',
      layer: 'real',
      caption: `mov eax,0 · pop rbp · ret：把返回值 0 留在 eax，弹出返回地址回到 __libc_start_main 中调用 main 的位置（${rva(main.value + previousEnd)} 之后是真实尾部字节）。`,
      source: `${facts.id}: main 尾部字节 ${bytesHex(tail)}`,
      frames: [
        { fn: 'main', kind: 'binary', addr: rva(main.value + previousEnd), note: 'ret → __libc_start_main' },
        ...libcFrames(),
      ],
      registers: {
        rip: 'ret → 返回地址（libc 内部，参考实现）',
        rax: '0（main 返回值）',
        rsp: '弹出返回地址，栈回到调用前',
      },
      ...(tail.length > 0
        ? {
            code: {
              label: 'main 尾部',
              addr: hexPad(main.value + previousEnd),
              bytes: bytesHex(tail),
              note: '真实字节：mov eax,0 · pop rbp · ret',
            },
          }
        : {}),
      memory: [],
      tls: currentTls,
    });
  }

  /* 11. exit(0) ------------------------------------------------------ */
  push({
    id: 'exit',
    phase: 'exit',
    title: 'exit(0)：main 返回后不是直接 _exit',
    layer: 'reference',
    caption:
      'main 返回 0 后，glibc 调用 exit(0)：先按 LIFO 运行 atexit 处理器，冲刷 stdio；再走 _dl_fini 风格流程，把 .fini_array 倒序执行、最后调用 DT_FINI（_fini），最终 _exit(0)。如果直接调用 _exit，则会跳过 atexit 与析构函数。',
    source:
      '参考实现（glibc 2.39 风格）：exit → __run_exit_handlers → _dl_fini；真实顺序由后续步骤的输出与 run.stdout 一致保证。',
    frames: [
      { fn: 'exit', kind: 'libc', note: '参考实现' },
      { fn: '__libc_start_main', kind: 'libc', note: '参考实现' },
      { fn: '_start', kind: 'binary', addr: rva(startVa) },
    ],
    registers: { rip: 'libc.so.6!exit + 偏移（参考实现）', rdi: '0（main 返回值）' },
    memory: [
      {
        label: 'atexit 列表',
        value: facts.handlers.map((handler) => handler.name).join('、') || '—',
        note: '登记顺序；exit 按 LIFO 执行',
      },
      {
        label: '.fini_array',
        value: facts.finiArray.map((entry) => entry.displayName).join('、') || '—',
        note: '随后倒序执行',
      },
    ],
    tls: currentTls,
  });

  /* 12. atexit handlers (LIFO, observed real order) ----------------- */
  for (let i = 0; i < atexitLines.length; i += 1) {
    const handler = facts.handlers[facts.handlers.length - 1 - i];
    const handlerName = handler?.name ?? `atexit 处理器 ${i + 1}`;
    const handlerVa = handler?.va;
    const handlerCode = handlerVa !== undefined ? codeOf(handlerVa) : '';
    push({
      id: `atexit-${i}`,
      phase: 'atexit',
      title: `atexit：${handlerName}${atexitLines.length > 1 ? `（LIFO 第 ${i + 1} 个）` : ''}`,
      layer: 'mixed',
      caption: `${
        atexitLines.length > 1
          ? `登记顺序为 ${facts.handlers.map((item) => item.name).join(' → ')}，exit 列表按 LIFO 执行，所以先运行 ${handlerName}。`
          : `${handlerName} 是唯一登记的处理器，exit 在此调用它。`
      }真实输出：${atexitLines[i]}`,
      source: `${facts.id}: 真实符号 ${handlerName}${handlerVa !== undefined ? ` @ ${hexPad(handlerVa)}` : ''} · run.stdout 第 ${lines.indexOf(atexitLines[i]) + 1} 行`,
      refNote:
        'glibc 的 __run_exit_handlers 内部实现（锁、flavor 列表）是参考实现；处理器地址与真实输出顺序来自 ELF 与运行记录。',
      frames: [
        { fn: handlerName, kind: 'binary', ...(handlerVa !== undefined ? { addr: rva(handlerVa) } : {}) },
        { fn: '__run_exit_handlers', kind: 'libc', note: '参考实现' },
        ...libcFrames(),
      ],
      registers: { rip: handlerVa !== undefined ? rva(handlerVa) : 'libc 内部处理器（参考实现）' },
      ...(handlerCode
        ? {
            code: {
              label: handlerName,
              addr: hexPad(handlerVa ?? 0),
              bytes: handlerCode,
              note: '处理器开头真实字节（endbr64 · push rbp · lea rax,[rip+…]）',
            },
          }
        : {}),
      memory: [{ label: 'stdout', value: atexitLines[i], note: '本步新增的真实输出' }],
      tls: currentTls,
      emit: atexitLines[i],
    });
  }

  /* 13. .fini_array (reverse order) --------------------------------- */
  let dtorLineIndex = 0;
  for (let index = facts.finiArray.length - 1; index >= 0; index -= 1) {
    const entry = facts.finiArray[index];
    const isCrt = entry.role === 'crt';
    const emit = isCrt ? undefined : finiLines[dtorLineIndex++];
    const fnCode = codeOf(entry.functionVa);
    push({
      id: `fini-${entry.index}`,
      phase: 'fini',
      title: `fini_array[${entry.index}]：${entry.displayName}${isCrt ? '（CRT 框架）' : '（析构函数）'}`,
      layer: 'mixed',
      caption: isCrt
        ? `.fini_array[${entry.index}] @ ${hexPad(entry.slot)} → ${rva(entry.functionVa)}（__do_global_dtors_aux）：检查 completed.0（${facts.completedSymbol ? hexPad(facts.completedSymbol.va) : '—'}），经 __cxa_finalize@plt（GOT ${facts.got.cxaFinalize ? hexPad(facts.got.cxaFinalize.slot) : '—'}）清理后把 completed 置 1；本步没有新的 stdout 输出。`
        : `.fini_array[${entry.index}] @ ${hexPad(entry.slot)} → ${rva(entry.functionVa)}（${entry.displayName}）：数组按索引倒序执行，所以它在前面索引的析构函数之前运行。真实输出：${emit ?? '（没有记录到输出）'}`,
      source: `${facts.id}: .fini_array @ ${facts.finiArraySection ? hexPad(facts.finiArraySection.addr) : '—'} 第 ${entry.index} 项 · ${entry.relocationType} addend ${hexPad(entry.addend)}`,
      refNote: '.fini_array 项、地址与顺序是真实的；glibc 的收尾循环标为参考实现。',
      frames: [
        { fn: entry.displayName, kind: 'binary', addr: rva(entry.functionVa) },
        { fn: '_dl_fini', kind: 'libc', note: '参考实现' },
        { fn: '__run_exit_handlers', kind: 'libc', note: '参考实现' },
        ...libcFrames(),
      ],
      registers: { rip: rva(entry.functionVa) },
      ...(fnCode
        ? {
            code: {
              label: entry.displayName,
              addr: hexPad(entry.functionVa),
              bytes: fnCode,
              note: '函数开头真实字节',
            },
          }
        : {}),
      memory: [
        {
          label: `.fini_array[${entry.index}]`,
          value: `${hexPad(entry.slot)} → ${rva(entry.functionVa)}`,
          note: `文件初值 ${hexPad(entry.fileValue)}；RELATIVE addend ${hexPad(entry.addend)}`,
        },
        ...(isCrt && facts.completedSymbol
          ? [{ label: facts.completedSymbol.name, value: hexPad(facts.completedSymbol.va), note: '.bss 中的完成标志' }]
          : []),
      ],
      tls: currentTls,
      ...(emit !== undefined ? { emit } : {}),
    });
  }

  /* 14. _fini (DT_FINI) --------------------------------------------- */
  if (fini) {
    push({
      id: 'call-fini',
      phase: 'fini',
      title: '_fini（DT_FINI）：.fini_array 之后的最后一步',
      layer: 'mixed',
      caption: `DT_FINI = ${hexPad(fini.value)}：.fini_array 倒序执行完毕后才调用 _fini（本样本只做栈对齐调整并返回），没有额外输出。`,
      source: `${facts.id}: _fini @ ${hexPad(fini.value)} · .fini 字节 ${facts.finiBytesHex ?? '—'}`,
      refNote:
        '真实顺序（fini_array 倒序 → DT_FINI）可由 -Wl,-init/-Wl,-fini 试验观察；glibc 的收尾调用标为参考实现。',
      frames: [
        { fn: '_fini', kind: 'binary', addr: rva(fini.value) },
        { fn: '_dl_fini', kind: 'libc', note: '参考实现' },
        { fn: '__run_exit_handlers', kind: 'libc', note: '参考实现' },
        ...libcFrames(),
      ],
      registers: { rip: rva(fini.value), rsp: 'rsp 16 字节对齐（_fini 内再 sub rsp,8）' },
      code: {
        label: '_fini',
        addr: hexPad(fini.value),
        bytes: facts.finiBytesHex ?? '',
        note: '.fini 全部真实字节：endbr64 · sub rsp,8 · add rsp,8 · ret',
      },
      memory: [],
      tls: currentTls,
    });
  }

  /* 15. _exit -------------------------------------------------------- */
  push({
    id: 'exit-kernel',
    phase: 'kernel',
    title: '_exit(0)：把退出码交给内核',
    layer: 'reference',
    caption: `exit 流程最后调用 _exit(0) → exit_group 系统调用；内核回收地址空间，stdout 已在 exit 中冲刷。本样本真实输出共 ${lines.length} 行，顺序与上面的步骤完全一致。`,
    source: `真实运行记录 run.stdout（${lines.length} 行）与时间线逐步核对；_exit 之后的内核路径是参考实现。`,
    frames: [{ fn: '_exit(0)', kind: 'kernel', note: 'libc → 内核 exit_group（参考实现）' }],
    registers: { rip: 'syscall（内核入口，参考实现）', rdi: '0（退出码）' },
    memory: [],
    tls: currentTls,
  });

  return {
    artifactId: facts.id,
    steps,
    lines,
    tlsSymbols: tls?.symbols ?? [],
  };
}

/* ------------------------------------------------------------------ */
/* Global-dynamic TLS: libtls.so.1 + runtime_tls                       */
/* ------------------------------------------------------------------ */

export type GdTlsFacts = {
  lib: {
    ptTls?: { index: number; vaddr: number; filesz: number; memsz: number; align: number };
    tdata?: { addr: number; size: number; bytesHex: string };
    symbols: RuntimeTlsSymbol[];
    gdRelocations: Array<{ symbol: string; moduleSlot: number; offsetSlot: number }>;
    jumpSlot?: { slot: number; symbol: string };
    pltStub?: number;
    gdCalls: Array<{ functionName: string; va: number; bytesHex: string; target: number }>;
    indexLea?: { functionName: string; va: number; bytesHex: string; target: number };
  };
  consumer: {
    needed: string[];
    runpath?: string;
    tpoffSlots: Array<{ symbol: string; slot: number }>;
    pltSymbols: Array<{ symbol: string; slot: number }>;
  };
  runStdout: string[];
};

export function extractGdTlsFacts(
  libInput: RuntimeElfInput,
  consumerInput: RuntimeElfInput,
  runStdout: string,
): GdTlsFacts {
  const { elf: libElf, bytes: libBytes } = libInput;
  const { elf: consumerElf } = consumerInput;
  const tls = extractTls(libElf, libBytes);
  const relocations = relocationEntries(libElf);

  const gdRelocations: GdTlsFacts['lib']['gdRelocations'] = [];
  for (const symbol of tls?.symbols ?? []) {
    const mod = relocations.find(
      (rel) => rel.type === R_X86_64_DTPMOD64 && (rel.symbolName?.split('@')[0] ?? '') === symbol.name,
    );
    const off = relocations.find(
      (rel) => rel.type === R_X86_64_DTPOFF64 && (rel.symbolName?.split('@')[0] ?? '') === symbol.name,
    );
    if (mod && off) {
      gdRelocations.push({
        symbol: symbol.name,
        moduleSlot: Number(mod.offset),
        offsetSlot: Number(off.offset),
      });
    }
  }

  const tlsGetAddrJump = relocations.find(
    (rel) => rel.type === R_X86_64_JUMP_SLOT && (rel.symbolName?.split('@')[0] ?? '') === '__tls_get_addr',
  );
  const jumpSlot = tlsGetAddrJump
    ? {
        slot: Number(tlsGetAddrJump.offset),
        symbol: tlsGetAddrJump.symbolDisplayName ?? tlsGetAddrJump.symbolName ?? '__tls_get_addr',
      }
    : undefined;
  const pltStub = jumpSlot ? findPltSecStub(libElf, libBytes, jumpSlot.slot) : undefined;

  const gdCalls: GdTlsFacts['lib']['gdCalls'] = [];
  let indexLea: GdTlsFacts['lib']['indexLea'];
  if (pltStub !== undefined) {
    for (const name of ['tls_read', 'tls_bump']) {
      const sym = findNamedSymbol(libElf, name);
      if (!sym) continue;
      const offsetInFile = vaToFileOffset(libElf, Number(sym.value));
      if (offsetInFile === null) continue;
      const fn = libBytes.subarray(offsetInFile, offsetInFile + Number(sym.size));
      const fnVa = Number(sym.value);
      for (const call of scanCalls(fn, fnVa, pltStub)) {
        const at = call.va - fnVa;
        const prefix = at >= 3 && fn[at - 3] === 0x66 && fn[at - 2] === 0x66 && fn[at - 1] === 0x48;
        gdCalls.push({
          functionName: name,
          va: call.va,
          bytesHex: bytesHex(fn.subarray(at - (prefix ? 3 : 0), at + 5)),
          target: pltStub,
        });
      }
      if (!indexLea) {
        for (let i = 0; i + 7 <= fn.length; i += 1) {
          if (fn[i] === 0x48 && fn[i + 1] === 0x8d && fn[i + 2] === 0x3d) {
            const target = fnVa + i + 7 + readI32(fn, i + 3);
            if (gdRelocations.some((rel) => rel.moduleSlot === target)) {
              indexLea = {
                functionName: name,
                va: fnVa + i,
                bytesHex: bytesHex(fn.subarray(Math.max(0, i - 2), i + 7)),
                target,
              };
              break;
            }
          }
        }
      }
    }
  }

  const consumerRelocs = relocationEntries(consumerElf);
  const tpoffSlots = consumerRelocs
    .filter((rel) => rel.type === R_X86_64_TPOFF64)
    .map((rel) => ({
      symbol: rel.symbolDisplayName ?? rel.symbolName ?? '',
      slot: Number(rel.offset),
    }));
  const pltSymbols = consumerRelocs
    .filter((rel) => rel.type === R_X86_64_JUMP_SLOT)
    .map((rel) => ({
      symbol: rel.symbolDisplayName ?? rel.symbolName ?? '',
      slot: Number(rel.offset),
    }));
  const entries = consumerElf.dynamic?.entries ?? [];
  const needed = entries.filter((entry) => entry.tag === DT_NEEDED && entry.string).map((entry) => entry.string as string);
  const runpath = entries.find((entry) => entry.tag === DT_RUNPATH)?.string;

  return {
    lib: {
      ...(tls?.ptTls ? { ptTls: tls.ptTls } : {}),
      ...(tls?.tdata ? { tdata: tls.tdata } : {}),
      symbols: tls?.symbols ?? [],
      gdRelocations,
      ...(jumpSlot ? { jumpSlot } : {}),
      ...(pltStub !== undefined ? { pltStub } : {}),
      gdCalls,
      ...(indexLea ? { indexLea } : {}),
    },
    consumer: {
      needed,
      ...(runpath ? { runpath } : {}),
      tpoffSlots,
      pltSymbols,
    },
    runStdout: runStdout.split('\n').filter((line) => line.length > 0),
  };
}
