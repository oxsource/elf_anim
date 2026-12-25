/**
 * Parse the stable, human-readable output of GNU readelf into numeric facts.
 * Used by build.mjs / verify.mjs to create golden facts for the browser parser
 * and to prove that those facts really come from readelf rather than from a
 * second JavaScript implementation.
 */

export const PROGRAM_TYPES = {
  NULL: 0,
  LOAD: 1,
  DYNAMIC: 2,
  INTERP: 3,
  NOTE: 4,
  SHLIB: 5,
  PHDR: 6,
  TLS: 7,
  GNU_EH_FRAME: 0x6474e550,
  GNU_STACK: 0x6474e551,
  GNU_RELRO: 0x6474e552,
  GNU_PROPERTY: 0x6474e553,
};

export const SECTION_TYPES = {
  NULL: 0,
  PROGBITS: 1,
  SYMTAB: 2,
  STRTAB: 3,
  RELA: 4,
  HASH: 5,
  DYNAMIC: 6,
  NOTE: 7,
  NOBITS: 8,
  REL: 9,
  SHLIB: 10,
  DYNSYM: 11,
  INIT_ARRAY: 14,
  FINI_ARRAY: 15,
  PREINIT_ARRAY: 16,
  GROUP: 17,
  SYMTAB_SHNDX: 18,
  GNU_HASH: 0x6ffffff6,
  GNU_VERDEF: 0x6ffffffd,
  VERDEF: 0x6ffffffd,
  GNU_VERNEED: 0x6ffffffe,
  VERNEED: 0x6ffffffe,
  GNU_VERSYM: 0x6fffffff,
  VERSYM: 0x6fffffff,
};

const SYMBOL_BIND = {
  LOCAL: 0,
  GLOBAL: 1,
  WEAK: 2,
  UNIQUE: 10,
};

const SYMBOL_TYPE = {
  NOTYPE: 0,
  OBJECT: 1,
  FUNC: 2,
  SECTION: 3,
  FILE: 4,
  COMMON: 5,
  TLS: 6,
  IFUNC: 10,
};

const SYMBOL_VISIBILITY = {
  DEFAULT: 0,
  INTERNAL: 1,
  HIDDEN: 2,
  PROTECTED: 3,
};

const RELOCATION_TYPES = {
  R_X86_64_NONE: 0,
  R_X86_64_64: 1,
  R_X86_64_PC32: 2,
  R_X86_64_GOT32: 3,
  R_X86_64_PLT32: 4,
  R_X86_64_COPY: 5,
  R_X86_64_GLOB_DAT: 6,
  R_X86_64_JUMP_SLOT: 7,
  R_X86_64_RELATIVE: 8,
  R_X86_64_GOTPCREL: 9,
  R_X86_64_32: 10,
  R_X86_64_32S: 11,
  R_X86_64_16: 12,
  R_X86_64_PC16: 13,
  R_X86_64_8: 14,
  R_X86_64_PC8: 15,
  R_X86_64_DTPMOD64: 16,
  R_X86_64_DTPOFF64: 17,
  R_X86_64_TPOFF64: 18,
  R_X86_64_TLSGD: 19,
  R_X86_64_TLSLD: 20,
  R_X86_64_DTPOFF32: 21,
  R_X86_64_GOTTPOFF: 22,
  R_X86_64_TPOFF32: 23,
  R_X86_64_PC64: 24,
  R_X86_64_GOTOFF64: 25,
  R_X86_64_GOTPC32: 26,
  R_X86_64_GOT64: 27,
  R_X86_64_GOTPCREL64: 28,
  R_X86_64_GOTPC64: 29,
  R_X86_64_GOTPLT64: 30,
  R_X86_64_PLTOFF64: 31,
  R_X86_64_SIZE32: 32,
  R_X86_64_SIZE64: 33,
  R_X86_64_GOTPC32_TLSDESC: 34,
  R_X86_64_TLSDESC_CALL: 35,
  R_X86_64_TLSDESC: 36,
  R_X86_64_IRELATIVE: 37,
  R_X86_64_RELATIVE64: 38,
  R_X86_64_GOTPCRELX: 41,
  R_X86_64_REX_GOTPCRELX: 42,
};

