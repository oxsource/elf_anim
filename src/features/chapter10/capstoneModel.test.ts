import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf, type ParsedElf } from '../../core/elf';
import {
  CAPSTONE_LENSES,
  CAPSTONE_PIE_BASE,
  buildCapstoneTimeline,
  type CapstoneElfInput,
  type CapstoneInputs,
} from './capstoneModel';

const SAMPLES = path.resolve(process.cwd(), 'public/samples');

function bytesOf(relative: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(SAMPLES, relative)));
}

function textOf(relative: string): string {
  return readFileSync(path.join(SAMPLES, relative), 'utf8');
}

function elfOf(relative: string): CapstoneElfInput {
  const bytes = bytesOf(relative);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(`parse ${relative}: ${parsed.error.message}`);
  const elf: ParsedElf = parsed.value;
  return { id: relative.split('/').at(-1) ?? relative, path: relative, bytes, elf };
}

function buildInputs(): CapstoneInputs {
  return {
    sourceText: textOf('src/hello/hello.c'),
    pipelineI: textOf('pipeline/pipeline.i'),
    pipelineAsm: textOf('pipeline/pipeline_O0.s'),
    linkScript: textOf('src/tiny/link_flat.ld'),
    helloPie: elfOf('hello/hello_pie'),
    helloO: elfOf('hello/hello.o'),
    tinyFlat: elfOf('tiny/tiny_flat'),
    helloRun: { stdout: 'Hello from ELF!\n', exitCode: 0 },
  };
}

