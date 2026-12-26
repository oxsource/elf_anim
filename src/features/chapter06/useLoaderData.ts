import { useEffect, useState } from 'react';
import { parseElf, type ParsedElf } from '../../core/elf';
import {
  errorMessage,
  getSample,
  loadArtifactBytes,
  loadManifest,
  type SampleArtifact,
  type SamplesManifest,
} from '../../data/samples';
import {
  findEntrySymbol,
  parseEntryInstructions,
  readInterpString,
  type LoaderArtifact,
} from './loaderModel';

export type LoaderArtifactSpec = {
  id: string;
  path: string;
  label: string;
  artifact: SampleArtifact;
  elf: ParsedElf;
  /** Input consumed by the pure loader model. */
  loader: LoaderArtifact;
  command?: string;
};

export type LoaderData = {
  manifest: SamplesManifest;
  spec: LoaderArtifactSpec;
};

export type LoaderDataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: LoaderData };

const TINY_FLAT = {
  id: 'tiny_flat',
  sampleId: 'tiny',
  label: 'tiny_flat',
} as const;

async function loadTinyFlat(manifest: SamplesManifest): Promise<LoaderArtifactSpec> {
  const sample = getSample(manifest, TINY_FLAT.sampleId);
  if (!sample) throw new Error(`manifest 缺少 ${TINY_FLAT.sampleId} 样本家族`);
  const artifact = sample.artifacts.find((candidate) => candidate.id === TINY_FLAT.id);
  if (!artifact) throw new Error(`manifest 缺少产物 ${TINY_FLAT.id}`);

  const bytes = await loadArtifactBytes(artifact.path);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(`解析 ${artifact.path} 失败：${parsed.error.message}`);
  const elf = parsed.value;

  const interp = readInterpString(elf, bytes);
  const entrySymbol = findEntrySymbol(elf);
  const { first, next } = parseEntryInstructions(artifact.objdump?.disassembly, elf.header.entry);
  const loader: LoaderArtifact = {
    id: artifact.id,
    path: artifact.path,
    elf,
    bytes,
    ...(interp ? { interp } : {}),
    ...(entrySymbol ? { entrySymbol } : {}),
    ...(first ? { entryInstr: first } : {}),
    ...(next ? { nextInstr: next } : {}),
  };

  const command = sample.build.commands.find((candidate) =>
    candidate.includes(`-o public/samples/${artifact.path}`),
  );

  return {
    id: artifact.id,
    path: artifact.path,
    label: TINY_FLAT.label,
    artifact,
    elf,
    loader,
    ...(command ? { command } : {}),
  };
}

export function useLoaderData(): LoaderDataState {
  const [state, setState] = useState<LoaderDataState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const manifest = await loadManifest();
        const spec = await loadTinyFlat(manifest);
        if (!cancelled) setState({ status: 'ready', data: { manifest, spec } });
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
