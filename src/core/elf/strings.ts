import { ElfParseError } from './binary';

const decoder = new TextDecoder('utf-8');

/** Read a NUL-terminated UTF-8 string inside [start, limit). */
export function readCString(
  bytes: Uint8Array,
  start: number,
  limit: number,
  what: string,
): { text: string; byteLength: number } {
  if (start < 0 || limit > bytes.length || start >= limit) {
    throw new ElfParseError('INVALID_FIELD', `${what} 的字符串范围非法`, start);
  }
  let cursor = start;
  while (cursor < limit && bytes[cursor] !== 0) cursor += 1;
  if (cursor === limit) {
    throw new ElfParseError('INVALID_FIELD', `${what} 缺少结尾 NUL 字节`, start);
  }
  return {
    text: decoder.decode(bytes.subarray(start, cursor)),
    byteLength: cursor - start,
  };
}

export function describeStringTableRange(
  bytes: Uint8Array,
  start: number,
  size: number,
  what: string,
): number {
  if (start < 0 || size < 0 || start + size > bytes.length) {
    throw new ElfParseError('TRUNCATED', `${what} 超出文件长度 ${bytes.length}`, start);
  }
  return start + size;
}