const DYNAMIC_TAGS = {
  NULL: 0,
  NEEDED: 1,
  PLTRELSZ: 2,
  PLTGOT: 3,
  HASH: 4,
  STRTAB: 5,
  SYMTAB: 6,
  RELA: 7,
  RELASZ: 8,
  RELAENT: 9,
  STRSZ: 10,
  SYMENT: 11,
  INIT: 12,
  FINI: 13,
  SONAME: 14,
  RPATH: 15,
  SYMBOLIC: 16,
  REL: 17,
  RELSZ: 18,
  RELENT: 19,
  PLTREL: 20,
  DEBUG: 21,
  TEXTREL: 22,
  JMPREL: 23,
  BIND_NOW: 24,
  INIT_ARRAY: 25,
  FINI_ARRAY: 26,
  INIT_ARRAYSZ: 27,
  FINI_ARRAYSZ: 28,
  RUNPATH: 29,
  FLAGS: 30,
  PREINIT_ARRAY: 32,
  PREINIT_ARRAYSZ: 33,
  SYMTAB_SHNDX: 34,
  GNU_HASH: 0x6ffffef5,
  VERSYM: 0x6ffffff0,
  RELACOUNT: 0x6ffffff9,
  RELCOUNT: 0x6ffffffa,
  FLAGS_1: 0x6ffffffb,
  VERDEF: 0x6ffffffc,
  VERDEFNUM: 0x6ffffffd,
  VERNEED: 0x6ffffffe,
  VERNEEDNUM: 0x6fffffff,
};

const DYNAMIC_STRING_TAGS = new Set([1, 14, 15, 29, 0x7ffffffd, 0x7fffffff]);

const DT_FLAGS = {
  ORIGIN: 0x1,
  SYMBOLIC: 0x2,
  TEXTREL: 0x4,
  BIND_NOW: 0x8,
  STATIC_TLS: 0x10,
};

const DT_FLAGS_1 = {
  NOW: 0x1,
  GLOBAL: 0x2,
  GROUP: 0x4,
  NODELETE: 0x8,
  LOADFLTR: 0x10,
  INITFIRST: 0x20,
  NOOPEN: 0x40,
  ORIGIN: 0x80,
  DIRECT: 0x100,
  TRANS: 0x200,
  INTERPOSE: 0x400,
  NODEFLIB: 0x800,
  NODUMP: 0x1000,
  CONFALT: 0x2000,
  ENDFILTEE: 0x4000,
  DISPRELDNE: 0x8000,
  DISPRELPND: 0x10000,
  NODIRECT: 0x20000,
  IGNMULDEF: 0x40000,
  NOKSYMS: 0x80000,
  NOHDR: 0x100000,
  EDITED: 0x200000,
  NORELOC: 0x400000,
  SYMINTPOSE: 0x800000,
  GLOBAUDIT: 0x1000000,
  SINGLETON: 0x2000000,
  STUB: 0x4000000,
  PIE: 0x8000000,
};

const NOTE_TYPES = {
  NT_GNU_ABI_TAG: 1,
  NT_GNU_BUILD_ID: 3,
  NT_GNU_GOLD_VERSION: 4,
  NT_GNU_PROPERTY_TYPE_0: 5,
};

function must(value, message) {
  if (value === undefined || value === null || Number.isNaN(value)) {
    throw new Error(message);
  }
  return value;
}

function headerFields(text) {
  const fields = new Map();
  for (const line of text.split('\n')) {
    const match = line.match(/^\s{2}([^:]+):\s+(.*)$/);
    if (match) fields.set(match[1].trim(), match[2].trim());
  }
  return fields;
}

function hexValue(text) {
  const match = text.match(/0x[0-9a-fA-F]+/);
  return must(match ? Number.parseInt(match[0], 16) : undefined, `missing hex in "${text}"`);
}

function decValue(text) {
  const match = text.match(/\d+/);
  return must(match ? Number.parseInt(match[0], 10) : undefined, `missing number in "${text}"`);
}

