// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import {
  buildPipelineStats,
  mapSourceToPreprocessed,
  pairAssemblyAndDisassembly,
  parseAssembly,
  parseObjdump,
  parsePreprocessed,
} from './pipelineModel';

const ROOT = path.resolve(process.cwd(), 'public/samples');
const read = (relative: string) => readFileSync(path.join(ROOT, relative), 'utf8');
const readBytes = (relative: string) => new Uint8Array(readFileSync(path.join(ROOT, relative)));

function loadPipeline(opt: 'O0' | 'O2') {
  const asmText = read(`pipeline/pipeline_${opt}.s`);
  const bytes = readBytes(`pipeline/pipeline_${opt}.o`);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const manifest = JSON.parse(read('manifest.json')) as {
    samples: Array<{ id: string; artifacts: Array<{ id: string; objdump?: { disassembly: string } }> }>;
  };
  const artifact = manifest.samples
    .find((sample) => sample.id === 'pipeline')
    ?.artifacts.find((item) => item.id === `pipeline_${opt}.o`);
  if (!artifact?.objdump) throw new Error('missing objdump');
  const assembly = parseAssembly(asmText);
  const disasm = parseObjdump(artifact.objdump.disassembly);
  return { assembly, disasm, elf: parsed.value };
}

describe('pipelineModel · real GCC artifacts', () => {
  it('maps C lines to preprocessed lines and detects macro expansion', () => {
    const source = read('src/pipeline/pipeline.c');
    const preprocessed = parsePreprocessed(read('pipeline/pipeline.i'));
    const mapping = mapSourceToPreprocessed(source, preprocessed, 'pipeline.c');

    expect(mapping).toHaveLength(source.trimEnd().split('\n').length);
    const expanded = mapping.filter((line) => line.classification === 'expanded');
    expect(expanded.map((line) => line.lineNumber)).toEqual([20]);
    expect(expanded[0].sourceText).toContain('SCALE + BONUS');
    expect(expanded[0].preprocessedText.trim()).toBe('return value * 3 + 5;');

    const macroLine = mapping.find((line) => line.lineNumber === 1);
    expect(macroLine?.classification).toBe('directive');
    expect(macroLine?.preprocessedText.trim()).toBe('');

    const unchanged = mapping.find((line) => line.lineNumber === 19);
    expect(unchanged?.classification).toBe('same');
  });

  it('pairs every visible .s instruction with its .o machine instruction for -O0 and -O2', () => {
    for (const opt of ['O0', 'O2'] as const) {
      const { assembly, disasm } = loadPipeline(opt);
      const pairs = pairAssemblyAndDisassembly(assembly, disasm);
      const asmInstructions = assembly.lines.filter(
        (line) => line.kind === 'instruction' && !line.inDebugSection,
      );
      expect(pairs).toHaveLength(asmInstructions.length);
      expect(pairs).toHaveLength(disasm.instructions.length);
      for (const pair of pairs) {
        const asmLine = assembly.lines.find((line) => line.lineNumber === pair.asmLineNumber);
        const instruction = disasm.instructions[pair.disasmIndex];
        expect(asmLine?.mnemonic).toBe(instruction.mnemonic);
      }
    }
  });

  it('parses real objdump bytes and relocations', () => {
    const { disasm } = loadPipeline('O0');
    const withReloc = disasm.instructions.filter((instruction) => instruction.relocations.length > 0);
    expect(withReloc).toHaveLength(2);
    expect(withReloc[0].relocations[0]).toMatchObject({
      type: 'R_X86_64_PC32',
      symbol: 'global_seed',
      addend: -4,
    });
    expect(withReloc[1].relocations[0]).toMatchObject({
      type: 'R_X86_64_PLT32',
      symbol: 'compute',
      addend: -4,
    });
    expect(withReloc[1].bytes).toEqual(['e8', '00', '00', '00', '00']);
  });

  it('computes -O0 vs -O2 facts from real ELF + objdump data', () => {
    const o0 = loadPipeline('O0');
    const o2 = loadPipeline('O2');
    const stats0 = buildPipelineStats(o0.elf, o0.disasm);
    const stats2 = buildPipelineStats(o2.elf, o2.disasm);

    expect(stats0.functionSymbols.map((fn) => fn.name)).toEqual(['helper', 'compute', 'main']);
    expect(stats2.functionSymbols.map((fn) => fn.name)).toEqual(['compute', 'main']);
    expect(stats0.relocationTypes).toEqual(['R_X86_64_PC32', 'R_X86_64_PLT32']);
    expect(stats2.relocationTypes).toEqual(['R_X86_64_PC32']);
    expect(stats0.relocationDetails.map((entry) => [entry.typeName, entry.symbolName])).toEqual([
      ['R_X86_64_PC32', 'global_seed'],
      ['R_X86_64_PLT32', 'compute'],
    ]);
    expect(stats2.relocationDetails.map((entry) => [entry.typeName, entry.symbolName])).toEqual([
      ['R_X86_64_PC32', 'global_seed'],
      ['R_X86_64_PC32', 'global_seed'],
    ]);
    expect(stats0.textSectionSizes).toEqual([{ name: '.text', size: 148 }]);
    expect(stats2.textSectionSizes).toEqual([
      { name: '.text', size: 28 },
      { name: '.text.startup', size: 14 },
    ]);
    expect(stats2.inlinedContexts).toEqual(expect.arrayContaining(['helper', 'compute']));
    expect(stats2.instructionCount).toBeLessThan(stats0.instructionCount);
    expect(stats2.textSectionNames).toEqual(['.text', '.text.startup']);
    expect(stats0.textSectionNames).toEqual(['.text']);
  });
});
