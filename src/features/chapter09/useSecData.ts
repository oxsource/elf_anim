import { useEffect, useState } from 'react';
import { parseElf } from '../../core/elf';
import {
  errorMessage,
  getSample,
  loadArtifactBytes,
  loadManifest,
  type SampleArtifact,
  type SamplesManifest,
} from '../../data/samples';
import {
  analyzeHardening,
  buildFamilyCards,
  buildStripLab,
  type FamilyCard,
  type HardeningReport,
  type SecElf,
  type StripLabModel,
} from './secModel';

export type SecArtifactKey =
  | 'hello_pie'
  | 'hello_nopie'
  | 'hello.o'
  | 'tiny_flat'
  | 'tiny_merge'
  | 'libgreet.so.1'
  | 'greet'
  | 'greet_lazy'
  | 'greet_norelro'
  | 'greet_nopie'
  | 'greet_hardened'
  | 'ifunc_demo'
  | 'runtime'
  | 'runtime_stripped'
  | 'runtime_debuglink'
  | 'runtime.debug';

const ARTIFACT_SOURCES: Array<{ sampleId: string; artifactId: SecArtifactKey }> = [
  { sampleId: 'hello', artifactId: 'hello_pie' },
  { sampleId: 'hello', artifactId: 'hello_nopie' },
  { sampleId: 'hello', artifactId: 'hello.o' },
  { sampleId: 'tiny', artifactId: 'tiny_flat' },
  { sampleId: 'tiny', artifactId: 'tiny_merge' },
  { sampleId: 'greet', artifactId: 'libgreet.so.1' },
  { sampleId: 'greet', artifactId: 'greet' },
  { sampleId: 'greet', artifactId: 'greet_lazy' },
  { sampleId: 'greet', artifactId: 'greet_norelro' },
  { sampleId: 'greet', artifactId: 'greet_nopie' },
  { sampleId: 'greet', artifactId: 'greet_hardened' },
  { sampleId: 'greet', artifactId: 'ifunc_demo' },
  { sampleId: 'runtime', artifactId: 'runtime' },
  { sampleId: 'runtime', artifactId: 'runtime_stripped' },
  { sampleId: 'runtime', artifactId: 'runtime_debuglink' },
  { sampleId: 'runtime', artifactId: 'runtime.debug' },
];

const HARDENING_ORDER: Array<{ id: SecArtifactKey; label: string; blurb: string }> = [
  { id: 'greet_lazy', label: 'greet_lazy', blurb: 'PIE · partial RELRO · lazy' },
  { id: 'greet', label: 'greet', blurb: 'PIE · full RELRO · BIND_NOW' },
  { id: 'greet_norelro', label: 'greet_norelro', blurb: 'PIE · 无 RELRO · lazy' },
  { id: 'greet_nopie', label: 'greet_nopie', blurb: 'no-PIE ET_EXEC · full RELRO' },
  { id: 'greet_hardened', label: 'greet_hardened', blurb: '-O2 + FORTIFY + stack-protector-all' },
  { id: 'libgreet.so.1', label: 'libgreet.so.1', blurb: '共享库 · full RELRO' },
  { id: 'ifunc_demo', label: 'ifunc_demo', blurb: 'PIE · full RELRO · IFUNC' },
  { id: 'tiny_merge', label: 'tiny_merge', blurb: '静态 ET_EXEC · RWX PT_LOAD' },
  { id: 'tiny_flat', label: 'tiny_flat', blurb: '静态 ET_EXEC · 无 PT_GNU_STACK' },
];

const STRIP_ORDER: Array<{ id: SecArtifactKey; label: string }> = [
  { id: 'runtime', label: 'runtime（未剥离，-g）' },
  { id: 'runtime_stripped', label: 'runtime_stripped（strip --strip-all）' },
  { id: 'runtime_debuglink', label: 'runtime_debuglink（--strip-debug + .gnu_debuglink）' },
  { id: 'runtime.debug', label: 'runtime.debug（objcopy --only-keep-debug）' },
];