describe('chapter 10 capstone model · “Hello 的一生”', () => {
  it('builds 15 real-data stations in story order with layers and chapter links', () => {
    const timeline = buildCapstoneTimeline(buildInputs());
    expect(timeline.events.map((event) => event.id)).toEqual([
      'source',
      'compile',
      'object',
      'layout',
      'link',
      'elf',
      'load',
      'dynamic',
      'start',
      'init',
      'main',
      'exit',
      'security',
      'debug',
      'review',
    ]);
    expect(timeline.events).toHaveLength(15);
    expect(timeline.stdoutLines).toEqual(['Hello from ELF!']);

    // Layers: real fields/bytes where expected, explicitly mixed where glibc / kernel / base are involved.
    const layerOf = Object.fromEntries(timeline.events.map((event) => [event.id, event.layer]));
    expect(layerOf.source).toBe('real');
    expect(layerOf.object).toBe('real');
    expect(layerOf.layout).toBe('real');
    expect(layerOf.load).toBe('mixed');
    expect(layerOf.dynamic).toBe('mixed');
    expect(layerOf.start).toBe('mixed');
    expect(layerOf.main).toBe('real');
    expect(layerOf.security).toBe('real');

    // Every station has all six lens notes and links back to a chapter (the final review keeps ch09 too).
    for (const event of timeline.events) {
      expect(event.title.length).toBeGreaterThan(0);
      expect(event.summary.length).toBeGreaterThan(0);
      expect(event.realBasis.length).toBeGreaterThan(0);
      expect(event.chapterHref).toMatch(/^\/ch\/(0[1-9])\b/);
      for (const lens of CAPSTONE_LENSES) {
        expect(event.lens[lens.id].length).toBeGreaterThan(0);
      }
      expect(event.file.rows.length).toBeGreaterThan(0);
      expect(event.address.rows.length).toBeGreaterThan(0);
    }
    expect(timeline.events.find((event) => event.id === 'layout')?.chapterHref).toBe('/ch/05');
    expect(timeline.events.find((event) => event.id === 'load')?.chapterHref).toBe('/ch/06');
  });

  it('grounds the compile, object and linker-script stations in real bytes and addresses', () => {
    const timeline = buildCapstoneTimeline(buildInputs());
    const byId = Object.fromEntries(timeline.events.map((event) => [event.id, event]));

    expect(byId.source.file.code?.lines.join('\n')).toContain('puts("Hello from ELF!");');
    expect(byId.compile.file.rows.map((row) => row.value).join(' ')).toContain('586 B');
    expect(byId.compile.file.code?.lines.join('\n')).toContain('call\tcompute');

    const object = byId.object;
    expect(object.realBasis).toContain('ET_REL');
    expect(object.realBasis).toContain('R_X86_64_PC32');
    expect(object.realBasis).toContain('R_X86_64_PLT32 puts');
    expect(object.file.rows.map((row) => `${row.label} ${row.value} ${row.note ?? ''}`).join(' ')).toContain('SHN_UNDEF');

    const layout = byId.layout;
    expect(layout.file.code?.lines.join('\n')).toContain('MEMORY');
    expect(layout.file.rows.map((row) => `${row.label} ${row.value} ${row.note ?? ''}`).join(' ')).toContain('VMA 0x402000');
    expect(layout.file.rows.map((row) => `${row.label} ${row.value} ${row.note ?? ''}`).join(' ')).toContain('LMA = VMA = 0x402000');
    expect(layout.address.rows.map((row) => `${row.label} ${row.value}`).join(' ')).toContain('PT_LOAD[0] · r-xp');
    expect(layout.address.rows.map((row) => row.label).join(' ')).toContain('PT_LOAD[2]');

    const link = byId.link;
    expect(link.file.rows.filter((row) => row.label.startsWith('PT_LOAD'))).toHaveLength(4);
    expect(link.address.rows.map((row) => row.value).join(' ')).toContain('vaddr 0x1000 – 0x1175 · r-xp');
    expect(link.summary).toContain('0x1060');
  });

  it('uses real hello_pie header, PLT/GOT, _start, init_array and finishing facts', () => {
    const timeline = buildCapstoneTimeline(buildInputs());
    const byId = Object.fromEntries(timeline.events.map((event) => [event.id, event]));

    const elf = byId.elf;
    const elfText = [...elf.file.rows, ...elf.address.rows].map((row) => `${row.label} ${row.value} ${row.note ?? ''}`).join(' ');
    expect(elfText).toContain('7f 45 4c 46 · ELF64');
    expect(elfText).toContain('e_entry 0x1060');
    expect(elfText).toContain('SHT_NOBITS');
    expect(elf.file.code?.lines[0]).toBe('7f 45 4c 46 02 01 01 00 00 00 00 00 00 00 00 00');

    const load = byId.load;
    const loadText = [...load.file.rows, ...load.address.rows].map((row) => `${row.label} ${row.value} ${row.note ?? ''}`).join(' ');
    expect(loadText).toContain('0x555555554000');
    expect(loadText).toContain('0x555555555060');
    expect(loadText).toContain('r-xp · PT_LOAD[3]');
    expect(loadText).toContain('rw-p · PT_LOAD[5]');
    expect(loadText).toContain('/lib64/ld-linux-x86-64.so.2');
    expect(load.layer).toBe('mixed');
    expect(load.layerNote).toContain('教学模拟');
    expect(CAPSTONE_PIE_BASE).toBe(0x555555554000);

    const dynamic = byId.dynamic;
    const dynamicText = [...dynamic.file.rows, ...dynamic.address.rows].map((row) => `${row.label} ${row.value} ${row.note ?? ''}`).join(' ');
    expect(dynamicText).toContain('libc.so.6');
    expect(dynamicText).toContain('BIND_NOW');
    expect(dynamicText).toContain('f3 0f 1e fa ff 25 76 2f 00 00');
    expect(dynamicText).toContain('R_X86_64_JUMP_SLOT');
    expect(dynamicText).toContain('puts@GLIBC_2.2.5 → GOT 0x3fd0');
    expect(dynamicText).toContain('0x115b: e8 f0 fe ff ff');
    expect(dynamicText).toContain('0x1030');
    expect(dynamicText).toContain('"Hello from ELF!"');

    const start = byId.start;
    const startText = [...start.file.rows, ...start.stack.registers.map((r) => ({ label: r.reg, value: r.value })), ...start.file.code!.lines.map((line) => ({ label: '', value: line }))]
      .map((row) => `${row.label} ${row.value}`)
      .join(' ');
    expect(startText).toContain('0x1060');
    expect(startText).toContain('0x1149');
    expect(startText).toContain('0x3fd8');
    expect(startText).toContain('__libc_start_main@GLIBC_2.34');
    expect(startText).toContain('hlt');
    expect(startText).toContain('f3 0f 1e fa 31 ed 49 89 d1 5e 48 89 e2');

    const init = byId.init;
    const initText = [...init.file.rows, ...init.address.rows].map((row) => `${row.label} ${row.value} ${row.note ?? ''}`).join(' ');
    expect(initText).toContain('0x3db8 → frame_dummy @ 0x1140');
    expect(initText).toContain('0x3dc0 → __do_global_dtors_aux @ 0x1100');
    expect(initText).toContain('R_X86_64_RELATIVE');
    expect(initText).toContain('0x555555555140');
    expect(initText).toContain('hello_pie 没有 PT_TLS');

    const main = byId.main;
    expect(main.output).toEqual(['Hello from ELF!']);
    expect(main.newOutput).toEqual(['Hello from ELF!']);
    expect([...main.file.rows, ...main.file.code!.lines.map((line) => ({ label: '', value: line }))]
      .map((row) => `${row.label} ${row.value}`)
      .join(' ')).toContain('e8 f0 fe ff ff');
    expect(main.summary).toContain('退出码 0');

    const exit = byId.exit;
    const exitText = [...exit.file.rows, ...exit.address.rows, ...exit.stack.frames.map((frame) => ({ label: frame.fn, value: frame.note ?? '' }))]
      .map((row) => `${row.label} ${row.value}`)
      .join(' ');
    expect(exitText).toContain('_exit(0)');
    expect(exitText).toContain('0x1168');
    expect(exit.output).toEqual(['Hello from ELF!']);
    expect(exit.newOutput).toBeUndefined();

    const security = byId.security;
    const securityText = security.file.rows.map((row) => `${row.label} ${row.value}`).join(' ');
    expect(securityText).toContain('PIE');
    expect(securityText).toContain('full RELRO + BIND_NOW');
    expect(securityText).toContain('NX 栈（PT_GNU_STACK 无 PF_X）');
    expect(securityText).toContain('CET 属性：IBT + SHSTK');
    expect(securityText).toContain('未检测到栈保护符号');
    expect(securityText).toContain('Build ID');

    const debug = byId.debug;
    const debugText = debug.file.rows.map((row) => `${row.label} ${row.value} ${row.note ?? ''}`).join(' ');
    expect(debugText).toContain('.symtab');
    expect(debugText).toContain('36 项');
    expect(debugText).toContain('.dynsym');
    expect(debugText).toContain('7 项');
    expect(debugText).toContain('.debug_info');

    const review = byId.review;
    expect(review.title).toContain('一生回放');
    expect(review.summary).toContain('命令速查');
    expect(review.stack.note).toContain('readelf');
  });
});
