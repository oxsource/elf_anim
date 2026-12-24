import { describe, expect, it } from 'vitest';
import { formatProgramFlags } from './enums';
import { parseElfHeader } from './header';
import { parseProgramHeaders, parseSectionHeaders } from './tables';

/**
 * Builds a tiny synthetic ELF64 LE file with:
 *   - 1 program header at 0x40 (PT_LOAD, R|X)
 *   - string table at 0x100: "\0.text\0.bss\0.shstrtab\0"
 *   - 4 section headers at 0x180 (NULL, .text, .shstrtab, .bss)
 */
function buildFixture(options: { extended?: boolean } = {}): Uint8Array {
  const bytes = new Uint8Array(0x280);
  const view = new DataView(bytes.buffer);
  const extended = options.extended ?? false;

  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, ...new Array<number>(7).fill(0)]);
  const u16 = (o: number, v: number) => view.setUint16(o, v, true);
  const u32 = (o: number, v: number) => view.setUint32(o, v, true);
  const u64 = (o: number, v: bigint) => view.setBigUint64(o, v, true);

  u16(16, 2); // ET_EXEC
  u16(18, 62); // EM_X86_64
  u32(20, 1);
  u64(24, 0x400100n); // entry
  u64(32, 0x40n); // phoff
  u64(40, 0x180n); // shoff
  u32(48, 0);
  u16(52, 64);
  u16(54, 56);
  u16(56, extended ? 0xffff : 1);
  u16(58, 64);
  u16(60, extended ? 0 : 4);
  u16(62, extended ? 0xffff : 2);

  // Program header 0
  u32(0x40, 1); // PT_LOAD
  u32(0x44, 5); // PF_R | PF_X
  u64(0x48, 0n);
  u64(0x50, 0x400000n);
  u64(0x58, 0x400000n);
  u64(0x60, 0x90n);
  u64(0x68, 0xb0n);
  u64(0x70, 0x1000n);

  // String table
  const names = new TextEncoder().encode('\0.text\0.bss\0.shstrtab\0');
  bytes.set(names, 0x100);

  type Sec = {
    name: number;
    type: number;
    flags: bigint;
    addr: bigint;
    offset: bigint;
    size: bigint;
    link: number;
    info: number;
    align: bigint;
    entsize: bigint;
  };
  const sec = (o: number, s: Sec) => {
    u32(o, s.name);
    u32(o + 4, s.type);
    u64(o + 8, s.flags);
    u64(o + 16, s.addr);
    u64(o + 24, s.offset);
    u64(o + 32, s.size);
    u32(o + 40, s.link);
    u32(o + 44, s.info);
    u64(o + 48, s.align);
    u64(o + 56, s.entsize);
  };

  // Section 0: in extended mode carries count/link/info; otherwise plain NULL.
  sec(0x180, {
    name: 0,
    type: 0,
    flags: 0n,
    addr: 0n,
    offset: 0n,
    size: extended ? 4n : 0n,
    link: extended ? 2 : 0,
    info: extended ? 1 : 0,
    align: 0n,
    entsize: 0n,
  });
  // Section 1: .text
  sec(0x1c0, {
    name: 1,
    type: 1,
    flags: 6n,
    addr: 0x400100n,
    offset: 0x80n,
    size: 0x10n,
    link: 0,
    info: 0,
    align: 16n,
    entsize: 0n,
  });
  // Section 2: .shstrtab
  sec(0x200, {
    name: 12,
    type: 3,
    flags: 0n,
    addr: 0n,
    offset: 0x100n,
    size: 22n,
    link: 0,
    info: 0,
    align: 1n,
    entsize: 0n,
  });
  // Section 3: .bss (SHT_NOBITS, ALLOC|WRITE)
  sec(0x240, {
    name: 7,
    type: 8,
    flags: 3n,
    addr: 0x400200n,
    offset: 0x90n,
    size: 0x20n,
    link: 0,
    info: 0,
    align: 4n,
    entsize: 0n,
  });

  return bytes;
}

function parseFixture(bytes: Uint8Array) {
  const headerResult = parseElfHeader(bytes);
  if (!headerResult.ok) throw new Error(headerResult.error.message);
  return headerResult.value;
}

describe('section header parsing', () => {
  it('parses section headers and resolves names through .shstrtab', () => {
    const bytes = buildFixture();
    const header = parseFixture(bytes);
    const result = parseSectionHeaders(bytes, header);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.table).toMatchObject({
      phnum: 1,
      shnum: 4,
      shstrndx: 2,
      extended: { phnum: false, shnum: false, shstrndx: false },
    });
    expect(result.value.headers.map((s) => s.name)).toEqual(['', '.text', '.shstrtab', '.bss']);
    expect(result.value.headers[1]).toMatchObject({
      type: 1,
      addr: 0x400100n,
      offset: 0x80n,
      size: 0x10n,
      addralign: 16n,
    });
    expect(result.value.headers[3]).toMatchObject({
      name: '.bss',
      type: 8,
      flags: 3n,
      addr: 0x400200n,
      size: 0x20n,
    });
  });

  it('resolves extended counts (e_shnum=0, e_shstrndx=SHN_XINDEX, e_phnum=PN_XNUM)', () => {
    const bytes = buildFixture({ extended: true });
    const header = parseFixture(bytes);
    const sections = parseSectionHeaders(bytes, header);
    expect(sections.ok).toBe(true);
    if (!sections.ok) return;
    expect(sections.value.table.shnum).toBe(4);
    expect(sections.value.table.shstrndx).toBe(2);
    expect(sections.value.table.phnum).toBe(1);
    expect(sections.value.table.extended).toEqual({ phnum: true, shnum: true, shstrndx: true });
    expect(sections.value.headers[1].name).toBe('.text');

    const programs = parseProgramHeaders(bytes, header);
    expect(programs.ok).toBe(true);
    if (programs.ok) expect(programs.value.headers).toHaveLength(1);
  });

  it('reports truncated section tables instead of throwing', () => {
    const bytes = buildFixture().slice(0, 0x1d0);
    const header = parseFixture(bytes);
    const result = parseSectionHeaders(bytes, header);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('TRUNCATED');
  });
});

describe('program header parsing', () => {
  it('parses PT_LOAD fields and formats flags', () => {
    const bytes = buildFixture();
    const header = parseFixture(bytes);
    const result = parseProgramHeaders(bytes, header);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.headers).toHaveLength(1);
    expect(result.value.headers[0]).toEqual({
      index: 0,
      type: 1,
      flags: 5,
      offset: 0n,
      vaddr: 0x400000n,
      paddr: 0x400000n,
      filesz: 0x90n,
      memsz: 0xb0n,
      align: 0x1000n,
    });
    expect(formatProgramFlags(5)).toBe('R E');
    expect(formatProgramFlags(6)).toBe('RW ');
    expect(formatProgramFlags(4)).toBe('R  ');
  });

  it('reports truncated program header tables', () => {
    const bytes = buildFixture().slice(0, 0x60);
    const header = parseFixture(bytes);
    const result = parseProgramHeaders(bytes, header);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('TRUNCATED');
  });
});
