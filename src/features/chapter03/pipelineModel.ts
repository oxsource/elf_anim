import type { ParsedElf } from '../../core/elf';

/* ------------------------------------------------------------------ */
/* Preprocessed output (.i): linemarkers + logical source lines        */
/* ------------------------------------------------------------------ */

export type PreprocessedMarker = {
  kind: 'marker';
  physicalLine: number;
  targetLine: number;
  file: string;
  flags: string;
  raw: string;
};

export type PreprocessedContentLine = {
  kind: 'line';
  physicalLine: number;
  file: string;
  sourceLine: number;
  text: string;
  raw: string;
};

export type PreprocessedEntry = PreprocessedMarker | PreprocessedContentLine;

const LINEMARKER_RE = /^#\s+(\d+)\s+"([^"]*)"(.*)$/;

/**
 * Parse `gcc -E` output. Linemarkers (`# 1 "file"`) set the logical file and
 * line number for the following physical lines, so every retained line can be
 * mapped back to its original source line.
 */
export function parsePreprocessed(text: string): PreprocessedEntry[] {
  const entries: PreprocessedEntry[] = [];
  const lines = text.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

  let currentFile = '<unknown>';
  let nextLine = 1;

  lines.forEach((raw, index) => {
    const physicalLine = index + 1;
    const marker = raw.match(LINEMARKER_RE);
    if (marker) {
      const targetLine = Number.parseInt(marker[1], 10);
      currentFile = marker[2];
      nextLine = targetLine;
      entries.push({
        kind: 'marker',
        physicalLine,
        targetLine,
        file: marker[2],
        flags: marker[3].trim(),
        raw,
      });
      return;
    }
    entries.push({
      kind: 'line',
      physicalLine,
      file: currentFile,
      sourceLine: nextLine,
      text: raw,
      raw,
    });
    nextLine += 1;
  });

  return entries;
}

export type SourceLineClass = 'same' | 'expanded' | 'directive' | 'blank';

export type SourceLineMapping = {
  lineNumber: number;
  sourceText: string;
  preprocessedText: string;
  classification: SourceLineClass;
};

