// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dynamicTagShortName } from './enums';
import { parseElfHeader } from './header';
import { parseElf } from './parse';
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

type GoldenSymbolTable = {
  table: string;
  entries: Array<{
    index: number;
    value: number;
    size: number;
    type: number;
    bind: number;
    visibility: number;
    shndx: number;
    name: string;
  }>;
};

type GoldenRelocationSection = {
  section: string;
  entries: Array<{
    offset: number;
    info: number;
    type: number;
    typeName: string;
    symbolIndex: number;
    addend: number;
    symbolName?: string;
    symbolValue?: number;
  }>;
};

type GoldenDynamicEntry = {
  tag: number;
  tagName: string;
  value?: number;
  string?: string;
};

type GoldenNotesSection = {
  section: string;
  entries: Array<{
    owner: string;
    dataSize: number;
    type: number;
    typeName: string;
    buildId?: string;
    abiOs?: string;
    abiVersion?: string;
    features?: string[];
    isaNeeded?: string[];
  }>;
};

type GoldenVersions = {
  versym?: Array<{ index: number; name: string }>;
  verdef?: Array<{ index: number; flags: number; names: string[] }>;
  verneed?: Array<{ file: string; entries: Array<{ name: string; flags: number; index: number }> }>;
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
    symbols: GoldenSymbolTable[];
    relocations: GoldenRelocationSection[];
    dynamic?: { entries: GoldenDynamicEntry[] };
    notes?: GoldenNotesSection[];
    versions?: GoldenVersions;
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

describe('golden ELF facts against readelf (real samples)', () => {
  it('ships the six expected sample families and 46 real ELF artifacts', () => {
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.samples.map((sample) => sample.id)).toEqual([
      'hello',
      'pipeline',
      'calc',
      'tiny',
      'greet',
      'runtime',
    ]);
    expect(elfArtifacts).toHaveLength(46);
    expect(elfArtifacts.map((artifact) => artifact.path)).toEqual(
      expect.arrayContaining([
        'hello/hello_pie',
        'hello/hello_nopie',
        'hello/hello.o',
        'calc/calc',
        'calc/calc_weak',
        'calc/calc_strong',
        'calc/calc_whole',
        'tiny/tiny_flat',
        'tiny/tiny_lma',
        'tiny/tiny_merge',
        'greet/libgreet.so.1',
        'greet/greet_rpath',
        'greet/greet_badrunpath',
        'greet/greet_nosoname',
        'greet/greet_dlopen',
        'greet/ifunc_demo',
        'greet/greet_hardened',
        'greet/alt_good/libgreet.so.1',
        'greet/alt_badver/libgreet.so.1',
        'greet/alt_unversioned/libgreet.so.1',
        'runtime/runtime',
        'runtime/runtime_order',
        'runtime/runtime_tls',
        'runtime/libtls.so.1',
        'runtime/runtime_stripped',
        'runtime/runtime_debuglink',
        'runtime/runtime.debug',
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
    it(`${artifact.path}: header, tables, symbols, relocations, dynamic, notes and versions match readelf`, () => {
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

      const parsedResult = parseElf(bytes);
      expect(parsedResult.ok, parsedResult.ok ? '' : parsedResult.error.message).toBe(true);
      if (!parsedResult.ok) return;
      const parsed = parsedResult.value;

      // Symbol tables: names, binding/type/visibility, values, sizes and resolved section indices.
      expect(
        parsed.symbolTables.map((table) => ({
          table: table.sectionName,
          entries: table.entries.map((symbol) => ({
            index: symbol.index,
            value: Number(symbol.value),
            size: Number(symbol.size),
            type: symbol.type,
            bind: symbol.bind,
            visibility: symbol.visibility,
            shndx: symbol.sectionIndex,
            name: symbol.displayName,
          })),
        })),
      ).toEqual(artifact.facts.symbols);

      // Relocations: raw r_offset/r_info, decoded type, symbol and signed addend.
      expect(
        parsed.relocations.map((section) => ({
          section: section.sectionName,
          entries: section.entries.map((relocation) => {
            const isRelative =
              relocation.type === 8 || relocation.type === 37; /* RELATIVE | IRELATIVE */
            return {
              offset: Number(relocation.offset),
              info: Number(relocation.info),
              type: relocation.type,
              typeName: relocation.typeName,
              symbolIndex: relocation.symbolIndex,
              addend: Number(relocation.addend),
              ...(isRelative
                ? {}
                : {
                    symbolName: relocation.symbolDisplayName,
                    symbolValue: Number(relocation.symbolValue),
                  }),
            };
          }),
        })),
      ).toEqual(artifact.facts.relocations);

      // Dynamic section (only present on executables / shared objects with PT_DYNAMIC).
      if (artifact.facts.dynamic) {
        expect(parsed.dynamic, 'expected parsed dynamic section').toBeDefined();
        expect(
          parsed.dynamic?.entries.map((entry) => ({
            tag: entry.tag,
            tagName: dynamicTagShortName(entry.tag),
            ...(entry.string !== undefined
              ? { string: entry.string }
              : { value: Number(entry.value) }),
          })),
        ).toEqual(artifact.facts.dynamic.entries);
      } else {
        expect(parsed.dynamic).toBeUndefined();
      }

      // Notes: owner/type/descriptor size plus decoded GNU build-id, ABI tag and properties.
      if (artifact.facts.notes) {
        expect(
          parsed.notes.map((noteSection) => ({
            section: noteSection.sectionName,
            entries: noteSection.entries.map((note) => {
              const features = note.properties?.find((property) => property.type === 0xc0000002)
                ?.flags;
              const isaNeeded = note.properties?.find(
                (property) => property.type === 0xc0008002,
              )?.flags;
              return {
                owner: note.owner,
                dataSize: note.descSize,
                type: note.type,
                typeName: note.typeName,
                ...(note.buildId ? { buildId: note.buildId } : {}),
                ...(note.abiTag
                  ? { abiOs: note.abiTag.osName, abiVersion: note.abiTag.version }
                  : {}),
                ...(features ? { features } : {}),
                ...(isaNeeded ? { isaNeeded } : {}),
              };
            }),
          })),
        ).toEqual(artifact.facts.notes);
      } else {
        expect(parsed.notes).toEqual([]);
      }

      // GNU symbol versioning tables (only captured as golden facts for greet + libgreet).
      if (artifact.facts.versions) {
        const versions = parsed.versions;
        expect({
          ...(versions.versym
            ? {
                versym: versions.versym.entries.map((entry) => ({
                  index: entry.index,
                  name:
                    entry.kind === 'local'
                      ? '*local*'
                      : entry.kind === 'global'
                        ? '*global*'
                        : entry.name,
                })),
              }
            : {}),
          ...(versions.verdef
            ? {
                verdef: versions.verdef.entries.map((entry) => ({
                  index: entry.index,
                  flags: entry.flags,
                  names: entry.names,
                })),
              }
            : {}),
          ...(versions.verneed
            ? {
                verneed: versions.verneed.entries.map((need) => ({
                  file: need.file,
                  entries: need.entries.map((entry) => ({
                    name: entry.name,
                    flags: entry.flags,
                    index: entry.index,
                  })),
                })),
              }
            : {}),
        }).toEqual(artifact.facts.versions);
      }
    });
  }
});
