import { useEffect, useState } from 'react';
import { parseElf } from '../../core/elf';
import {
  errorMessage,
  getSample,
  loadArtifactBytes,
  loadManifest,
  type SampleArtifact,
  type SampleFamily,
  type SamplesManifest,
} from '../../data/samples';
import {
  buildRuntimeTimeline,
  extractGdTlsFacts,
  extractRuntimeFacts,
  type GdTlsFacts,
  type RuntimeElfInput,
  type RuntimeFacts,
  type RuntimeTimeline,
} from './runtimeModel';

export type RuntimeArtifactKey = 'runtime' | 'runtime_order' | 'runtime_tls' | 'libtls.so.1';

const RUNTIME_ARTIFACT_IDS: RuntimeArtifactKey[] = [
  'runtime',
  'runtime_order',
  'runtime_tls',
  'libtls.so.1',
];

export type RuntimeData = {
  manifest: SamplesManifest;
  sample: SampleFamily;
  inputs: Record<RuntimeArtifactKey, RuntimeElfInput>;
  artifacts: Record<RuntimeArtifactKey, SampleArtifact>;
  facts: Record<'runtime' | 'runtime_order', RuntimeFacts>;
  timelines: Record<'runtime' | 'runtime_order', RuntimeTimeline>;
  gd: GdTlsFacts;
};

export type RuntimeDataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: RuntimeData };

async function loadInput(artifact: SampleArtifact): Promise<RuntimeElfInput> {
  const bytes = await loadArtifactBytes(artifact.path);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(`解析 ${artifact.path} 失败：${parsed.error.message}`);
  return { id: artifact.id, path: artifact.path, elf: parsed.value, bytes };
}

export function useRuntimeData(): RuntimeDataState {
  const [state, setState] = useState<RuntimeDataState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const manifest = await loadManifest();
        const sample = getSample(manifest, 'runtime');
        if (!sample) throw new Error('manifest 缺少 runtime 样本家族');

        const artifacts = {} as Record<RuntimeArtifactKey, SampleArtifact>;
        for (const id of RUNTIME_ARTIFACT_IDS) {
          const artifact = sample.artifacts.find((candidate) => candidate.id === id);
          if (!artifact) throw new Error(`manifest 缺少产物 runtime/${id}`);
          artifacts[id] = artifact;
        }

        const inputsList = await Promise.all(
          RUNTIME_ARTIFACT_IDS.map(async (id) => [id, await loadInput(artifacts[id])] as const),
        );
        const inputs = Object.fromEntries(inputsList) as Record<RuntimeArtifactKey, RuntimeElfInput>;

        const stdoutOf = (id: RuntimeArtifactKey) => artifacts[id].run?.stdout ?? '';
        const runtimeFacts = extractRuntimeFacts(inputs.runtime);
        const orderFacts = extractRuntimeFacts(inputs.runtime_order);
        const timelines: Record<'runtime' | 'runtime_order', RuntimeTimeline> = {
          runtime: buildRuntimeTimeline(runtimeFacts, stdoutOf('runtime')),
          runtime_order: buildRuntimeTimeline(orderFacts, stdoutOf('runtime_order')),
        };
        const gd = extractGdTlsFacts(inputs['libtls.so.1'], inputs.runtime_tls, stdoutOf('runtime_tls'));

        const data: RuntimeData = {
          manifest,
          sample,
          inputs,
          artifacts,
          facts: { runtime: runtimeFacts, runtime_order: orderFacts },
          timelines,
          gd,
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
