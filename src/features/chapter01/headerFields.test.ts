// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import {
  computeHeaderFields,
  decodeFieldInteger,
  findFieldAtOffset,
  resolveEntry,
} from './headerFields';

function loadElf(relativePath: string) {
  const bytes = new Uint8Array(readFileSync(path.resolve(process.cwd(), 'public/samples', relativePath)));
  const result = parseElf(bytes);
  if (!result.ok) throw new Error(result.error.message);
  return { bytes, elf: result.value };
}

const helloPie = loadElf('hello/hello_pie');
const helloObject = loadElf('hello/hello.o');
const libgreet = loadElf('greet/libgreet.so.1');

describe('chapter 1 header field layout', () => {
  it('slices the 64-byte ELF64 header into the expected fields', () => {
    const fields = computeHeaderFields(helloPie.elf.header, helloPie.bytes);
    expect(fields).toHaveLength(20);
    expect(fields.filter((field) => field.group === 'ident')).toHaveLength(7);
    expect(fields.filter((field) => field.group === 'header')).toHaveLength(13);

    const magic = fields.find((field) => field.id === 'magic');
    expect(magic).toMatchObject({ offset: 0, size: 4, bytes: ['7f', '45', '4c', '46'] });
    const type = fields.find((field) => field.id === 'type');
    expect(type).toMatchObject({ offset: 16, size: 2, bytes: ['03', '00'], compact: 'ET_DYN · 0x0003' });
    const machine = fields.find((field) => field.id === 'machine');
    expect(machine).toMatchObject({ offset: 18, size: 2, bytes: ['3e', '00'], compact: 'EM_X86_64 · 0x003e' });
    const entry = fields.find((field) => field.id === 'entry');
    expect(entry).toMatchObject({
      offset: 24,
      size: 8,
      bytes: ['60', '10', '00', '00', '00', '00', '00', '00'],
      compact: '0x0000000000001060',
    });
    expect(fields.at(-1)).toMatchObject({ id: 'shstrndx', offset: 62, size: 2, bytes: ['24', '00'] });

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

  it('resolves e_entry through real program headers and sections', () => {
    const resolution = resolveEntry(
      helloPie.elf.header,
      helloPie.elf.programHeaders,
      helloPie.elf.sections,
    );
    expect(resolution.entry).toBe(0x1060n);
    expect(resolution.program?.index).toBe(3);
    expect(resolution.program?.type).toBe(1);
    expect(resolution.section?.name).toBe('.text');
    expect(resolution.fileOffset).toBe(0x1060n);
    expect(resolution.note).toContain('PT_LOAD[3]');
    expect(resolution.note).toContain('文件偏移 0x1060');

    const rel = resolveEntry(
      helloObject.elf.header,
      helloObject.elf.programHeaders,
      helloObject.elf.sections,
    );
    expect(rel.entry).toBe(0n);
    expect(rel.program).toBeUndefined();
    expect(rel.note).toContain('ET_REL');

    const shared = resolveEntry(
      libgreet.elf.header,
      libgreet.elf.programHeaders,
      libgreet.elf.sections,
    );
    expect(shared.entry).toBe(0n);
    expect(shared.note).toContain('共享库');
  });
});
