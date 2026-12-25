import { useEffect, useState } from 'react';
import { parseElf } from '../../core/elf';
import {
  errorMessage,
  findArtifact,
  loadArtifactBytes,
  loadManifest,
  loadSourceText,
  type SampleArtifact,
  type SamplesManifest,
} from '../../data/samples';
import {
  buildCapstoneTimeline,
  type CapstoneElfInput,
  type CapstoneTimeline,
} from './capstoneModel';

export type CapstoneData = {
  manifest: SamplesManifest;
  artifacts: { helloPie: SampleArtifact; helloO: SampleArtifact; tinyFlat: SampleArtifact };
  timeline: CapstoneTimeline;
  elfCount: number;
};

export type CapstoneDataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: CapstoneData };

async function loadElf(path: string): Promise<CapstoneElfInput> {
  const manifestBytes = await loadArtifactBytes(path);
  const parsed = parseElf(manifestBytes);
  if (!parsed.ok) throw new Error(`解析 ${path} 失败：${parsed.error.message}`);
  const id = path.split('/').at(-1) ?? path;
  return { id, path, bytes: manifestBytes, elf: parsed.value };
}

export function useCapstoneData(): CapstoneDataState {
  const [state, setState] = useState<CapstoneDataState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const manifest = await loadManifest();
        const helloPieFound = findArtifact(manifest, 'hello/hello_pie');
        const helloOFound = findArtifact(manifest, 'hello/hello.o');
        const tinyFound = findArtifact(manifest, 'tiny/tiny_flat');
        if (!helloPieFound) throw new Error('manifest 缺少 hello/hello_pie');
        if (!helloOFound) throw new Error('manifest 缺少 hello/hello.o');
        if (!tinyFound) throw new Error('manifest 缺少 tiny/tiny_flat');

        const [helloPie, helloO, tinyFlat, sourceText, pipelineI, pipelineAsm, linkScript] =
          await Promise.all([
            loadElf('hello/hello_pie'),
            loadElf('hello/hello.o'),
            loadElf('tiny/tiny_flat'),
            loadSourceText('src/hello/hello.c'),
            loadSourceText('pipeline/pipeline.i'),
            loadSourceText('pipeline/pipeline_O0.s'),
            loadSourceText('src/tiny/link_flat.ld'),
          ]);

        const helloRun = {
          stdout: helloPieFound.artifact.run?.stdout ?? 'Hello from ELF!\n',
          exitCode: helloPieFound.artifact.run?.exitCode ?? 0,
        };
        const timeline = buildCapstoneTimeline({
          sourceText,
          pipelineI,
          pipelineAsm,
          linkScript,
          helloPie: { ...helloPie, run: helloRun },
          helloO,
          tinyFlat,
          helloRun,
        });
        const elfCount = manifest.samples.reduce(
          (sum, sample) => sum + sample.artifacts.filter((artifact) => artifact.facts !== undefined).length,
          0,
        );

        if (!cancelled) {
          setState({
            status: 'ready',
            data: {
              manifest,
              artifacts: {
                helloPie: helloPieFound.artifact,
                helloO: helloOFound.artifact,
                tinyFlat: tinyFound.artifact,
              },
              timeline,
              elfCount,
            },
          });
        }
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
