import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import type { SampleExperiment } from '../../data/samples';
import {
  dynVersionRows,
  evaluateVersionMatch,
  extractDynExports,
  requiredVersionsFor,
  versionDefs,
  versionNeeds,
  type DynElfInput,
} from './dynModel';
import type { DynData } from './useDynData';

type CandidateKey = 'libgreet' | 'alt_good' | 'alt_badver' | 'alt_unversioned';

type CandidateDef = {
  key: CandidateKey;
  label: string;
  artifactId: string;
  experimentId: string;
  detail: string;
};

const CANDIDATES: CandidateDef[] = [
  {
    key: 'libgreet',
    label: 'libgreet.so.1',
    artifactId: 'libgreet.so.1',
    experimentId: 'search_greet_lazy_default_nopreload',
    detail: '原版 · GREET_1.0（版本 12）',
  },
  {
    key: 'alt_good',
    label: 'alt_good/libgreet.so.1',
    artifactId: 'alt_good/libgreet.so.1',
    experimentId: 'search_greet_lazy_alt_good_nopreload',
    detail: '替代库 · GREET_1.0（版本 777）',
  },
  {
    key: 'alt_badver',
    label: 'alt_badver/libgreet.so.1',
    artifactId: 'alt_badver/libgreet.so.1',
    experimentId: 'search_greet_lazy_alt_badver_nopreload',
    detail: '同名库 · 只导出 GREET_2.0',
  },
  {
    key: 'alt_unversioned',
    label: 'alt_unversioned/libgreet.so.1',
    artifactId: 'alt_unversioned/libgreet.so.1',
    experimentId: 'search_greet_lazy_alt_unversioned_nopreload',
    detail: '同名库 · 没有版本信息',
  },
];

function flagLabel(flags: number, isBase: boolean): string {
  const tokens: string[] = [];
  if (flags & 1) tokens.push('VER_FLG_BASE');
  if (flags & 2) tokens.push('VER_FLG_WEAK');
  if (isBase) tokens.push('库自身基线节点');
  return tokens.join(' · ') || '0';
}

