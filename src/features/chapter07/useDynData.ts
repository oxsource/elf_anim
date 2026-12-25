import { useEffect, useState } from 'react';
import { parseElf } from '../../core/elf';
import {
  errorMessage,
  getSample,
  loadArtifactBytes,
  loadArtifactText,
  loadManifest,
  type SampleArtifact,
  type SampleExperiment,
  type SampleFamily,
  type SamplesManifest,
} from '../../data/samples';
import { extractDynExports, type DynElfInput, type ExportInfo } from './dynModel';

export type DynArtifactKey =
  | 'libgreet.so.1'
  | 'greet'
  | 'greet_lazy'
  | 'greet_norelro'
  | 'greet_nopie'
  | 'greet_rpath'
  | 'greet_badrunpath'
  | 'greet_nosoname'
  | 'libgreet_nosoname.so'
  | 'libgreet_preload.so'
  | 'alt_good/libgreet.so.1'
  | 'alt_badver/libgreet.so.1'
  | 'alt_unversioned/libgreet.so.1'
  | 'greet_dlopen'
  | 'ifunc_demo';

export const DYN_ARTIFACT_IDS: DynArtifactKey[] = [
  'libgreet.so.1',
  'greet',
  'greet_lazy',
  'greet_norelro',
  'greet_nopie',
  'greet_rpath',
  'greet_badrunpath',
  'greet_nosoname',
  'libgreet_nosoname.so',
  'libgreet_preload.so',
  'alt_good/libgreet.so.1',
  'alt_badver/libgreet.so.1',
  'alt_unversioned/libgreet.so.1',
  'greet_dlopen',
  'ifunc_demo',
];

export type DynData = {
  manifest: SamplesManifest;
  sample: SampleFamily;
  inputs: Record<string, DynElfInput>;
  artifacts: Record<string, SampleArtifact>;
  experiments: SampleExperiment[];
  ldDebugExcerpt: string;
  greetMap: string;
  greetV2Map: string;
  libExports: Record<string, ExportInfo>;
  binutilsVersion: string;
  libcVersion: string;
};

export type DynDataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: DynData };

async function loadInput(artifact: SampleArtifact): Promise<DynElfInput> {
  const bytes = await loadArtifactBytes(artifact.path);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(`解析 ${artifact.path} 失败：${parsed.error.message}`);
  return { id: artifact.id, path: artifact.path, elf: parsed.value, bytes };
}

export function useDynData(): DynDataState {
  const [state, setState] = useState<DynDataState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const manifest = await loadManifest();
        const sample = getSample(manifest, 'greet');
        if (!sample) throw new Error('manifest 缺少 greet 样本家族');

        const artifacts: Record<string, SampleArtifact> = {};
        for (const id of DYN_ARTIFACT_IDS) {
          const artifact = sample.artifacts.find((candidate) => candidate.id === id);
          if (!artifact) throw new Error(`manifest 缺少产物 greet/${id}`);
          artifacts[id] = artifact;
        }

        const inputsList = await Promise.all(
          DYN_ARTIFACT_IDS.map(async (id) => [id, await loadInput(artifacts[id])] as const),
        );
        const inputs: Record<string, DynElfInput> = Object.fromEntries(inputsList);
        const libExports = extractDynExports(inputs['libgreet.so.1'].elf);

        const [ldDebugExcerpt, greetMap, greetV2Map] = await Promise.all([
          loadArtifactText('greet/ld_debug_bindings.txt'),
          loadArtifactText('src/greet/greet.map'),
          loadArtifactText('src/greet/greet_v2.map'),
        ]);

        const data: DynData = {
          manifest,
          sample,
          inputs,
          artifacts,
          experiments: sample.experiments ?? [],
          ldDebugExcerpt,
          greetMap,
          greetV2Map,
          libExports,
          binutilsVersion: manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '—',
          libcVersion: manifest.baseline.tools.libc6 ?? manifest.baseline.tools.glibc ?? '—',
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
