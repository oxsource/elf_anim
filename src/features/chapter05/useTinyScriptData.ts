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

export type TinyScriptData = {
  manifest: SamplesManifest;
  sample: SampleFamily;
  tinyObj: { artifact: SampleArtifact; elf: ParsedElf; bytes: Uint8Array };
  input: TinyInputSection[];
  /** The one real output ELF used throughout the chapter. */
  flat: TinyRealArtifact;
  /** The one real linker control script: src/tiny/link_flat.ld. */
  script: string;
  /** Real tiny.S source text, mapped to sections in 03 Source to ELF. */
  sourceText: string;
  /** Real greet.map, used only to contrast version scripts with linker control scripts. */
  versionScript?: string;
  command?: string;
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
    { programHeaders?: RealProgramHeaderFact[]; sections?: RealSectionFact[] } | undefined;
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

        const [flat, script, sourceText, versionScript] = await Promise.all([
          loadRealArtifact(sample, 'tiny_flat'),
          loadArtifactText('src/tiny/link_flat.ld'),
          loadSourceText('src/tiny/tiny.S'),
          loadArtifactText('src/greet/greet.map').catch(() => undefined),
        ]);
        const command = sample.build.commands.find((candidate) =>
          candidate.includes('link_flat.ld'),
        );

        const data: TinyScriptData = {
          manifest,
          sample,
          tinyObj: { artifact: objArtifact, elf: objParsed.value, bytes: objBytes },
          input: extractTinyInput(objParsed.value),
          flat,
          script,
          sourceText,
          ...(versionScript ? { versionScript } : {}),
          ...(command ? { command } : {}),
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
