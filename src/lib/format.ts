export function toBigInt(value: bigint | number): bigint {
  return typeof value === 'bigint' ? value : BigInt(value);
}

/** Fixed-width lower-case hex without the 0x prefix. */
export function hexRaw(value: bigint | number, digits = 0): string {
  return toBigInt(value).toString(16).padStart(digits, '0');
}

/** Fixed-width lower-case hex with 0x prefix. */
export function hexPad(value: bigint | number, digits = 0): string {
  return `0x${hexRaw(value, digits)}`;
}

export function hexByte(byte: number): string {
  return byte.toString(16).padStart(2, '0');
}

export function bytesHex(bytes: Uint8Array, separator = ' '): string {
  return Array.from(bytes, hexByte).join(separator);
}

export function bitsOfByte(byte: number): string {
  return byte.toString(2).padStart(8, '0');
}

export function formatDecimal(value: bigint | number): string {
  return typeof value === 'bigint' ? value.toString(10) : value.toLocaleString('en-US');
}

export function formatSigned(value: bigint | number): string {
  return typeof value === 'bigint' ? value.toString(10) : String(value);
}

/** Signed hex with explicit minus sign, e.g. -0x4. */
export function formatSignedHex(value: bigint | number): string {
  const n = toBigInt(value);
  if (n < 0n) return `-0x${(-n).toString(16)}`;
  return `0x${n.toString(16)}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export function formatRange(offset: bigint | number, size: bigint | number, digits = 4): string {
  const start = toBigInt(offset);
  const end = start + toBigInt(size);
  return `${hexPad(start, digits)} – ${hexPad(end, digits)}`;
}

export function asciiForByte(byte: number): string {
  return byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : '.';
}
