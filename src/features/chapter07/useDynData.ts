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
  type SampleReadelfContexts,
} from '../../data/samples';
import type { DynElfInput } from './dynModel';

export type GreetArtifact = DynElfInput & {
  artifact: SampleArtifact;
  readelf?: SampleReadelfContexts;
};

export type DynData = {
  /** The single consumer used throughout chapter 7. */
  consumer: GreetArtifact;
  /** The single shared library depended on by the consumer. */
  library: GreetArtifact;
  /** Real ld.so run record for ./greet_lazy ELF. */
  run: SampleExperiment;
  greetMap: string;
  ldDebugExcerpt: string;
  binutilsVersion: string;
  libcVersion: string;
  buildCommands: string[];
};

export type DynDataState =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: DynData };

const CONSUMER_ID = 'greet_lazy';
const LIBRARY_ID = 'libgreet.so.1';
const RUN_EXPERIMENT_ID = 'search_greet_lazy_default_nopreload';

function findArtifact(sample: SampleFamily, id: string): SampleArtifact {
  const artifact = sample.artifacts.find((candidate) => candidate.id === id);
  if (!artifact) throw new Error(`greet 样本缺少产物：${id}`);
  return artifact;
}

async function loadArtifact(sample: SampleFamily, id: string): Promise<GreetArtifact> {
  const artifact = findArtifact(sample, id);
  const bytes = await loadArtifactBytes(artifact.path);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(`解析 ${artifact.path} 失败：${parsed.error.message}`);
  return {
    id: artifact.id,
    path: artifact.path,
    elf: parsed.value,
    bytes,
    artifact,
    ...(artifact.readelf ? { readelf: artifact.readelf } : {}),
  };
}

function selectBuildCommands(sample: SampleFamily): string[] {
  return sample.build.commands.filter(
    (command) =>
      command.includes('-o public/samples/greet/libgreet.so.1') ||
      command.includes('ln -sf libgreet.so.1 public/samples/greet/libgreet.so') ||
      command.includes('-o public/samples/greet/greet_lazy') ||
      command.includes('rm public/samples/greet/libgreet.so'),
  );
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
        const run = sample.experiments?.find((experiment) => experiment.id === RUN_EXPERIMENT_ID);
        if (!run) throw new Error(`greet 样本缺少真实运行记录：${RUN_EXPERIMENT_ID}`);

        const [consumer, library, greetMap, ldDebugExcerpt] = await Promise.all([
          loadArtifact(sample, CONSUMER_ID),
          loadArtifact(sample, LIBRARY_ID),
          loadArtifactText('src/greet/greet.map'),
          loadArtifactText('greet/ld_debug_bindings.txt'),
        ]);

        const data: DynData = {
          consumer,
          library,
          run,
          greetMap,
          ldDebugExcerpt,
          binutilsVersion: manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42',
          libcVersion: manifest.baseline.tools.libc6 ?? manifest.baseline.tools.glibc ?? '2.39',
          buildCommands: selectBuildCommands(sample),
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
