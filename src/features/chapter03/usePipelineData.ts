import { useEffect, useState } from 'react';
import { parseElf, type ParsedElf } from '../../core/elf';
import {
  errorMessage,
  getSample,
  loadArtifactBytes,
  loadArtifactText,
  loadManifest,
  type SampleArtifact,
  type SampleFamily,
  type SamplesManifest,
} from '../../data/samples';
import {
  buildPipelineStats,
  pairAssemblyAndDisassembly,
  parseAssembly,
  parseObjdump,
  type InstructionPair,
  type ParsedAssembly,
  type ParsedObjdump,
  type PipelineStats,
} from './pipelineModel';

export type PipelineOpt = 'O0' | 'O2';

export type PipelineObjectData = {
  opt: PipelineOpt;
  artifact: SampleArtifact;
  bytes: Uint8Array;
  elf: ParsedElf;
  assembly: ParsedAssembly;
  disasm: ParsedObjdump;
  stats: PipelineStats;
  pairs: InstructionPair[];
};

export type PipelineData = {
  manifest: SamplesManifest;
  sample: SampleFamily;
  sourceText: string;
  sourcePath: string;
  preprocessedText: string;
  preprocessedArtifact: SampleArtifact;
  objects: Record<PipelineOpt, PipelineObjectData>;
};

export type PipelineDataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: PipelineData };

function requireArtifact(sample: SampleFamily, path: string): SampleArtifact {
  const artifact = sample.artifacts.find((candidate) => candidate.path === path);
  if (!artifact) throw new Error(`pipeline 样本缺少产物：${path}`);
  return artifact;
}

export function usePipelineData(): PipelineDataState {
  const [state, setState] = useState<PipelineDataState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const manifest = await loadManifest();
        const sample = getSample(manifest, 'pipeline');
        if (!sample) throw new Error('manifest 中没有 pipeline 样本');
        const source = sample.sources.find((item) => item.path.endsWith('pipeline.c'));
        if (!source) throw new Error('pipeline 样本缺少 pipeline.c 源文件');

        const preprocessedArtifact = requireArtifact(sample, 'pipeline/pipeline.i');
        const optArtifacts = {
          O0: requireArtifact(sample, 'pipeline/pipeline_O0.o'),
          O2: requireArtifact(sample, 'pipeline/pipeline_O2.o'),
        } as const;
        const asmArtifacts = {
          O0: requireArtifact(sample, 'pipeline/pipeline_O0.s'),
          O2: requireArtifact(sample, 'pipeline/pipeline_O2.s'),
        } as const;

        const [
          sourceText,
          preprocessedText,
          asmO0,
          asmO2,
          bytesO0,
          bytesO2,
        ] = await Promise.all([
          loadArtifactText(source.path),
          loadArtifactText(preprocessedArtifact.path),
          loadArtifactText(asmArtifacts.O0.path),
          loadArtifactText(asmArtifacts.O2.path),
          loadArtifactBytes(optArtifacts.O0.path),
          loadArtifactBytes(optArtifacts.O2.path),
        ]);

        const buildObject = (
          opt: PipelineOpt,
          artifact: SampleArtifact,
          bytes: Uint8Array,
          asmText: string,
        ): PipelineObjectData => {
          const parsed = parseElf(bytes);
          if (!parsed.ok) {
            throw new Error(`解析 ${artifact.path} 失败：${parsed.error.message}`);
          }
          if (!artifact.objdump) {
            throw new Error(`manifest 中 ${artifact.path} 缺少 objdump 反汇编`);
          }
          const assembly = parseAssembly(asmText);
          const disasm = parseObjdump(artifact.objdump.disassembly);
          return {
            opt,
            artifact,
            bytes,
            elf: parsed.value,
            assembly,
            disasm,
            stats: buildPipelineStats(parsed.value, disasm),
            pairs: pairAssemblyAndDisassembly(assembly, disasm),
          };
        };

        const data: PipelineData = {
          manifest,
          sample,
          sourceText,
          sourcePath: source.path,
          preprocessedText,
          preprocessedArtifact,
          objects: {
            O0: buildObject('O0', optArtifacts.O0, bytesO0, asmO0),
            O2: buildObject('O2', optArtifacts.O2, bytesO2, asmO2),
          },
        };

        if (!cancelled) setState({ status: 'ready', data });
      } catch (error) {
        if (!cancelled) setState({ status: 'error', message: errorMessage(error) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
