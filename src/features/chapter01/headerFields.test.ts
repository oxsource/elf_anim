import { describe, expect, it } from 'vitest';
import {
  decodeFieldInteger,
  ELF64_HEADER_FIELDS,
  ELF64_HEADER_SIZE,
  findFieldAtOffset,
} from './headerFields';

describe('chapter 1 generic ELF64 header layout', () => {
  it('divides the 64-byte ELF64 header into the expected spec fields', () => {
    const fields = ELF64_HEADER_FIELDS;
    expect(fields).toHaveLength(20);
    expect(fields.filter((field) => field.group === 'ident')).toHaveLength(7);
    expect(fields.filter((field) => field.group === 'header')).toHaveLength(13);
    expect(ELF64_HEADER_SIZE).toBe(64);

    expect(fields.find((field) => field.id === 'magic')).toMatchObject({
      offset: 0,
      size: 4,
      value: '7f 45 4c 46 = \\x7fELF',
    });
    expect(fields.find((field) => field.id === 'type')).toMatchObject({
      offset: 16,
      size: 2,
      endian: 'u16',
    });
    expect(fields.find((field) => field.id === 'machine')).toMatchObject({
      offset: 18,
      size: 2,
    });
    expect(fields.find((field) => field.id === 'entry')).toMatchObject({
      offset: 24,
      size: 8,
      endian: 'u64',
    });
    expect(fields.at(-1)).toMatchObject({ id: 'shstrndx', offset: 62, size: 2 });

    // Offsets are contiguous and cover every byte of the 64-byte header.
    let cursor = 0;
    for (const field of fields) {
      expect(field.offset).toBe(cursor);
      cursor += field.size;
    }
    expect(cursor).toBe(64);

    // Byte offset -> field lookup is exhaustive for the 64 header bytes.
    for (let offset = 0; offset < 64; offset += 1) {
      expect(findFieldAtOffset(fields, offset), `offset ${offset}`).toBeDefined();
    }
    expect(findFieldAtOffset(fields, 24)?.id).toBe('entry');
    expect(findFieldAtOffset(fields, 31)?.id).toBe('entry');
    expect(findFieldAtOffset(fields, 32)?.id).toBe('phoff');
    expect(findFieldAtOffset(fields, 64)).toBeUndefined();
  });

  it('decodes little-endian and big-endian integers correctly', () => {
    const raw = new Uint8Array([0x03, 0x00]);
    expect(decodeFieldInteger(raw, true)).toBe(3n);
    expect(decodeFieldInteger(raw, false)).toBe(0x300n);
    expect(decodeFieldInteger(new Uint8Array([0x88, 0x77, 0x66, 0x55]), true)).toBe(0x55667788n);
    expect(decodeFieldInteger(new Uint8Array([0xfe]), true)).toBe(0xfen);
    expect(decodeFieldInteger(new Uint8Array([0xfe]), true, true)).toBe(-2n);
  });
});