export function VersionLab({ data }: { data: DynData }) {
  const [candidateKey, setCandidateKey] = useState<CandidateKey>('alt_badver');
  const candidate = CANDIDATES.find((item) => item.key === candidateKey) ?? CANDIDATES[0];
  const consumerInput: DynElfInput = data.inputs['greet_lazy'];
  const candidateInput: DynElfInput = data.inputs[candidate.artifactId];
  const experiment = useMemo<SampleExperiment | undefined>(
    () => data.experiments.find((item) => item.id === candidate.experimentId),
    [data.experiments, candidate.experimentId],
  );

  const required = requiredVersionsFor(consumerInput.elf, 'libgreet.so.1');
  const match = evaluateVersionMatch(required, candidateInput.elf);
  const rows = dynVersionRows(consumerInput.elf);
  const needs = versionNeeds(consumerInput.elf);
  const defs = versionDefs(candidateInput.elf);
  const candidateExports = extractDynExports(candidateInput.elf);
  const versionSymbols = ['greet', 'greet_version']
    .map((name) => candidateExports[name])
    .filter((item): item is NonNullable<typeof item> => item !== undefined);

  const statusTone =
    match.status === 'match'
      ? { card: 'border-rodata/45 bg-rodata/5', text: 'text-rodata', label: '版本匹配：加载成功' }
      : match.status === 'missing'
        ? { card: 'border-danger/45 bg-danger/5', text: 'text-danger', label: '版本不匹配：装载阶段失败' }
        : { card: 'border-data/45 bg-data/5', text: 'text-data', label: '无版本信息：警告后继续' };

  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="version-lab" aria-label="符号版本实验">
      <SectionHeading
        eyebrow="GNU symbol versioning"
        title="符号版本实验：GREET_1.0 如何被 VERNEED 要求、被 VERDEF 满足（或拒绝）？"
        description="版本脚本只控制符号导出与版本节点，不改变段布局；把它和链接控制脚本（-T，第 5 章）分开理解。真实消费者 greet_lazy 在 DT_VERNEED 里要求 libgreet.so.1 提供 GREET_1.0；切换同名候选库，看 ld.so 在 main 之前如何判定。"
        right={
          <>
            <RealBadge>真实产物 · .gnu.version / VERNEED / VERDEF / 真实报错</RealBadge>
            <DemoBadge>参考实现 · ld.so 版本检查流程说明</DemoBadge>
          </>
        }
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-2" data-testid="version-scripts">
        <div className="rounded-2xl border border-line/70 bg-ink/45 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] text-dyn">libgreet.so.1 的版本脚本 · greet.map</p>
            <span className="mono-chip">GREET_1.0</span>
          </div>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-surface p-3 font-mono text-[10.5px] leading-5 text-paper/85">
            {data.greetMap.trim()}
          </pre>
        </div>
        <div className="rounded-2xl border border-line/70 bg-ink/45 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] text-danger">alt_badver/libgreet.so.1 的版本脚本 · greet_v2.map</p>
            <span className="mono-chip text-danger">GREET_2.0</span>
          </div>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-surface p-3 font-mono text-[10.5px] leading-5 text-paper/85">
            {data.greetV2Map.trim()}
          </pre>
        </div>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-muted">
        两个文件都是符号版本脚本（链接选项 <span className="font-mono">--version-script=</span>），
        <span className="text-paper/85">不是</span> 第 5 章的链接控制脚本（<span className="font-mono">-T</span> / MEMORY / SECTIONS / PHDRS）：
        它们不决定地址和段权限，只决定 `.dynsym` 里哪些符号可见、挂在哪个版本节点下，并生成 `.gnu.version_d`。
      </p>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="min-w-0" data-testid="version-needs">
          <h4 className="text-[12.5px] font-semibold text-paper">greet_lazy 的 DT_VERNEED（真实解析）</h4>
          <div className="mt-2 space-y-2">
            {needs.map((need) => (
              <div key={need.file} className="rounded-xl border border-line/70 bg-ink/45 p-3">
                <p className="font-mono text-[11.5px] text-paper">
                  {need.file}
                  <span className="ml-2 text-[10px] text-muted">需要以下版本节点</span>
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {need.versions.map((version) => (
                    <span
                      key={version}
                      className={clsx(
                        'rounded-md border px-2 py-0.5 font-mono text-[10.5px]',
                        need.file === 'libgreet.so.1'
                          ? 'border-dyn/45 bg-dyn/10 text-dyn'
                          : 'border-line bg-surface text-muted',
                      )}
                    >
                      {version}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            DT_VERNEEDNUM = {needs.length}；libgreet.so.1 的 GREET_1.0 是本章实验关注的需求，libc 的
            GLIBC_2.2.5 / GLIBC_2.34 由容器 glibc 满足。
          </p>
        </div>

        <div className="min-w-0" data-testid="version-symbols">
          <h4 className="text-[12.5px] font-semibold text-paper">greet_lazy 的 .gnu.version（与 .dynsym 逐项对应）</h4>
          <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
            <table className="w-full min-w-[430px] border-collapse text-left font-mono text-[10.5px]">
              <thead className="bg-surface-2/60 text-[9.5px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">idx</th>
                  <th className="px-3 py-2 font-medium">dynsym 符号</th>
                  <th className="px-3 py-2 font-medium">vna_other / raw</th>
                  <th className="px-3 py-2 font-medium">版本节点</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.index} className="border-t border-line/40">
                    <td className="px-3 py-1.5 text-muted">{row.index}</td>
                    <td className="px-3 py-1.5 text-paper/90">{row.displayName || `sym#${row.index}`}</td>
                    <td className="px-3 py-1.5 text-muted">
                      0x{row.rawVersion.toString(16).padStart(4, '0')}
                    </td>
                    <td
                      className={clsx(
                        'px-3 py-1.5',
                        row.kindLabel === 'verneed' ? 'text-dyn' : row.kindLabel === 'local' ? 'text-muted/70' : 'text-paper/80',
                      )}
                    >
                      {row.versionName}
                      {row.hidden ? '（hidden）' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1.5 text-[11px] leading-5 text-muted">
            `.gnu.version` 的 16 位原始值低 15 位指向 VERNEED / VERDEF 节点索引，最高位为 hidden 位；上面的
            versionName 由解析器对照 `.gnu.version_r` 还原。
          </p>
        </div>
      </div>

      {/* Candidate selector */}
      <div className="mt-4">
        <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
          切换 LD_LIBRARY_PATH 选中的同名候选库（均叫 libgreet.so.1）
        </p>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label="选择候选库">
          {CANDIDATES.map((item) => {
            const active = item.key === candidateKey;
            return (
              <button
                key={item.key}
                type="button"
                data-testid={`version-candidate-${item.key}`}
                aria-pressed={active}
                onClick={() => setCandidateKey(item.key)}
                className={clsx(
                  'rounded-xl border px-3 py-2.5 text-left transition-colors',
                  active ? 'border-dyn/55 bg-dyn/10' : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
                )}
              >
                <span className={clsx('block font-mono text-[11.5px] font-semibold', active ? 'text-dyn' : 'text-paper')}>
                  {item.label}
                </span>
                <span className="mt-1 block text-[11px] leading-4 text-muted">{item.detail}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0" data-testid="version-candidate-info">
          <h4 className="text-[12.5px] font-semibold text-paper">候选库的 VERDEF 与导出</h4>
          {defs.length === 0 ? (
            <div className="mt-2 rounded-xl border border-data/40 bg-data/5 p-3 text-[12px] leading-6 text-data">
              该库没有 `.gnu.version_d`（versionDefs 为空）：所有导出符号都是未版本化的。真实 ld.so 会给出
              “no version information available” 警告后继续。
            </div>
          ) : (
            <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
              <table className="w-full min-w-[360px] border-collapse text-left font-mono text-[10.5px]">
                <thead className="bg-surface-2/60 text-[9.5px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">index</th>
                    <th className="px-3 py-2 font-medium">names</th>
                    <th className="px-3 py-2 font-medium">flags</th>
                  </tr>
                </thead>
                <tbody>
                  {defs.map((def) => (
                    <tr key={def.index} className="border-t border-line/40">
                      <td className="px-3 py-1.5 text-muted">{def.index}</td>
                      <td className={clsx('px-3 py-1.5', def.isBase ? 'text-muted' : 'text-dyn')}>
                        {def.names.join(', ')}
                      </td>
                      <td className="px-3 py-1.5 text-muted">{flagLabel(def.flags, def.isBase)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-2 space-y-1.5">
            {versionSymbols.map((symbol) => (
              <div
                key={symbol.name}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-ink/45 px-3 py-2 font-mono text-[10.5px]"
              >
                <span className="text-paper/90">{symbol.displayName}</span>
                <span className="text-muted">
                  st_value={symbol.valueOffset.toString(16).padStart(4, '0')} · 版本{' '}
                  <span className="text-dyn">{symbol.version ?? '无'}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className={clsx('min-w-0 rounded-2xl border p-4', statusTone.card)} data-testid="version-verdict" data-status={match.status}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={clsx('text-[13px] font-semibold', statusTone.text)}>{statusTone.label}</span>
            <span className="mono-chip">需要 {required.join(', ') || '—'}</span>
          </div>
          <p className="mt-2 text-[12.5px] leading-6 text-paper/90">
            {match.status === 'match' && (
              <>
                候选库 VERDEF 导出 <span className="font-mono text-dyn">{match.candidateVersions.join(', ')}</span>，包含 greet_lazy
                需要的 <span className="font-mono text-dyn">GREET_1.0</span>：版本检查通过，ld.so 把
                `greet@GREET_1.0` 绑定到候选库的 `greet@@GREET_1.0`，然后进入 main（参考实现）。
              </>
            )}
            {match.status === 'missing' && (
              <>
                候选库 VERDEF 导出 <span className="font-mono text-danger">{match.candidateVersions.join(', ') || '（无）'}</span>，
                缺少 <span className="font-mono text-danger">{match.missing.join(', ')}</span>。ld.so 在装载阶段逐库核对
                VERNEED 与 VERDEF，发现不匹配就立刻报错退出（exit 1，不调用 main）——见下面真实 stderr。
              </>
            )}
            {match.status === 'unversioned' && (
              <>
                候选库没有 VERDEF 节点（`.gnu.version_d` 不存在），无法声明 GREET_1.0。glibc 对“需要版本但库未版本化”的处理是打印
                “no version information available” 警告，然后仍把引用绑定到未版本化符号（真实 stderr 见下）；这解释了为什么旧库有时还能跑，但兼容性没有保证。
              </>
            )}
          </p>
          {experiment && (
            <div className="mt-3 rounded-xl border border-line/60 bg-ink/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10.5px] text-muted">$ {experiment.command}</span>
                <span
                  className={clsx(
                    'rounded-md border px-1.5 py-0.5 font-mono text-[10px]',
                    experiment.exitCode === 0
                      ? 'border-rodata/35 bg-rodata/10 text-rodata'
                      : 'border-danger/35 bg-danger/10 text-danger',
                  )}
                >
                  exit {experiment.exitCode}
                </span>
              </div>
              {experiment.stdout && (
                <pre
                  data-testid="version-stdout"
                  className="mt-2 whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-paper/85"
                >
                  {experiment.stdout}
                </pre>
              )}
              {experiment.stderr && (
                <pre
                  data-testid="version-stderr"
                  className="mt-2 whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-danger"
                >
                  {experiment.stderr}
                </pre>
              )}
            </div>
          )}
          <p className="mt-2 text-[11px] leading-5 text-muted">
            真实运行命令：cd public/samples/greet && LD_LIBRARY_PATH={candidateKey === 'libgreet' ? '（未设置）' : candidateKey}{' '}
            ./greet_lazy ELF。ld.so 的版本检查顺序与错误文案来自 glibc {data.libcVersion} 的真实行为；内部数据结构
            （VERDEF/VERNEED/VERNEED 指针）是参考实现说明。
          </p>
        </div>
      </div>
    </section>
  );
}
