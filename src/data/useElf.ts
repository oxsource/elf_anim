import { useEffect, useState } from 'react';
import { parseElf, type ParsedElf } from '../core/elf';
import {
  errorMessage,
  findArtifact,
  loadArtifactBytes,
  loadManifest,
  type SampleArtifact,
  type SampleFamily,
  type SamplesManifest,
} from './samples';

export type ElfArtifactState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      manifest: SamplesManifest;
      sample: SampleFamily;
      artifact: SampleArtifact;
      bytes: Uint8Array;
      elf: ParsedElf;
    };

export function useElfArtifact(path: string | null): ElfArtifactState {
  const [state, setState] = useState<ElfArtifactState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    if (!path) {
      setState({ status: 'error', message: '没有选择 ELF 样本' });
      return () => {
        cancelled = true;
      };
    }
    setState({ status: 'loading' });
    (async () => {
      try {
        const manifest = await loadManifest();
        const found = findArtifact(manifest, path);
        if (!found || !found.artifact.readelf) {
          throw new Error(`清单中没有可解析的 ELF 样本：${path}`);
        }
        const bytes = await loadArtifactBytes(path);
        const parsed = parseElf(bytes);
        if (!parsed.ok) {
          throw new Error(`ELF 解析失败：${parsed.error.message}`);
        }
        if (!cancelled) {
          setState({
            status: 'ready',
            manifest,
            sample: found.sample,
            artifact: found.artifact,
            bytes,
            elf: parsed.value,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setState({ status: 'error', message: errorMessage(error) });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path]);

  return state;
}

export type ManifestState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; manifest: SamplesManifest };

export function useSamplesManifest(): ManifestState {
  const [state, setState] = useState<ManifestState>({ status: 'loading' });
  useEffect(() => {
    let cancelled = false;
    loadManifest()
      .then((manifest) => {
        if (!cancelled) setState({ status: 'ready', manifest });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: 'error', message: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}