export function parseHeader(text) {
  const fields = headerFields(text);
  const get = (key) => must(fields.get(key), `readelf -h: missing "${key}"`);

  const classText = get('Class');
  const classId = classText.startsWith('ELF64') ? 2 : classText.startsWith('ELF32') ? 1 : null;
  if (classId === null) throw new Error(`readelf -h: unexpected Class "${classText}"`);

  const dataText = get('Data');
  const dataId = dataText.includes('little endian')
    ? 1
    : dataText.includes('big endian')
      ? 2
      : null;
  if (dataId === null) throw new Error(`readelf -h: unexpected Data "${dataText}"`);

  const typeName = get('Type').split(/\s+/)[0];
  const typeMap = { NONE: 0, REL: 1, EXEC: 2, DYN: 3, CORE: 4 };
  const type = must(typeMap[typeName], `readelf -h: unexpected Type "${get('Type')}"`);

  const machineText = get('Machine');
  const machine = machineText.includes('Advanced Micro Devices X86-64')
    ? 62
    : machineText.includes('Intel 80386')
      ? 3
      : machineText.includes('AArch64')
        ? 183
        : null;
  if (machine === null) throw new Error(`readelf -h: unexpected Machine "${machineText}"`);

  return {
    classId,
    dataId,
    type,
    machine,
    version: hexValue(get('Version')),
    entry: hexValue(get('Entry point address')),
    phoff: decValue(get('Start of program headers')),
    shoff: decValue(get('Start of section headers')),
    flags: hexValue(get('Flags')),
    ehsize: decValue(get('Size of this header')),
    phentsize: decValue(get('Size of program headers')),
    phnum: decValue(get('Number of program headers')),
    shentsize: decValue(get('Size of section headers')),
    shnum: decValue(get('Number of section headers')),
    shstrndx: decValue(get('Section header string table index')),
  };
}

export function parseProgramHeaders(text) {
  const headers = [];
  let inTable = false;

  for (const line of text.split('\n')) {
    if (line.startsWith('Program Headers:')) {
      inTable = true;
      continue;
    }
    if (line.startsWith('Section to Segment mapping:')) break;
    if (!inTable) continue;

    const match = line.match(
      /^\s{2}([A-Z0-9_]+)\s+0x([0-9a-f]+)\s+0x([0-9a-f]+)\s+0x([0-9a-f]+)\s+0x([0-9a-f]+)\s+0x([0-9a-f]+)\s+([RWE ]{3})\s+0x([0-9a-f]+)\s*$/,
    );
    if (!match) continue;

    const [, typeName, offset, vaddr, paddr, filesz, memsz, flagsText, align] = match;
    const type = must(PROGRAM_TYPES[typeName], `readelf -l: unknown program type "${typeName}"`);
    const flags =
      (flagsText[0] === 'R' ? 4 : 0) |
      (flagsText[1] === 'W' ? 2 : 0) |
      (flagsText[2] === 'E' ? 1 : 0);

    headers.push({
      index: headers.length,
      type,
      flags,
      offset: Number.parseInt(offset, 16),
      vaddr: Number.parseInt(vaddr, 16),
      paddr: Number.parseInt(paddr, 16),
      filesz: Number.parseInt(filesz, 16),
      memsz: Number.parseInt(memsz, 16),
      align: Number.parseInt(align, 16),
    });
  }

  return headers;
}

