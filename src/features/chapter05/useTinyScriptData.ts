import { useEffect, useState } from 'react';
import { parseElf, type ParsedElf } from '../../core/elf';
import {
  errorMessage,
  getSample,
  loadArtifactBytes,
  loadArtifactText,
  loadManifest,
  loadSourceText,
  type SampleArtifact,
  type SampleFamily,
  type SampleReadelfContexts,
  type SampleScenario,
  type SamplesManifest,
} from '../../data/samples';
import {
  extractTinyInput,
  type RealProgramHeaderFact,
  type RealSectionFact,
  type RealTinyFacts,
  type TinyInputSection,
} from './sandboxModel';

export type TinyRealArtifact = {
  artifact: SampleArtifact;
  bytes: Uint8Array;
  elf: ParsedElf;
  facts: RealTinyFacts;
  readelf: SampleReadelfContexts;
};

export type TinyPresetId = 'default' | 'flat' | 'lma' | 'merge';

export type TinyScriptData = {
  manifest: SamplesManifest;
  sample: SampleFamily;
  tinyObj: { artifact: SampleArtifact; elf: ParsedElf; bytes: Uint8Array };
  input: TinyInputSection[];
  reals: Record<TinyPresetId, TinyRealArtifact>;
  scripts: Record<'flat' | 'lma' | 'merge' | 'overflow', string>;
  /** Real tiny.S source text, mapped to sections in the overview and walkthrough. */
  sourceText: string;
  /** Real greet.map, shown only to contrast version scripts with linker control scripts. */
  versionScript?: string;
  overflowScenario?: SampleScenario;
  commands: Partial<Record<'default' | 'flat' | 'lma' | 'merge' | 'overflow', string>>;
};

export type TinyScriptDataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: TinyScriptData };

function findArtifact(sample: SampleFamily, id: string): SampleArtifact {
  const artifact = sample.artifacts.find((candidate) => candidate.id === id);
  if (!artifact) throw new Error(`tiny 样本缺少产物：${id}`);
  return artifact;
}

async function loadRealArtifact(sample: SampleFamily, id: string): Promise<TinyRealArtifact> {
  const artifact = findArtifact(sample, id);
  const bytes = await loadArtifactBytes(artifact.path);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(`解析 ${artifact.path} 失败：${parsed.error.message}`);
  const rawFacts = artifact.facts as
    | { programHeaders?: RealProgramHeaderFact[]; sections?: RealSectionFact[] }
    | undefined;
  if (!rawFacts?.programHeaders || !rawFacts.sections || !artifact.readelf) {
    throw new Error(`${artifact.path} 缺少 readelf 记录`);
  }
  return {
    artifact,
    bytes,
    elf: parsed.value,
    facts: { programHeaders: rawFacts.programHeaders, sections: rawFacts.sections },
    readelf: artifact.readelf,
  };
}

export function useTinyScriptData(): TinyScriptDataState {
  const [state, setState] = useState<TinyScriptDataState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const manifest = await loadManifest();
        const sample = getSample(manifest, 'tiny');
        if (!sample) throw new Error('没有找到 tiny 样本');
        const objArtifact = findArtifact(sample, 'tiny.o');
        const objBytes = await loadArtifactBytes(objArtifact.path);
        const objParsed = parseElf(objBytes);
        if (!objParsed.ok) throw new Error(`解析 tiny.o 失败：${objParsed.error.message}`);

        const [defaultArtifact, flatArtifact, lmaArtifact, mergeArtifact, scriptFlat, scriptLma, scriptMerge, scriptOverflow, sourceText, versionScript] =
          await Promise.all([
            loadRealArtifact(sample, 'tiny_default'),
            loadRealArtifact(sample, 'tiny_flat'),
            loadRealArtifact(sample, 'tiny_lma'),
            loadRealArtifact(sample, 'tiny_merge'),
            loadArtifactText('src/tiny/link_flat.ld'),
            loadArtifactText('src/tiny/link_lma.ld'),
            loadArtifactText('src/tiny/link_merge.ld'),
            loadArtifactText('src/tiny/link_overflow.ld'),
            loadSourceText('src/tiny/tiny.S'),
            loadArtifactText('src/greet/greet.map').catch(() => undefined),
          ]);

        const commands: TinyScriptData['commands'] = {};
        const findCommand = (needle: string) =>
          sample.build.commands.find((command) => command.includes(needle));
        commands.default = findCommand('-o public/samples/tiny/tiny_default');
        commands.flat = findCommand('link_flat.ld');
        commands.lma = findCommand('link_lma.ld');
        commands.merge = findCommand('link_merge.ld');
        const overflowScenario = sample.scenarios?.find((scenario) => scenario.id === 'overflow');
        commands.overflow = overflowScenario?.command;

        const data: TinyScriptData = {
          manifest,
          sample,
          tinyObj: { artifact: objArtifact, elf: objParsed.value, bytes: objBytes },
          input: extractTinyInput(objParsed.value),
          reals: {
            default: defaultArtifact,
            flat: flatArtifact,
            lma: lmaArtifact,
            merge: mergeArtifact,
          },
          scripts: {
            flat: scriptFlat,
            lma: scriptLma,
            merge: scriptMerge,
            overflow: scriptOverflow,
          },
          sourceText,
          ...(versionScript ? { versionScript } : {}),
          overflowScenario,
          commands,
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
