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
  type SampleScenario,
  type SamplesManifest,
} from '../../data/samples';
import {
  linkObjectFromElf,
  type ArchiveInput,
  type LayoutInputItem,
  type LinkObjectInput,
} from './linkerModel';

export type ParsedSampleArtifact = {
  artifact: SampleArtifact;
  bytes: Uint8Array;
  elf: ParsedElf;
  layoutItem: LayoutInputItem;
};

export type CalcLinkData = {
  manifest: SamplesManifest;
  sample: SampleFamily;
  objects: Record<string, ParsedSampleArtifact>;
  archive: {
    artifact: SampleArtifact;
    members: string[];
    input: ArchiveInput;
  };
  finals: {
    calc: ParsedSampleArtifact;
    calcWeak: ParsedSampleArtifact;
    calcStrong: ParsedSampleArtifact;
    calcWhole: ParsedSampleArtifact;
  };
  mapText: string;
  /** Real calc source files keyed by `src/calc/...` path. */
  sources: Record<string, string>;
  scenarios: Record<string, SampleScenario>;
  objectIds: string[];
};

export type CalcLinkDataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: CalcLinkData };

const OBJECT_IDS = [
  'start.o',
  'main.o',
  'add.o',
  'mul.o',
  'log.o',
  'pick_main.o',
  'weak.o',
  'strong.o',
  'strong2.o',
] as const;

const FINAL_IDS = ['calc', 'calc_weak', 'calc_strong', 'calc_whole'] as const;

function findArtifact(sample: SampleFamily, id: string): SampleArtifact {
  const artifact = sample.artifacts.find((candidate) => candidate.id === id);
  if (!artifact) throw new Error(`calc 样本缺少产物：calc/${id}`);
  return artifact;
}

async function parseSampleArtifact(
  sample: SampleFamily,
  id: string,
): Promise<ParsedSampleArtifact> {
  const artifact = findArtifact(sample, id);
  const bytes = await loadArtifactBytes(artifact.path);
  const parsed = parseElf(bytes);
  if (!parsed.ok) {
    throw new Error(`解析 ${artifact.path} 失败：${parsed.error.message}`);
  }
  const object: LinkObjectInput = linkObjectFromElf(parsed.value, id, artifact.path);
  return { artifact, bytes, elf: parsed.value, layoutItem: { object, elf: parsed.value, bytes } };
}

export function useCalcLinkData(): CalcLinkDataState {
  const [state, setState] = useState<CalcLinkDataState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const manifest = await loadManifest();
        const sample = getSample(manifest, 'calc');
        if (!sample) throw new Error('没有找到 calc 样本');
        const archiveArtifact = findArtifact(sample, 'libcalc.a');
        if (!archiveArtifact.archive) throw new Error('libcalc.a 缺少归档元数据');

        const objectEntries = await Promise.all(
          OBJECT_IDS.map(async (id) => [id, await parseSampleArtifact(sample, id)] as const),
        );
        const finalEntries = await Promise.all(
          FINAL_IDS.map(async (id) => [id, await parseSampleArtifact(sample, id)] as const),
        );
        const mapText = await loadArtifactText(findArtifact(sample, 'calc.map').path);
        const sourcePaths = sample.sources
          .map((source) => source.path)
          .filter((sourcePath) => sourcePath.endsWith('.c') || sourcePath.endsWith('.S'));
        const sourceEntries = await Promise.all(
          sourcePaths.map(async (sourcePath) => [sourcePath, await loadArtifactText(sourcePath)] as const),
        );
        const sources: Record<string, string> = {};
        for (const [sourcePath, text] of sourceEntries) sources[sourcePath] = text;

        const objects: Record<string, ParsedSampleArtifact> = {};
        for (const [id, parsed] of objectEntries) objects[id] = parsed;
        const finals = {
          calc: finalEntries.find(([id]) => id === 'calc')![1],
          calcWeak: finalEntries.find(([id]) => id === 'calc_weak')![1],
          calcStrong: finalEntries.find(([id]) => id === 'calc_strong')![1],
          calcWhole: finalEntries.find(([id]) => id === 'calc_whole')![1],
        };

        const members = archiveArtifact.archive.members
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);
        const memberInputs = members.map((member) => {
          const parsed = objects[member];
          if (!parsed) throw new Error(`libcalc.a 成员 ${member} 缺少独立解析产物`);
          return parsed.layoutItem.object;
        });

        const archive: CalcLinkData['archive'] = {
          artifact: archiveArtifact,
          members,
          input: {
            id: archiveArtifact.id,
            path: archiveArtifact.path,
            members: memberInputs,
          },
        };

        const scenarios: Record<string, SampleScenario> = {};
        for (const scenario of sample.scenarios ?? []) scenarios[scenario.id] = scenario;

        const data: CalcLinkData = {
          manifest,
          sample,
          objects,
          archive,
          finals,
          mapText,
          sources,
          scenarios,
          objectIds: [...OBJECT_IDS],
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
