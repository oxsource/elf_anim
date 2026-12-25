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
  blurb: string;
  artifact: SampleArtifact;
  elf: ParsedElf;
  bytes: Uint8Array;
  /** Input consumed by the pure loader model. */
  loader: LoaderArtifact;
  command?: string;
  readelfHeader?: string;
  readelfProgramHeaders?: string;
  readelfSections?: string;
};

export type LoaderData = {
  manifest: SamplesManifest;
  specs: LoaderArtifactSpec[];
  defaultId: string;
};

export type LoaderDataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: LoaderData };

type SpecDefinition = {
  id: string;
  sampleId: string;
  label: string;
  blurb: string;
};

const SPEC_DEFINITIONS: SpecDefinition[] = [
  {
    id: 'tiny_flat',
    sampleId: 'tiny',
    label: 'tiny_flat',
    blurb: '静态 ET_EXEC · 3 LOAD',
  },
  {
    id: 'tiny_merge',
    sampleId: 'tiny',
    label: 'tiny_merge',
    blurb: '静态 ET_EXEC · 1 个 RWX LOAD',
  },
  {
    id: 'hello_pie',
    sampleId: 'hello',
    label: 'hello_pie',
    blurb: '动态 PIE · ET_DYN + PT_INTERP',
  },
  {
    id: 'hello_nopie',
    sampleId: 'hello',
    label: 'hello_nopie',
    blurb: '动态 no-PIE · 固定 0x400000',
  },
  {
    id: 'greet',
    sampleId: 'greet',
    label: 'greet',
    blurb: 'glibc PIE + 版本脚本',
  },
];

async function loadSpec(
  manifest: SamplesManifest,
  definition: SpecDefinition,
): Promise<LoaderArtifactSpec> {
  const sample = getSample(manifest, definition.sampleId);
  if (!sample) throw new Error(`manifest 缺少 ${definition.sampleId} 样本家族`);
  const artifact = sample.artifacts.find((candidate) => candidate.id === definition.id);
  if (!artifact) throw new Error(`manifest 缺少产物 ${definition.id}`);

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
    label: definition.label,
    blurb: definition.blurb,
    artifact,
    elf,
    bytes,
    loader,
    ...(command ? { command } : {}),
    ...(artifact.readelf?.header ? { readelfHeader: artifact.readelf.header } : {}),
    ...(artifact.readelf?.programHeaders
      ? { readelfProgramHeaders: artifact.readelf.programHeaders }
      : {}),
    ...(artifact.readelf?.sections ? { readelfSections: artifact.readelf.sections } : {}),
  };
}

export function useLoaderData(): LoaderDataState {
  const [state, setState] = useState<LoaderDataState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const manifest = await loadManifest();
        const specs = await Promise.all(
          SPEC_DEFINITIONS.map((definition) => loadSpec(manifest, definition)),
        );
        const data: LoaderData = { manifest, specs, defaultId: 'tiny_flat' };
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