export function parseSections(text) {
  const sections = [];
  let inTable = false;

  for (const line of text.split('\n')) {
    if (line.trim() === 'Section Headers:') {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (line.startsWith('Key to Flags:')) break;

    const indexed = line.match(/^\s*\[\s*(\d+)\]\s+(.*)$/);
    if (!indexed) continue;
    const index = Number.parseInt(indexed[1], 10);
    const rest = indexed[2].trim();

    if (index === 0) {
      // Section 0 is the reserved NULL entry (name is blank in readelf output).
      sections.push({
        index: 0,
        name: '',
        type: 0,
        addr: 0,
        offset: 0,
        size: 0,
        entsize: 0,
        link: 0,
        info: 0,
        align: 0,
      });
      continue;
    }

    const tokens = rest.split(/\s+/);
    if (tokens.length < 9) {
      throw new Error(`readelf -S: cannot parse section line: ${line}`);
    }
    const [name, typeName, addr, offset, size, entsize, ...tail] = tokens;
    const type = must(SECTION_TYPES[typeName], `readelf -S: unknown section type "${typeName}"`);
    const link = must(Number.parseInt(tail[tail.length - 3], 10), `bad sh_link in ${line}`);
    const info = must(Number.parseInt(tail[tail.length - 2], 10), `bad sh_info in ${line}`);
    const align = must(Number.parseInt(tail[tail.length - 1], 10), `bad sh_addralign in ${line}`);

    sections.push({
      index,
      name,
      type,
      addr: Number.parseInt(addr, 16),
      offset: Number.parseInt(offset, 16),
      size: Number.parseInt(size, 16),
      entsize: Number.parseInt(entsize, 16),
      link,
      info,
      align,
    });
  }

  return sections;
}

function parseShndx(text) {
  if (text === 'UND') return 0;
  if (text === 'ABS') return 0xfff1;
  if (text === 'COM') return 0xfff2;
  const value = Number.parseInt(text, 10);
  return must(value, `readelf -s: unexpected Ndx "${text}"`);
}

export function parseSymbols(text) {
  const tables = [];
  let current = null;

  for (const line of text.split('\n')) {
    const header = line.match(/^Symbol table '([^']+)' contains \d+ entries:/);
    if (header) {
      current = { table: header[1], entries: [] };
      tables.push(current);
      continue;
    }
    if (!current) continue;

    const match = line.match(
      /^\s*(\d+):\s+([0-9a-f]+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/,
    );
    if (!match) continue;
    const [, indexText, value, size, typeName, bindName, visName, ndxText, rawName] = match;
    let name = (rawName ?? '').trim();
    // readelf appends the version index for verneed symbols: "puts@GLIBC_2.2.5 (3)".
    name = name.replace(/\s+\(\d+\)$/, '');
    current.entries.push({
      index: Number.parseInt(indexText, 10),
      value: Number.parseInt(value, 16),
      size: Number.parseInt(size, 10),
      type: must(SYMBOL_TYPE[typeName], `readelf -s: unknown symbol type "${typeName}"`),
      bind: must(SYMBOL_BIND[bindName], `readelf -s: unknown symbol bind "${bindName}"`),
      visibility: must(
        SYMBOL_VISIBILITY[visName],
        `readelf -s: unknown symbol visibility "${visName}"`,
      ),
      shndx: parseShndx(ndxText),
      name,
    });
  }

  return tables;
}

export function parseRelocations(text) {
  const sections = [];
  let current = null;

  for (const line of text.split('\n')) {
    const header = line.match(
      /^Relocation section '([^']+)' at offset 0x[0-9a-f]+ contains \d+ entr(?:y|ies):/,
    );
    if (header) {
      current = { section: header[1], entries: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;

    const match = line.match(/^([0-9a-f]+)\s+([0-9a-f]+)\s+(R_\S+)(?:\s+(.*))?$/);
    if (!match) continue;
    const [, offsetText, infoText, typeName, rawRest] = match;
    const rest = (rawRest ?? '').trim();
    const infoBig = BigInt(`0x${infoText}`);
    const symbolIndex = Number(infoBig >> 32n);
    const typeFromInfo = Number(infoBig & 0xffffffffn);
    const type = must(RELOCATION_TYPES[typeName], `readelf -r: unknown relocation "${typeName}"`);
    if (type !== typeFromInfo) {
      throw new Error(`readelf -r: relocation type mismatch in line: ${line}`);
    }

    const entry = {
      offset: Number.parseInt(offsetText, 16),
      info: Number.parseInt(infoText, 16),
      type,
      typeName,
      symbolIndex,
    };

    if (symbolIndex === 0 && (typeName === 'R_X86_64_RELATIVE' || typeName === 'R_X86_64_IRELATIVE')) {
      const relative = rest.match(/^([+-])?\s*([0-9a-f]+)$/);
      if (!relative) throw new Error(`readelf -r: cannot parse relative relocation: ${line}`);
      const magnitude = Number.parseInt(relative[2], 16);
      entry.addend = relative[1] === '-' ? -magnitude : magnitude;
    } else {
      const symbolic = rest.match(/^([0-9a-f]+)\s+(\S+)\s+([+-])\s+([0-9a-f]+)$/);
      if (!symbolic) throw new Error(`readelf -r: cannot parse relocation: ${line}`);
      const [, symbolValue, symbolName, sign, addendText] = symbolic;
      entry.symbolName = symbolName;
      entry.symbolValue = Number.parseInt(symbolValue, 16);
      const magnitude = Number.parseInt(addendText, 16);
      entry.addend = sign === '-' ? -magnitude : magnitude;
    }
    current.entries.push(entry);
  }

  return sections;
}

function parseFlagTokens(text) {
  return text.trim().split(/\s+/).filter(Boolean);
}

function flagsValue(tokens, table) {
  let value = 0;
  for (const token of tokens) {
    const bit = must(table[token], `unknown dynamic flag "${token}"`);
    value |= bit;
  }
  return value;
}

export function parseDynamic(text) {
  if (!text || !text.includes('Dynamic section')) return undefined;
  const entries = [];

  for (const line of text.split('\n')) {
    const match = line.match(/^\s*0x([0-9a-f]+)\s+\(([^)]+)\)\s+(.*)$/);
    if (!match) continue;
    const [, , tagName, rawValue] = match;
    const tag = must(DYNAMIC_TAGS[tagName], `readelf -d: unknown dynamic tag "${tagName}"`);
    const valueText = rawValue.trim();
    const entry = { tag, tagName };

    if (DYNAMIC_STRING_TAGS.has(tag)) {
      const bracketed = valueText.match(/\[(.*)\]/);
      entry.string = must(bracketed ? bracketed[1] : undefined, `readelf -d: missing string in "${line}"`);
    } else if (tagName === 'FLAGS') {
      entry.value = flagsValue(parseFlagTokens(valueText), DT_FLAGS);
    } else if (tagName === 'FLAGS_1') {
      const tokens = parseFlagTokens(valueText.replace(/^Flags:\s*/, ''));
      entry.value = flagsValue(tokens, DT_FLAGS_1);
    } else if (tagName === 'PLTREL') {
      entry.value = must(valueText === 'RELA' ? 7 : valueText === 'REL' ? 17 : undefined, `readelf -d: unexpected PLTREL "${valueText}"`);
    } else if (tagName === 'BIND_NOW' || tagName === 'NULL') {
      // Flag-only dynamic tags such as DT_BIND_NOW (0x18) have no d_val in readelf -d output.
      entry.value = 0;
    } else {
      const token = valueText.split(/\s+/)[0];
      entry.value = token.startsWith('0x')
        ? Number.parseInt(token.slice(2), 16)
        : Number.parseInt(token, 10);
      if (Number.isNaN(entry.value)) {
        throw new Error(`readelf -d: cannot parse value in "${line}"`);
      }
    }
    entries.push(entry);
  }

  return { entries };
}

