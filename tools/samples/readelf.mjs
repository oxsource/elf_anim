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

export function collectFacts(contexts) {
  return {
    header: parseHeader(contexts.header),
    programHeaders: parseProgramHeaders(contexts.programHeaders),
    sections: parseSections(contexts.sections),
  };
}
