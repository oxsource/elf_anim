/** Bounds-checked low-level reads used by the ELF parser. */

export type ElfErrorCode =
  | 'TOO_SHORT'
  | 'INVALID_MAGIC'
  | 'UNSUPPORTED_CLASS'
  | 'UNSUPPORTED_DATA'
  | 'UNSUPPORTED_VERSION'
  | 'INVALID_FIELD'
  | 'TRUNCATED';

export type ElfError = {
  code: ElfErrorCode;
  message: string;
  /** Byte offset related to the problem, when applicable. */
  offset?: number;
};

export type ElfResult<T> = { ok: true; value: T } | { ok: false; error: ElfError };

export class ElfParseError extends Error {
  readonly code: ElfErrorCode;
  readonly offset?: number;

  constructor(code: ElfErrorCode, message: string, offset?: number) {
    super(message);
    this.name = 'ElfParseError';
    this.code = code;
    this.offset = offset;
  }
}

export function toElfError(error: unknown): ElfError {
  if (error instanceof ElfParseError) {
    return { code: error.code, message: error.message, offset: error.offset };
  }
  return { code: 'INVALID_FIELD', message: '无法解析 ELF 文件' };
}

export function assertRange(bytesLength: number, offset: number, size: number, what: string): void {
  if (!Number.isInteger(offset) || !Number.isInteger(size) || offset < 0 || size < 0) {
    throw new ElfParseError('INVALID_FIELD', `${what} 的偏移或长度非法`, offset);
  }
  if (offset + size > bytesLength) {
    throw new ElfParseError(
      'TRUNCATED',
      `读取 ${what} 需要字节 [${offset}, ${offset + size})，但文件只有 ${bytesLength} 字节`,
      offset,
    );
  }
}

export function readU8(bytes: Uint8Array, offset: number, what = 'u8'): number {
  assertRange(bytes.length, offset, 1, what);
  return bytes[offset];
}

export function readU16(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  littleEndian: boolean,
  what = 'u16',
): number {
  assertRange(bytes.length, offset, 2, what);
  return view.getUint16(offset, littleEndian);
}

export function readU32(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  littleEndian: boolean,
  what = 'u32',
): number {
  assertRange(bytes.length, offset, 4, what);
  return view.getUint32(offset, littleEndian);
}

export function readU64(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  littleEndian: boolean,
  what = 'u64',
): bigint {
  assertRange(bytes.length, offset, 8, what);
  return view.getBigUint64(offset, littleEndian);
}

/** Format a bigint/number as lower-case hex with `0x` prefix and at least `minDigits` digits. */
export function hex(value: bigint | number, minDigits = 0): string {
  const raw = typeof value === 'bigint' ? value.toString(16) : value.toString(16);
  return `0x${raw.padStart(minDigits, '0')}`;
}

export function formatBytes(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' ');
}
