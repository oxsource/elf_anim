import { describe, expect, it } from 'vitest';
import { parseElf } from './parse';

/**
 * Synthetic ELF64 LE relocatable file with one symbol whose st_shndx is
 * SHN_XINDEX (0xffff) and whose real section index lives in SHT_SYMTAB_SHNDX.
 *
 * Sections: 0 NULL, 1 .strtab, 2 .symtab, 3 .symtab_shndx, 4 .shstrtab
 */
function buildExtendedSymbolFixture(): Uint8Array {
  const bytes = new Uint8Array(0x300);
  const view = new DataView(bytes.buffer);
  const u16 = (o: number, v: number) => view.setUint16(o, v, true);
  const u32 = (o: number, v: number) => view.setUint32(o, v, true);
  const u64 = (o: number, v: bigint) => view.setBigUint64(o, v, true);

  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, ...new Array<number>(7).fill(0)]);
  u16(16, 1); // ET_REL
  u16(18, 62); // EM_X86_64
  u32(20, 1);
  u64(24, 0n);
  u64(32, 0n);
  u64(40, 0x100n); // shoff
  u32(48, 0);
  u16(52, 64);
  u16(54, 56);
  u16(56, 0);
  u16(58, 64);
  u16(60, 5);
  u16(62, 4); // shstrndx

  // .strtab at 0x240: "\0foo\0"
  bytes.set(new TextEncoder().encode('\0foo\0'), 0x240);

  // .symtab at 0x250: one Elf64_Sym (24 bytes)
  u32(0x250, 1); // st_name -> "foo"
  bytes[0x254] = (1 << 4) | 2; // GLOBAL FUNC
  bytes[0x255] = 2; // STV_HIDDEN
  u16(0x256, 0xffff); // SHN_XINDEX
  u64(0x258, 0x1000n);
  u64(0x260, 8n);

  // .symtab_shndx at 0x270: real section index = 2 (.symtab itself, arbitrary but valid)
  u32(0x270, 2);

  // .shstrtab at 0x280
  const shstr = '\0.strtab\0.symtab\0.symtab_shndx\0.shstrtab\0';
  bytes.set(new TextEncoder().encode(shstr), 0x280);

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
  const sec = (index: number, s: Sec) => {
    const o = 0x100 + index * 64;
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

  const base = { flags: 0n, addr: 0n, link: 0, info: 0 };
  sec(0, { ...base, name: 0, type: 0, offset: 0n, size: 0n, align: 0n, entsize: 0n });
  sec(1, { ...base, name: 1, type: 3, offset: 0x240n, size: 5n, align: 1n, entsize: 0n });
  sec(2, { ...base, name: 9, type: 2, offset: 0x250n, size: 24n, link: 1, info: 1, align: 8n, entsize: 24n });
  sec(3, { ...base, name: 17, type: 18, offset: 0x270n, size: 4n, link: 2, align: 4n, entsize: 4n });
  sec(4, { ...base, name: 31, type: 3, offset: 0x280n, size: BigInt(shstr.length), align: 1n, entsize: 0n });

  return bytes;
}

describe('parseElf orchestration and extended symbol indices', () => {
  it('parses SHT_SYMTAB_SHNDX and resolves symbols with st_shndx = SHN_XINDEX', () => {
    const result = parseElf(buildExtendedSymbolFixture());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { value } = result;
    expect(value.sections.map((section) => section.name)).toEqual([
      '',
      '.strtab',
      '.symtab',
      '.symtab_shndx',
      '.shstrtab',
    ]);
    expect(value.symbolTables).toHaveLength(1);
    const table = value.symbolTables[0];
    expect(table).toMatchObject({
      sectionName: '.symtab',
      kind: 'symtab',
      stringTableIndex: 1,
      stringTableName: '.strtab',
    });
    expect(table.entries).toHaveLength(1);
    expect(table.entries[0]).toMatchObject({
      index: 0,
      nameOffset: 1,
      name: 'foo',
      displayName: 'foo',
      type: 2,
      bind: 1,
      visibility: 2,
      shndx: 0xffff,
      sectionIndex: 2,
      value: 0x1000n,
      size: 8n,
      nameFileOffset: 0x241,
      nameByteLength: 3,
      entryFileOffset: 0x250,
      entryByteLength: 24,
    });
    expect(value.programHeaders).toEqual([]);
    expect(value.relocations).toEqual([]);
    expect(value.dynamic).toBeUndefined();
    expect(value.notes).toEqual([]);
  });

  it('rejects SHN_XINDEX symbols without a linked SHT_SYMTAB_SHNDX table', () => {
    const bytes = buildExtendedSymbolFixture();
    // Change section 3 from SHT_SYMTAB_SHNDX to SHT_PROGBITS.
    new DataView(bytes.buffer).setUint32(0x100 + 3 * 64 + 4, 1, true);
    const result = parseElf(bytes);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_FIELD');
      expect(result.error.message).toContain('SHN_XINDEX');
    }
  });

  it('returns structured errors instead of throwing for bad or truncated input', () => {
    const badMagic = buildExtendedSymbolFixture();
    badMagic[0] = 0x4d;
    const badMagicResult = parseElf(badMagic);
    expect(badMagicResult.ok).toBe(false);
    if (!badMagicResult.ok) expect(badMagicResult.error.code).toBe('INVALID_MAGIC');

    const truncated = buildExtendedSymbolFixture().slice(0, 0x280);
    const truncatedResult = parseElf(truncated);
    expect(truncatedResult.ok).toBe(false);
    if (!truncatedResult.ok) expect(truncatedResult.error.code).toBe('TRUNCATED');

    const tooShort = parseElf(new Uint8Array([0x7f, 0x45, 0x4c, 0x46]));
    expect(tooShort.ok).toBe(false);
    if (!tooShort.ok) expect(tooShort.error.code).toBe('TOO_SHORT');
  });
});