export function parseNotes(text) {
  if (!text || text.trim().length === 0) return [];
  const sections = [];
  let current = null;

  for (const line of text.split('\n')) {
    const header = line.match(/^Displaying notes found in:\s*(.+)$/);
    if (header) {
      current = { section: header[1].trim(), entries: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;

    const match = line.match(/^\s{2}(\S+)\s+0x([0-9a-f]+)\s+(\S+)(.*)$/);
    if (!match) continue;
    const [, owner, dataSize, typeName, rawTail] = match;
    const type = must(NOTE_TYPES[typeName], `readelf -n: unknown note type "${typeName}"`);
    const entry = {
      owner,
      dataSize: Number.parseInt(dataSize, 16),
      type,
      typeName,
    };

    let description = rawTail.replace(/^\s*\([^)]*\)/, '').trim();
    const buildId = description.match(/Build ID:\s*([0-9a-f]+)/);
    if (buildId) entry.buildId = buildId[1];
    const abi = description.match(/OS:\s*([^,]+),\s*ABI:\s*([0-9.]+)/);
    if (abi) {
      entry.abiOs = abi[1].trim();
      entry.abiVersion = abi[2];
    }
    const properties = description.match(/Properties:\s*(.*)$/);
    if (properties) {
      const text = properties[1];
      const features = text.match(/x86 feature:\s*(.*?)(?=,\s*x86 [A-Za-z]|$)/);
      if (features) {
        entry.features = features[1].split(',').map((part) => part.trim()).filter(Boolean);
      }
      const isaNeeded = text.match(/x86 ISA needed:\s*(.*?)(?=,\s*x86 [A-Za-z]|$)/);
      if (isaNeeded) {
        entry.isaNeeded = isaNeeded[1].split(',').map((part) => part.trim()).filter(Boolean);
      }
    }
    current.entries.push(entry);
  }

  return sections;
}

function versionFlags(text) {
  if (text === 'none') return 0;
  let value = 0;
  for (const token of text.split(/[|,\s]+/).filter(Boolean)) {
    if (token === 'BASE') value |= 0x1;
    else if (token === 'WEAK') value |= 0x2;
    else throw new Error(`readelf -V: unknown version flag "${token}"`);
  }
  return value;
}

export function parseVersionInfo(text) {
  if (!text || !text.includes('Version symbols section')) return undefined;
  const result = {};
  let mode = null;
  let currentNeed = null;

  for (const line of text.split('\n')) {
    if (line.startsWith('Version symbols section')) {
      mode = 'versym';
      result.versym = [];
      currentNeed = null;
      continue;
    }
    if (line.startsWith('Version definition section')) {
      mode = 'verdef';
      result.verdef = [];
      currentNeed = null;
      continue;
    }
    if (line.startsWith('Version needs section')) {
      mode = 'verneed';
      result.verneed = [];
      currentNeed = null;
      continue;
    }
    if (line.trim() === '') {
      mode = null;
      currentNeed = null;
      continue;
    }
    if (line.startsWith(' Addr:')) continue;

    if (mode === 'versym') {
      for (const match of line.matchAll(/(\d+)\s+\(([^)]+)\)/g)) {
        result.versym.push({ index: Number.parseInt(match[1], 10), name: match[2] });
      }
    } else if (mode === 'verdef') {
      const match = line.match(
        /^\s*(?:0x[0-9a-f]+|\d+):\s*Rev:\s*(\d+)\s+Flags:\s*(\S+)\s+Index:\s*(\d+)\s+Cnt:\s*(\d+)\s+Name:\s*(.+)$/,
      );
      if (match) {
        result.verdef.push({
          index: Number.parseInt(match[3], 10),
          flags: versionFlags(match[2]),
          names: [match[5].trim()],
        });
      }
    } else if (mode === 'verneed') {
      const need = line.match(
        /^\s*(?:0x[0-9a-f]+|\d+):\s*Version:\s*\d+\s+File:\s*(\S+)\s+Cnt:\s*\d+/,
      );
      if (need) {
        currentNeed = { file: need[1], entries: [] };
        result.verneed.push(currentNeed);
        continue;
      }
      const aux = line.match(
        /^\s*(?:0x[0-9a-f]+|\d+):\s*Name:\s*(\S+)\s+Flags:\s*(\S+)\s+Version:\s*(\d+)/,
      );
      if (aux && currentNeed) {
        currentNeed.entries.push({
          name: aux[1],
          flags: versionFlags(aux[2]),
          index: Number.parseInt(aux[3], 10),
        });
      }
    }
  }

  return result;
}

export function collectFacts(contexts) {
  const facts = {
    header: parseHeader(contexts.header),
    programHeaders: parseProgramHeaders(contexts.programHeaders),
    sections: parseSections(contexts.sections),
    symbols: parseSymbols(contexts.symbols),
    relocations: parseRelocations(contexts.relocations),
  };
  const dynamic = contexts.dynamic ? parseDynamic(contexts.dynamic) : undefined;
  if (dynamic) facts.dynamic = dynamic;
  const notes = contexts.notes ? parseNotes(contexts.notes) : [];
  if (notes.length > 0) facts.notes = notes;
  const versions = contexts.versionInfo ? parseVersionInfo(contexts.versionInfo) : undefined;
  if (versions) facts.versions = versions;
  return facts;
}
