import { describe, expect, it } from 'vitest';
import { summarizeHeader, parseElfHeader } from './header';

type HeaderSpec = {
  class?: 1 | 2;
  data?: 1 | 2;
  type?: number;
  machine?: number;
  entry?: bigint;
  phoff?: bigint;
  shoff?: bigint;
  flags?: number;
  ehsize?: number;
  phentsize?: number;
  phnum?: number;
  shentsize?: number;
  shnum?: number;
  shstrndx?: number;
};

function buildHeader(spec: HeaderSpec = {}): Uint8Array {
  const elfClass = spec.class ?? 2;
  const data = spec.data ?? 1;
  const littleEndian = data === 1;
  const size = elfClass === 2 ? 64 : 52;
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);

  bytes.set([0x7f, 0x45, 0x4c, 0x46, elfClass, data, 1, 0, 0, ...new Array<number>(7).fill(0)]);

  const u16 = (offset: number, value: number) => view.setUint16(offset, value, littleEndian);
  const u32 = (offset: number, value: number) => view.setUint32(offset, value, littleEndian);
  const u64 = (offset: number, value: bigint) => view.setBigUint64(offset, value, littleEndian);
  const addr = (offset: number, value: bigint) => {
    if (elfClass === 2) u64(offset, value);
    else u32(offset, Number(value));
  };

  u16(16, spec.type ?? 3);
  u16(18, spec.machine ?? 62);
  u32(20, 1);

  if (elfClass === 2) {
    u64(24, spec.entry ?? 0x401000n);
    u64(32, spec.phoff ?? 0x40n);
    u64(40, spec.shoff ?? 0x200n);
    u32(48, spec.flags ?? 0);
    u16(52, spec.ehsize ?? 64);
    u16(54, spec.phentsize ?? 56);
    u16(56, spec.phnum ?? 13);
    u16(58, spec.shentsize ?? 64);
    u16(60, spec.shnum ?? 31);
    u16(62, spec.shstrndx ?? 30);
  } else {
    addr(24, spec.entry ?? 0x8049000n);
    addr(28, spec.phoff ?? 0x34n);
    addr(32, spec.shoff ?? 0x100n);
    u32(36, spec.flags ?? 0);
    u16(40, spec.ehsize ?? 52);
    u16(42, spec.phentsize ?? 32);
    u16(44, spec.phnum ?? 8);
    u16(46, spec.shentsize ?? 40);
    u16(48, spec.shnum ?? 20);
    u16(50, spec.shstrndx ?? 19);
  }

  return bytes;
}

describe('parseElfHeader', () => {
  it('parses an x86-64 PIE ELF64 little-endian header', () => {
    const result = parseElfHeader(buildHeader());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const header = result.value;
    expect(header.ident.magic).toEqual([0x7f, 0x45, 0x4c, 0x46]);
    expect(header.ident.class).toBe(2);
    expect(header.ident.data).toBe(1);
    expect(header.classLabel).toBe('ELF64');
    expect(header.littleEndian).toBe(true);
    expect(header.type).toBe(3);
    expect(header.machine).toBe(62);
    expect(header.entry).toBe(0x401000n);
    expect(header.phoff).toBe(0x40n);
    expect(header.shoff).toBe(0x200n);
    expect(header.ehsize).toBe(64);
    expect(header.phentsize).toBe(56);
    expect(header.phnum).toBe(13);
    expect(header.shentsize).toBe(64);
    expect(header.shnum).toBe(31);
    expect(header.shstrndx).toBe(30);

    expect(summarizeHeader(header)).toMatchObject({
      classLabel: 'ELF64',
      byteOrder: 'little-endian (LSB)',
      expectedHeaderSize: 64,
    });
    expect(summarizeHeader(header).machine).toContain('EM_X86_64');
    expect(summarizeHeader(header).type).toContain('ET_DYN');
  });

  it('reads little-endian multi-byte fields correctly', () => {
    const bytes = buildHeader({ entry: 0x1122334455667788n, phnum: 0x1234, shnum: 0xabcd });
    expect(Array.from(bytes.slice(24, 32))).toEqual([0x88, 0x77, 0x66, 0x55, 0x44, 0x33, 0x22, 0x11]);
    const result = parseElfHeader(bytes);
    expect(result.ok && result.value.entry).toBe(0x1122334455667788n);
    expect(result.ok && result.value.phnum).toBe(0x1234);
  });

  it('parses an ELF32 header and big-endian headers', () => {
    const elf32 = parseElfHeader(buildHeader({ class: 1, machine: 3, entry: 0x8049000n }));
    expect(elf32.ok).toBe(true);
    if (elf32.ok) {
      expect(elf32.value.classLabel).toBe('ELF32');
      expect(elf32.value.entry).toBe(0x8049000n);
      expect(elf32.value.expectedHeaderSize).toBe(52);
    }

    const bigEndian = parseElfHeader(buildHeader({ data: 2, machine: 21 }));
    expect(bigEndian.ok).toBe(true);
    if (bigEndian.ok) {
      expect(bigEndian.value.littleEndian).toBe(false);
      expect(bigEndian.value.entry).toBe(0x401000n);
    }
  });

  it('rejects non-ELF files', () => {
    const bytes = buildHeader();
    bytes[0] = 0x4d; // "MZ..."
    const result = parseElfHeader(bytes);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_MAGIC');
  });

  it('rejects unsupported class, data and version', () => {
    const badClass = buildHeader();
    badClass[4] = 0;
    const classResult = parseElfHeader(badClass);
    expect(classResult.ok ? '' : classResult.error.code).toBe('UNSUPPORTED_CLASS');

    const badData = buildHeader();
    badData[5] = 0;
    const dataResult = parseElfHeader(badData);
    expect(dataResult.ok ? '' : dataResult.error.code).toBe('UNSUPPORTED_DATA');

    const badVersion = buildHeader();
    badVersion[6] = 2;
    const versionResult = parseElfHeader(badVersion);
    expect(versionResult.ok ? '' : versionResult.error.code).toBe('UNSUPPORTED_VERSION');
  });

  it('reports truncation clearly', () => {
    const tiny = parseElfHeader(new Uint8Array([0x7f, 0x45, 0x4c, 0x46]));
    expect(tiny.ok ? '' : tiny.error.code).toBe('TOO_SHORT');
    if (!tiny.ok) expect(tiny.error.message).toContain('16 字节');

    const truncated = buildHeader().slice(0, 40);
    const result = parseElfHeader(truncated);
    expect(result.ok ? '' : result.error.code).toBe('TRUNCATED');
    if (!result.ok) expect(result.error.message).toContain('64 字节');
  });

  it('rejects an e_ehsize smaller than the ELF class minimum', () => {
    const result = parseElfHeader(buildHeader({ ehsize: 32 }));
    expect(result.ok ? '' : result.error.code).toBe('INVALID_FIELD');
  });
});