const FAMILY_INPUTS: Array<{ id: SecArtifactKey; caption: string }> = [
  { id: 'hello.o', caption: '编译产物：可重定位目标文件，等待链接器合并' },
  { id: 'tiny_flat', caption: '无 libc 静态 ET_EXEC：link_flat.ld 控制 3 个 PT_LOAD' },
  { id: 'hello_nopie', caption: 'gcc -no-pie：固定地址的 ET_EXEC，仍带 PT_INTERP / DYNAMIC' },
  { id: 'greet_nopie', caption: 'no-PIE 消费者：入口固定 0x401090，依赖 libgreet.so.1' },
  { id: 'hello_pie', caption: '默认 gcc PIE：ET_DYN + PT_INTERP，入口 base + e_entry' },
  { id: 'greet', caption: 'PIE 消费者：DT_NEEDED=libgreet.so.1、full RELRO' },
  { id: 'runtime', caption: 'PIE + PT_TLS：带构造函数 / atexit / __thread 的运行时样本' },
  { id: 'libgreet.so.1', caption: '共享库：e_entry=0，有 DT_SONAME 与符号版本' },
  { id: 'runtime.debug', caption: 'objcopy --only-keep-debug：装入节变 NOBITS，仅保留调试信息' },
];

export type SecData = {
  manifest: SamplesManifest;
  inputs: Record<SecArtifactKey, SecElf>;
  artifacts: Record<SecArtifactKey, SampleArtifact>;
  hardeningOrder: Array<{ id: SecArtifactKey; label: string; blurb: string }>;
  reports: HardeningReport[];
  stripLab: StripLabModel;
  stripCommands: string[];
  familyCards: FamilyCard[];
  archive: { path: string; members: string; symbolIndex: string };
};

export type SecDataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: SecData };

export function useSecData(): SecDataState {
  const [state, setState] = useState<SecDataState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const manifest = await loadManifest();
        const artifacts = {} as Record<SecArtifactKey, SampleArtifact>;
        const inputs = {} as Record<SecArtifactKey, SecElf>;
        for (const { sampleId, artifactId } of ARTIFACT_SOURCES) {
          const sample = getSample(manifest, sampleId);
          if (!sample) throw new Error(`manifest 缺少 ${sampleId} 样本家族`);
          const artifact = sample.artifacts.find((candidate) => candidate.id === artifactId);
          if (!artifact) throw new Error(`manifest 缺少产物 ${sampleId}/${artifactId}`);
          artifacts[artifactId] = artifact;
        }
        const loaded = await Promise.all(
          (Object.keys(artifacts) as SecArtifactKey[]).map(async (artifactId) => {
            const artifact = artifacts[artifactId];
            const bytes = await loadArtifactBytes(artifact.path);
            const parsed = parseElf(bytes);
            if (!parsed.ok) throw new Error(`解析 ${artifact.path} 失败：${parsed.error.message}`);
            const input: SecElf = { id: artifactId, path: artifact.path, elf: parsed.value, bytes };
            return [artifactId, input] as const;
          }),
        );
        for (const [artifactId, input] of loaded) inputs[artifactId] = input;

        const reports = HARDENING_ORDER.map(({ id, label }) =>
          analyzeHardening({ ...inputs[id], label }, artifacts[id].readelf),
        );
        const stripLab = buildStripLab(
          STRIP_ORDER.map(({ id, label }) => ({
            ...inputs[id],
            id,
            label,
            description: artifacts[id].description ?? '',
          })),
        );
        const runtimeSample = getSample(manifest, 'runtime');
        const stripCommands = (runtimeSample?.build.commands ?? []).filter((command) =>
          /strip|objcopy|debuglink/.test(command),
        );
        const familyCards = buildFamilyCards(
          FAMILY_INPUTS.map(({ id, caption }) => ({ ...inputs[id], id, caption })),
        );
        const calcSample = getSample(manifest, 'calc');
        const archiveArtifact = calcSample?.artifacts.find((artifact) => artifact.id === 'libcalc.a');
        const archive = {
          path: archiveArtifact?.path ?? 'calc/libcalc.a',
          members: archiveArtifact?.archive?.members ?? '',
          symbolIndex: archiveArtifact?.archive?.symbolIndex ?? '',
        };

        const data: SecData = {
          manifest,
          inputs,
          artifacts,
          hardeningOrder: HARDENING_ORDER,
          reports,
          stripLab,
          stripCommands,
          familyCards,
          archive,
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
