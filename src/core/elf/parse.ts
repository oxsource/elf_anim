import type { ElfResult } from './binary';
import { parseDynamic, type ElfDynamicSection } from './dynamic';
import { parseElfHeader, type ElfHeader } from './header';
import { parseNotes, type ElfNoteSection } from './notes';
import { parseRelocations, type ElfRelocationSection } from './relocations';
import { applySymbolVersions, parseSymbolTables, type ElfSymbolTable } from './symbols';
import {
  parseProgramHeaders,
  parseSectionHeaders,
  type ElfProgramHeader,
  type ElfSectionHeader,
  type ElfTableInfo,
} from './tables';
import { parseVersions, type ElfVersionInfo } from './versions';

export type ParsedElf = {
  header: ElfHeader;
  programHeaders: ElfProgramHeader[];
  sections: ElfSectionHeader[];
  table: ElfTableInfo;
  symbolTables: ElfSymbolTable[];
  relocations: ElfRelocationSection[];
  dynamic?: ElfDynamicSection;
  notes: ElfNoteSection[];
  versions: ElfVersionInfo;
};

/** Parse every M1 table from an in-memory ELF file. Never throws; errors use the ElfResult shape. */
export function parseElf(bytes: Uint8Array): ElfResult<ParsedElf> {
  const headerResult = parseElfHeader(bytes);
  if (!headerResult.ok) return headerResult;
  const header = headerResult.value;

  const programsResult = parseProgramHeaders(bytes, header);
  if (!programsResult.ok) return programsResult;

  const sectionsResult = parseSectionHeaders(bytes, header);
  if (!sectionsResult.ok) return sectionsResult;
  const sections = sectionsResult.value.headers;

  const rawSymbolsResult = parseSymbolTables(bytes, header, sections);
  if (!rawSymbolsResult.ok) return rawSymbolsResult;
  const versionsResult = parseVersions(bytes, header, sections);
  if (!versionsResult.ok) return versionsResult;
  const versions = versionsResult.value;
  const symbolTables = applySymbolVersions(rawSymbolsResult.value, versions);

  const relocationsResult = parseRelocations(bytes, header, sections, symbolTables);
  if (!relocationsResult.ok) return relocationsResult;

  const dynamicResult = parseDynamic(bytes, header, sections);
  if (!dynamicResult.ok) return dynamicResult;

  const notesResult = parseNotes(bytes, header, sections);
  if (!notesResult.ok) return notesResult;

  return {
    ok: true,
    value: {
      header,
      programHeaders: programsResult.value.headers,
      sections,
      table: sectionsResult.value.table,
      symbolTables,
      relocations: relocationsResult.value,
      ...(dynamicResult.value ? { dynamic: dynamicResult.value } : {}),
      notes: notesResult.value,
      versions,
    },
  };
}