function normalizeSpaces(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

/** Compare each source line of `pipeline.c` with the logical .i line it became. */
export function mapSourceToPreprocessed(
  sourceText: string,
  preprocessed: PreprocessedEntry[],
  fileSuffix: string,
): SourceLineMapping[] {
  const sourceLines = sourceText.replace(/\n$/, '').split('\n');
  const bySourceLine = new Map<number, PreprocessedContentLine[]>();
  for (const entry of preprocessed) {
    if (entry.kind !== 'line') continue;
    if (!entry.file.endsWith(fileSuffix)) continue;
    const list = bySourceLine.get(entry.sourceLine) ?? [];
    list.push(entry);
    bySourceLine.set(entry.sourceLine, list);
  }

  return sourceLines.map((sourceLineText, index) => {
    const lineNumber = index + 1;
    const entries = bySourceLine.get(lineNumber) ?? [];
    const preprocessedText = entries.map((entry) => entry.text).join('\n');
    const trimmedSource = sourceLineText.trim();
    let classification: SourceLineClass;
    if (trimmedSource.length === 0) {
      classification = 'blank';
    } else if (trimmedSource.startsWith('#')) {
      classification = 'directive';
    } else if (normalizeSpaces(sourceLineText) === normalizeSpaces(preprocessedText)) {
      classification = 'same';
    } else {
      classification = 'expanded';
    }
    return {
      lineNumber,
      sourceText: sourceLineText,
      preprocessedText,
      classification,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Assembly (.s)                                                       */
/* ------------------------------------------------------------------ */

export type AsmLineKind = 'blank' | 'comment' | 'directive' | 'label' | 'instruction';

export type AsmLoc = {
  fileIndex: number;
  line: number;
  column: number;
};

export type AsmLine = {
  lineNumber: number;
  raw: string;
  trimmed: string;
  kind: AsmLineKind;
  directive?: string;
  directiveArgs?: string;
  label?: string;
  mnemonic?: string;
  operands?: string;
  section: string;
  inDebugSection: boolean;
  isMeta: boolean;
  loc?: AsmLoc;
  fileIndex?: number;
};

export type ParsedAssembly = {
  lines: AsmLine[];
  files: Record<number, string>;
};

const LABEL_RE = /^([A-Za-z_.$][\w.$]*):(?:\s*(.*))?$/;
const FILE_NUM_RE = /^(\d+)\s+"([^"]+)"/;
const LOC_RE = /^(\d+)\s+(\d+)(?:\s+(\d+))?/;

function normalizeSectionName(directive: string, args: string): string {
  if (directive === 'text') return '.text';
  if (directive === 'data') return '.data';
  if (directive === 'bss') return '.bss';
  if (directive === 'rodata') return '.rodata';
  if (directive === 'section') {
    const first = args.split(/[,\s]/)[0] ?? '';
    return first.replace(/^"|"$/g, '');
  }
  return '';
}

function isDebugOrNoteSection(section: string): boolean {
  return section.startsWith('.debug') || section.startsWith('.note');
}

export function parseAssembly(text: string): ParsedAssembly {
  const lines: AsmLine[] = [];
  const files: Record<number, string> = {};
  let section = '';
  let currentLoc: AsmLoc | undefined;

  text.split('\n').forEach((raw, index) => {
    const lineNumber = index + 1;
    const trimmed = raw.trim();
    const base = {
      lineNumber,
      raw,
      trimmed,
      section,
      inDebugSection: isDebugOrNoteSection(section),
    };

    if (trimmed.length === 0) {
      lines.push({ ...base, kind: 'blank', isMeta: base.inDebugSection });
      return;
    }
    if (trimmed.startsWith('#')) {
      lines.push({ ...base, kind: 'comment', isMeta: base.inDebugSection });
      return;
    }

    const directiveMatch = trimmed.match(/^\.([A-Za-z0-9_]+)(?:\s+(.*))?$/);
    if (directiveMatch) {
      const directive = directiveMatch[1];
      const directiveArgs = (directiveMatch[2] ?? '').trim();
      let nextSection = section;
      let isMeta = false;

      if (directive === 'text' || directive === 'data' || directive === 'bss' || directive === 'rodata' || directive === 'section') {
        nextSection = normalizeSectionName(directive, directiveArgs) || section;
      }
      if (directive === 'file') {
        const fileMatch = directiveArgs.match(FILE_NUM_RE);
        if (fileMatch) {
          files[Number.parseInt(fileMatch[1], 10)] = fileMatch[2];
        }
      }
      if (directive === 'loc') {
        const locMatch = directiveArgs.match(LOC_RE);
        if (locMatch) {
          currentLoc = {
            fileIndex: Number.parseInt(locMatch[1], 10),
            line: Number.parseInt(locMatch[2], 10),
            column: locMatch[3] ? Number.parseInt(locMatch[3], 10) : 0,
          };
        }
        isMeta = true;
      }
      if (directive.startsWith('cfi_')) isMeta = true;
      if (directive === 'file') isMeta = true;

      const nextBase = {
        ...base,
        section: nextSection,
        inDebugSection: isDebugOrNoteSection(nextSection),
      };
      lines.push({
        ...nextBase,
        kind: 'directive',
        directive,
        directiveArgs,
        isMeta: isMeta || nextBase.inDebugSection,
        ...(currentLoc ? { loc: currentLoc } : {}),
      });
      section = nextSection;
      return;
    }

    const labelMatch = trimmed.match(LABEL_RE);
    if (labelMatch && !trimmed.startsWith('.')) {
      lines.push({
        ...base,
        kind: 'label',
        label: labelMatch[1],
        isMeta: base.inDebugSection,
        ...(currentLoc ? { loc: currentLoc } : {}),
      });
      return;
    }
    if (labelMatch && trimmed.startsWith('.')) {
      // Local labels such as .LFB0 / .LBB12 are assembler/debug scaffolding.
      lines.push({
        ...base,
        kind: 'label',
        label: labelMatch[1],
        isMeta: true,
        ...(currentLoc ? { loc: currentLoc } : {}),
      });
      return;
    }

    const [mnemonic, ...rest] = trimmed.split(/\s+/);
    lines.push({
      ...base,
      kind: 'instruction',
      mnemonic,
      operands: rest.join(' '),
      isMeta: base.inDebugSection,
      ...(currentLoc ? { loc: currentLoc } : {}),
    });
  });

  return { lines, files };
}

/** Lines shown by default: code/data directives, real labels and instructions. */
export function visibleAssemblyLines(assembly: ParsedAssembly, showAll: boolean): AsmLine[] {
  if (showAll) return assembly.lines;
  return assembly.lines.filter((line) => {
    if (line.inDebugSection) return false;
    if (line.isMeta) return false;
    if (line.kind === 'blank') return false;
    return true;
  });
}

/* ------------------------------------------------------------------ */
/* Objdump disassembly (-dr -M intel -l)                               */
/* ------------------------------------------------------------------ */

export type ObjdumpRelocation = {
  /** Relocation offset inside the disassembled section. */
  offset: number;
  type: string;
  symbol: string;
  addend: number;
};

export type DisasmInstruction = {
  index: number;
  section: string;
  address: number;
  bytes: string[];
  byteText: string;
  asm: string;
  mnemonic: string;
  sourceLine?: number;
  sourceDiscriminator?: number;
  /** Nearest `<symbol>:` header. */
  symbolLabel?: string;
  /** Nearest `name():` context line (differs inside inlined code). */
  contextLabel?: string;
  relocations: ObjdumpRelocation[];
};

export type DisasmFunction = {
  name: string;
  section: string;
  address: number;
  instructions: DisasmInstruction[];
};

export type ParsedObjdump = {
  sections: string[];
  instructions: DisasmInstruction[];
  functions: DisasmFunction[];
};

const SYMBOL_HEADER_RE = /^([0-9a-f]+)\s+<([^>]+)>:\s*$/;
const CONTEXT_LINE_RE = /^([A-Za-z_.$][\w.$]*)\(\):\s*$/;
const SOURCE_LINE_RE = /^([^\s].*?\.[A-Za-z0-9_]+):(\d+)(?:\s+\(discriminator (\d+)\))?\s*$/;
const INSTRUCTION_RE = /^\s*([0-9a-f]+):\s*((?:[0-9a-f]{2}\s+)+)(.*)$/;
const RELOCATION_RE = /^\s*([0-9a-f]+):\s+(R_\S+)\s+(.+?)\s*$/;

function parseSymbolAddend(text: string): { symbol: string; addend: number } {
  const match = text.match(/^(.*?)([+-])0x([0-9a-f]+)$/);
  if (!match) return { symbol: text.trim(), addend: 0 };
  const magnitude = Number.parseInt(match[3], 16);
  return { symbol: match[1].trim(), addend: match[2] === '-' ? -magnitude : magnitude };
}

export function parseObjdump(text: string): ParsedObjdump {
  const sections: string[] = [];
  const instructions: DisasmInstruction[] = [];
  const functions: DisasmFunction[] = [];

  let currentSection = '';
  let currentSymbol: string | undefined;
  let currentContext: string | undefined;
  let currentSource: { line: number; discriminator?: number } | undefined;
  let currentFunction: DisasmFunction | undefined;
  let lastInstruction: DisasmInstruction | undefined;

  for (const raw of text.split('\n')) {
    const sectionMatch = raw.match(/^Disassembly of section ([^:]+):\s*$/);
    if (sectionMatch) {
      currentSection = sectionMatch[1].trim();
      sections.push(currentSection);
      currentSymbol = undefined;
      currentContext = undefined;
      currentFunction = undefined;
      lastInstruction = undefined;
      continue;
    }

    const symbolMatch = raw.match(SYMBOL_HEADER_RE);
    if (symbolMatch) {
      const name = symbolMatch[2];
      currentSymbol = name;
      currentContext = name;
      currentFunction = {
        name,
        section: currentSection,
        address: Number.parseInt(symbolMatch[1], 16),
        instructions: [],
      };
      functions.push(currentFunction);
      lastInstruction = undefined;
      continue;
    }

    const contextMatch = raw.match(CONTEXT_LINE_RE);
    if (contextMatch) {
      currentContext = contextMatch[1];
      lastInstruction = undefined;
      continue;
    }

    const sourceMatch = raw.match(SOURCE_LINE_RE);
    if (sourceMatch && !raw.trim().startsWith('0')) {
      currentSource = {
        line: Number.parseInt(sourceMatch[2], 10),
        ...(sourceMatch[3] ? { discriminator: Number.parseInt(sourceMatch[3], 10) } : {}),
      };
      lastInstruction = undefined;
      continue;
    }

    const instructionMatch = raw.match(INSTRUCTION_RE);
    if (instructionMatch && currentSection) {
      const bytes = instructionMatch[2].trim().split(/\s+/);
      const asm = instructionMatch[3].trim();
      const instruction: DisasmInstruction = {
        index: instructions.length,
        section: currentSection,
        address: Number.parseInt(instructionMatch[1], 16),
        bytes,
        byteText: bytes.join(' '),
        asm,
        mnemonic: asm.split(/\s+/)[0] ?? '',
        ...(currentSource ? { sourceLine: currentSource.line } : {}),
        ...(currentSource?.discriminator !== undefined
          ? { sourceDiscriminator: currentSource.discriminator }
          : {}),
        ...(currentSymbol ? { symbolLabel: currentSymbol } : {}),
        ...(currentContext ? { contextLabel: currentContext } : {}),
        relocations: [],
      };
      instructions.push(instruction);
      currentFunction?.instructions.push(instruction);
      lastInstruction = instruction;
      continue;
    }

    const relocationMatch = raw.match(RELOCATION_RE);
    if (relocationMatch && lastInstruction) {
      const { symbol, addend } = parseSymbolAddend(relocationMatch[3]);
      lastInstruction.relocations.push({
        offset: Number.parseInt(relocationMatch[1], 16),
        type: relocationMatch[2],
        symbol,
        addend,
      });
      continue;
    }

    if (raw.trim().length === 0) {
      currentSource = undefined;
    }
  }

  return { sections, instructions, functions };
}

/* ------------------------------------------------------------------ */
/* Pairing .s instruction lines with .o machine instructions           */
/* ------------------------------------------------------------------ */

export type InstructionPair = {
  asmLineNumber: number;
  disasmIndex: number;
};

/**
 * GCC emits assembly in the same order the assembler emits machine code.
 * Pair visible (non-debug) instruction lines with objdump instructions so
 * selecting a line in one column highlights its twin in the other column.
 */
export function pairAssemblyAndDisassembly(
  assembly: ParsedAssembly,
  disasm: ParsedObjdump,
): InstructionPair[] {
  const asmInstructions = assembly.lines.filter(
    (line) => line.kind === 'instruction' && !line.inDebugSection,
  );
  const count = Math.min(asmInstructions.length, disasm.instructions.length);
  const pairs: InstructionPair[] = [];
  for (let i = 0; i < count; i += 1) {
    pairs.push({ asmLineNumber: asmInstructions[i].lineNumber, disasmIndex: i });
  }
  return pairs;
}

/* ------------------------------------------------------------------ */
/* Stats per optimization level                                        */
/* ------------------------------------------------------------------ */

export type FunctionSymbol = {
  name: string;
  section: string;
  value: bigint;
  size: bigint;
  bind: number;
};

export type TextRelocationDetail = {
  sectionName: string;
  targetSectionName: string;
  offset: number;
  typeName: string;
  symbolName: string;
  addend: number;
};

export type PipelineStats = {
  textSize: bigint;
  textSectionNames: string[];
  textSectionSizes: Array<{ name: string; size: number }>;
  instructionCount: number;
  relocationCount: number;
  relocationTypes: string[];
  relocationDetails: TextRelocationDetail[];
  functionSymbols: FunctionSymbol[];
  inlinedContexts: string[];
  symbolTableNames: string[];
};

const STT_FUNC = 2;

export function buildPipelineStats(elf: ParsedElf, disasm: ParsedObjdump): PipelineStats {
  const textSections = elf.sections.filter(
    (section) => section.index !== 0 && (section.name ?? '').startsWith('.text'),
  );
  const textSize = textSections.reduce((sum, section) => sum + section.size, 0n);
  const textRelocations = elf.relocations.filter((section) =>
    section.targetSectionName.startsWith('.text'),
  );
  const relocationTypes = Array.from(
    new Set(textRelocations.flatMap((section) => section.entries.map((entry) => entry.typeName))),
  ).sort();
  const relocationDetails: TextRelocationDetail[] = textRelocations.flatMap((section) =>
    section.entries.map((entry) => ({
      sectionName: section.sectionName,
      targetSectionName: section.targetSectionName,
      offset: Number(entry.offset),
      typeName: entry.typeName,
      symbolName: entry.symbolDisplayName ?? entry.symbolName ?? `symbol[${entry.symbolIndex}]`,
      addend: Number(entry.addend),
    })),
  );

  const functionSymbols: FunctionSymbol[] = [];
  for (const table of elf.symbolTables) {
    for (const symbol of table.entries) {
      if (symbol.type !== STT_FUNC || symbol.sectionIndex <= 0) continue;
      const section = elf.sections[symbol.sectionIndex];
      if (!section || !(section.name ?? '').startsWith('.text')) continue;
      const name = symbol.displayName || symbol.name;
      if (!name) continue;
      if (!functionSymbols.some((existing) => existing.name === name)) {
        functionSymbols.push({
          name,
          section: section.name ?? '',
          value: symbol.value,
          size: symbol.size,
          bind: symbol.bind,
        });
      }
    }
  }

  const inlined = new Set<string>();
  for (const instruction of disasm.instructions) {
    if (instruction.contextLabel && instruction.symbolLabel && instruction.contextLabel !== instruction.symbolLabel) {
      inlined.add(instruction.contextLabel);
    }
  }

  return {
    textSize,
    textSectionNames: textSections.map((section) => section.name ?? ''),
    textSectionSizes: textSections.map((section) => ({
      name: section.name ?? '',
      size: Number(section.size),
    })),
    instructionCount: disasm.instructions.length,
    relocationCount: textRelocations.reduce((sum, section) => sum + section.entries.length, 0),
    relocationTypes,
    relocationDetails,
    functionSymbols,
    inlinedContexts: Array.from(inlined),
    symbolTableNames: elf.symbolTables.map((table) => table.sectionName),
  };
}
