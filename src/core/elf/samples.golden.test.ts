// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElfHeader } from './header';
import { parseProgramHeaders, parseSectionHeaders } from './tables';

type GoldenSection = {
  index: number;
  name: string;
  type: number;
  addr: number;
  offset: number;
  size: number;
  entsize: number;
  link: number;
  info: number;
  align: number;
};

type GoldenProgramHeader = {
  index: number;
  type: number;
  flags: number;
  offset: number;
  vaddr: number;
  paddr: number;
  filesz: number;
  memsz: number;
  align: number;
};

type GoldenArtifact = GoldenFile & {
  id: string;
  kind: string;
  facts?: {
    header: {
      classId: number;
      dataId: number;
      type: number;
      machine: number;
      version: number;
      entry: number;
      phoff: number;
      shoff: number;
      flags: number;
      ehsize: number;
      phentsize: number;
      phnum: number;
      shentsize: number;
      shnum: number;
      shstrndx: number;
    };
    programHeaders: GoldenProgramHeader[];
    sections: GoldenSection[];
  };
};

type GoldenFile = { path: string; size: number; sha256: string };

type GoldenManifest = {
  schemaVersion: number;
  samples: Array<{
    id: string;
    title: string;
    sources: GoldenFile[];
    artifacts: GoldenArtifact[];
  }>;
};

const SAMPLES_ROOT = path.resolve(process.cwd(), 'public/samples');
const manifest = JSON.parse(
  readFileSync(path.join(SAMPLES_ROOT, 'manifest.json'), 'utf8'),
) as GoldenManifest;

const elfArtifacts = manifest.samples.flatMap((sample) =>
  sample.artifacts
    .filter((artifact) => artifact.facts !== undefined)
    .map((artifact) => ({ sampleId: sample.id, ...artifact, facts: artifact.facts! })),
);

describe('golden ELF facts against readelf (M0 samples)', () => {
  it('ships the six expected sample families and 21 real ELF artifacts', () => {
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.samples.map((sample) => sample.id)).toEqual([
      'hello',
      'pipeline',
      'calc',
      'tiny',
      'greet',
      'runtime',
    ]);
    expect(elfArtifacts).toHaveLength(21);
    expect(elfArtifacts.map((artifact) => artifact.path)).toEqual(
      expect.arrayContaining([
        'hello/hello_pie',
        'hello/hello_nopie',
        'hello/hello.o',
        'calc/calc',
        'tiny/tiny_flat',
        'tiny/tiny_lma',
        'greet/libgreet.so.1',
        'runtime/runtime',
      ]),
    );
  });

  it('records consistent size and sha256 for every source and artifact on disk', () => {
    for (const sample of manifest.samples) {
      for (const file of [...sample.sources, ...sample.artifacts]) {
        const bytes = readFileSync(path.join(SAMPLES_ROOT, file.path));
        expect(bytes.byteLength, `${file.path} size`).toBe(file.size);
        expect(createHash('sha256').update(bytes).digest('hex'), `${file.path} sha256`).toBe(
          file.sha256,
        );
      }
    }
  });

  for (const artifact of elfArtifacts) {
    it(`${artifact.path}: header, program headers and section headers match readelf`, () => {
      const bytes = new Uint8Array(readFileSync(path.join(SAMPLES_ROOT, artifact.path)));

      const headerResult = parseElfHeader(bytes);
      expect(headerResult.ok, headerResult.ok ? '' : headerResult.error.message).toBe(true);
      if (!headerResult.ok) return;
      const header = headerResult.value;
      const expectedHeader = artifact.facts.header;

      expect({
        classId: header.ident.class,
        dataId: header.ident.data,
        type: header.type,
        machine: header.machine,
        version: header.version,
        entry: Number(header.entry),
        phoff: Number(header.phoff),
        shoff: Number(header.shoff),
        flags: header.flags,
        ehsize: header.ehsize,
        phentsize: header.phentsize,
        phnum: header.phnum,
        shentsize: header.shentsize,
        shnum: header.shnum,
        shstrndx: header.shstrndx,
      }).toEqual(expectedHeader);

      const programResult = parseProgramHeaders(bytes, header);
      expect(programResult.ok, programResult.ok ? '' : programResult.error.message).toBe(true);
      if (!programResult.ok) return;
      expect(
        programResult.value.headers.map((program) => ({
          index: program.index,
          type: program.type,
          flags: program.flags,
          offset: Number(program.offset),
          vaddr: Number(program.vaddr),
          paddr: Number(program.paddr),
          filesz: Number(program.filesz),
          memsz: Number(program.memsz),
          align: Number(program.align),
        })),
      ).toEqual(artifact.facts.programHeaders);

      const sectionResult = parseSectionHeaders(bytes, header);
      expect(sectionResult.ok, sectionResult.ok ? '' : sectionResult.error.message).toBe(true);
      if (!sectionResult.ok) return;
      expect(sectionResult.value.table.shnum).toBe(artifact.facts.sections.length);
      expect(
        sectionResult.value.headers.map((section) => ({
          index: section.index,
          name: section.name ?? '',
          type: section.type,
          addr: Number(section.addr),
          offset: Number(section.offset),
          size: Number(section.size),
          entsize: Number(section.entsize),
          link: section.link,
          info: section.info,
          align: Number(section.addralign),
        })),
      ).toEqual(artifact.facts.sections);
    });
  }
});
