import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel, SectionHeading } from '../../components/Feedback';
import { toSamplePackagePath } from '../../data/samples';
import { hexPad } from '../../lib/format';
import {
  PRESETS,
  compareSimulationWithReal,
  pfLabel,
  simulateLayout,
  type SimulationResult,
} from './sandboxModel';
import { BoundarySection } from './BoundarySection';
import { Chapter05Summary } from './Chapter05Summary';
import { LayoutFlowPlayer } from './LayoutFlow';
import { LayoutWalkthrough } from './LayoutWalkthrough';
import { OverviewSection } from './OverviewSection';
import { ScriptExplorer } from './ScriptExplorer';
import type { ScriptFeatureId } from './flowModel';
import { useTinyScriptData, type TinyScriptData } from './useTinyScriptData';

const SECTION_TONE: Record<string, string> = {
  '.text': 'border-code/35 bg-code/10 text-code',
  '.rodata': 'border-rodata/35 bg-rodata/10 text-rodata',
  '.data': 'border-data/35 bg-data/10 text-data',
  '.bss': 'border-bss/35 bg-bss/10 text-bss',
  headers: 'border-line-strong bg-surface-2 text-paper/85',
};

export function Chapter05Page() {
  const state = useTinyScriptData();
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="05"
        note="真实样本 tiny.S → tiny.o 由 gcc -c 汇编，再由一份真实链接脚本 link_flat.ld 经 GNU ld 链接成 tiny_flat。页内布局沙盘按教学子集预测变量 .、MEMORY、SECTIONS、ALIGN、PHDRS 与 NOLOAD 的结果，并与真实 ELF / readelf -S -l 逐字段对照。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 tiny.S、tiny.o、真实链接脚本与 tiny_flat…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <LayoutSandboxLab data={state.data} />}
      </div>
    </article>
  );
}

function LayoutSandboxLab({ data }: { data: TinyScriptData }) {
  const [activeFeature, setActiveFeature] = useState<ScriptFeatureId>('layout-vars');
  return (
    <div className="space-y-5">
      <OverviewSection data={data} />
      <LayoutWalkthrough
        data={data}
        onSync={(feature) => {
          if (feature) setActiveFeature(feature);
        }}
      />
      <LayoutSandboxSection
        data={data}
        activeFeature={activeFeature}
        onFeatureChange={setActiveFeature}
      />
      <VersionScriptContrast versionScript={data.versionScript} />
      <BoundarySection data={data} />
      <Chapter05Summary data={data} />
    </div>
  );
}

function LayoutSandboxSection({
  data,
  activeFeature,
  onFeatureChange,
}: {
  data: TinyScriptData;
  activeFeature: ScriptFeatureId;
  onFeatureChange: (id: ScriptFeatureId) => void;
}) {
  const simulation = useMemo(() => simulateLayout(PRESETS.flat, data.input), [data.input]);
  const comparison = useMemo(
    () => compareSimulationWithReal(simulation, data.reals.flat.facts),
    [simulation, data.reals.flat.facts],
  );
  const inputChip = data.input
    .map((section) => `${section.name} ${hexPad(section.size)}`)
    .join(' · ');
  const command = data.commands.flat;

  return (
    <div className="space-y-4" data-testid="layout-sandbox">
      <section className="panel overflow-hidden p-5 sm:p-6" aria-label="布局沙盘：一份真实脚本">
        <SectionHeading
          eyebrow="03 · Layout sandbox"
          title="一份 link_flat.ld：变量、对齐与段逐条看"
          description="不再并列多份脚本：把这一份真实 link_flat.ld 拆成五组语句，点击脚本行或特性卡片，对照它写入 tiny_flat 的节地址、文件偏移、权限与入口；下方布局流程会按脚本顺序逐步放置输出节。"
          right={
            <span className="mono-chip">
              GNU ld {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42'} · tiny.o
            </span>
          }
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="mono-chip">tiny.o：{inputChip}</span>
          <span className="mono-chip">真实脚本：src/tiny/link_flat.ld</span>
          <span className="mono-chip">真实输出：tiny_flat · {data.reals.flat.artifact.size} B</span>
        </div>
        <p className="mt-2 max-w-4xl text-[12px] leading-5 text-muted">
          真实产物：<span className="font-mono text-paper/85">tiny.S</span>、
          <span className="font-mono text-paper/85">tiny.o</span>、{' '}
          <span className="font-mono text-paper/85">link_flat.ld</span> 与{' '}
          <span className="font-mono text-paper/85">tiny_flat</span> 的节头 /
          程序头、真实运行输出。教学模拟：按{' '}
          <span className="font-mono text-paper/85">
            MEMORY / SECTIONS / PHDRS / . / ALIGN / NOLOAD
          </span>{' '}
          的教学子集预测，并与真实 <span className="font-mono text-paper/85">readelf -S -l</span>{' '}
          逐字段一致；页面不在浏览器里运行 GNU ld。
        </p>
      </section>

      <ScriptExplorer
        data={data}
        activeFeatureId={activeFeature}
        onFeatureChange={onFeatureChange}
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        <section
          className="panel p-4 sm:p-5"
          data-testid="layout-flow-panel"
          aria-label="布局流程动画"
        >
          <LayoutFlowPlayer simulation={simulation} data={data} />
        </section>

        <SimulationSummary
          simulation={simulation}
          comparison={comparison}
          artifactPath={data.reals.flat.artifact.path}
          command={command}
        />
      </div>

      <section className="panel overflow-hidden" aria-label="输出节与程序头表">
        <div className="border-b border-line/70 bg-surface-2/60 px-4 py-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">
            输出节与程序头表
          </p>
          <p className="mt-0.5 text-[12px] text-muted">
            教学模拟输出节（VMA / LMA / 大小 / 权限 / 偏移）与程序头表；用于和真实 readelf -S -l
            对照。
          </p>
        </div>
        <div className="space-y-4 p-4">
          <SectionsTable simulation={simulation} />
          <SegmentsTable simulation={simulation} />

          <details
            className="rounded-xl border border-line/70 bg-ink/45"
            data-testid="comparison-details"
          >
            <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper marker:text-code">
              逐字段对照：{comparison.matched} / {comparison.total} 项一致（
              {data.reals.flat.artifact.path}）
            </summary>
            <div className="max-h-72 overflow-auto border-t border-line/60">
              <table className="w-full border-collapse text-left font-mono text-[10.5px]">
                <thead className="sticky top-0 bg-surface-2/90 text-[9.5px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-3 py-1.5 font-medium">位置</th>
                    <th className="px-3 py-1.5 font-medium">字段</th>
                    <th className="px-3 py-1.5 font-medium">教学模拟</th>
                    <th className="px-3 py-1.5 font-medium">真实 readelf</th>
                    <th className="px-3 py-1.5 font-medium">结果</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.checks.map((check, index) => (
                    <tr
                      key={`${check.group}-${check.label}-${index}`}
                      className="border-t border-line/40"
                    >
                      <td className="px-3 py-1.5 text-muted">{check.group}</td>
                      <td className="px-3 py-1.5 text-paper/85">{check.label}</td>
                      <td className="px-3 py-1.5 text-code">{check.simulated}</td>
                      <td className="px-3 py-1.5 text-rodata">{check.real}</td>
                      <td
                        className={clsx('px-3 py-1.5', check.match ? 'text-rodata' : 'text-danger')}
                      >
                        {check.match ? '✓' : '✗'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          <details className="rounded-xl border border-line/70 bg-ink/45">
            <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper marker:text-code">
              真实 readelf -lW 原文（{data.reals.flat.artifact.path}）
            </summary>
            <pre className="max-h-72 overflow-auto whitespace-pre border-t border-line/60 px-3.5 py-2.5 font-mono text-[10.5px] leading-5 text-muted">
              {data.reals.flat.readelf.programHeaders.trim()}
            </pre>
          </details>
        </div>
      </section>
    </div>
  );
}

function SimulationSummary({
  simulation,
  comparison,
  artifactPath,
  command,
}: {
  simulation: SimulationResult;
  comparison: ReturnType<typeof compareSimulationWithReal>;
  artifactPath: string;
  command?: string;
}) {
  return (
    <section
      className="panel space-y-3 p-4 sm:p-5"
      data-testid="ch05-summary"
      aria-label="模拟结果摘要"
    >
      <div
        data-testid="ch05-sim-status"
        data-ok="true"
        className="rounded-xl border border-rodata/30 bg-rodata/5 px-3.5 py-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-rodata" aria-hidden="true" />
          <p className="text-[13px] font-semibold text-rodata">教学模拟：link_flat.ld 布局成功</p>
          <span className="font-mono text-[10px] text-muted">
            {simulation.segments.length} 个程序头 ·{' '}
            {simulation.segments.filter((segment) => segment.typeName === 'LOAD').length} 个 PT_LOAD
          </span>
        </div>
        <p className="mt-1.5 text-[12px] leading-5 text-muted">
          MEMORY + SECTIONS + 显式 PHDRS：.text（R-E）/ .rodata（R--）/ .data + .bss（RW-）三个
          PT_LOAD 各自按页对齐；变量 . 与 ALIGN(0x1000) 决定地址，PHDRS 决定权限。
        </p>
      </div>

      <div
        data-testid="ch05-real-check"
        className={clsx(
          'flex flex-wrap items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[12px] leading-5',
          comparison.ok
            ? 'border-rodata/30 bg-rodata/5 text-rodata'
            : 'border-danger/30 bg-danger/5 text-danger',
        )}
      >
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {comparison.ok
            ? `✓ 与真实 ${artifactPath} 的 readelf -S -l 一致：${comparison.matched} / ${comparison.total} 项字段全部相等（地址、大小、偏移、程序头字段）。`
            : `与真实 ${artifactPath} 有 ${comparison.total - comparison.matched} / ${comparison.total} 项字段不一致，请展开下方逐字段对照。`}
        </span>
      </div>

      {command && (
        <details
          className="rounded-xl border border-line/70 bg-ink/45"
          data-testid="sandbox-command"
        >
          <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper/90">
            真实链接命令
          </summary>
          <pre className="whitespace-pre-wrap break-all border-t border-line/60 px-3.5 py-2.5 font-mono text-[10px] leading-5 text-muted">
            $ {toSamplePackagePath(command)}
          </pre>
        </details>
      )}
    </section>
  );
}

function SectionsTable({ simulation }: { simulation: SimulationResult }) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
        输出节（教学模拟）
      </p>
      <div className="mt-1.5 overflow-x-auto rounded-xl border border-line/70">
        <table
          className="w-full min-w-[640px] border-collapse text-left font-mono text-[10.5px]"
          data-testid="sections-table"
        >
          <thead className="bg-surface-2/70 text-[9.5px] uppercase tracking-wider text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">节</th>
              <th className="px-3 py-2 font-medium">VMA (sh_addr)</th>
              <th className="px-3 py-2 font-medium">LMA</th>
              <th className="px-3 py-2 font-medium">大小</th>
              <th className="px-3 py-2 font-medium">权限</th>
              <th className="px-3 py-2 font-medium">文件偏移</th>
              <th className="px-3 py-2 font-medium">区域</th>
            </tr>
          </thead>
          <tbody>
            {simulation.sections.map((section) => (
              <tr
                key={section.name}
                data-section-row={section.name}
                className="border-t border-line/50"
              >
                <td className="px-3 py-2 font-semibold text-paper">{section.name}</td>
                <td className="px-3 py-2 text-code">{hexPad(section.addr, 8)}</td>
                <td
                  className={clsx(
                    'px-3 py-2',
                    section.lma !== section.addr ? 'text-data' : 'text-muted',
                  )}
                >
                  {hexPad(section.lma, 8)}
                </td>
                <td className="px-3 py-2 text-paper/85">{hexPad(section.size)}</td>
                <td className="px-3 py-2 text-muted">
                  <span className="text-paper/85">{pfLabel(section.pfFlags)}</span> ·{' '}
                  {section.pfFlags}
                </td>
                <td className="px-3 py-2 text-muted">
                  {section.nobits ? '—（NOBITS 不占文件）' : hexPad(section.offset, 8)}
                </td>
                <td className="px-3 py-2 text-muted">
                  {section.region}
                  {section.lmaRegion !== section.region && (
                    <span className="text-data">（LMA 在 {section.lmaRegion}）</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 font-mono text-[9.5px] leading-4 text-muted">
        注意：对照逐项检查输出节的 addr / size / offset 与程序头全部字段（p_paddr 即 LMA，p_flags
        即权限）；.bss 的 sh_offset 在 GNU ld 中只是占位值（不占文件字节），tiny_flat
        与模拟一致，但它的语义不是文件内容偏移。
      </p>
    </div>
  );
}

function SegmentsTable({ simulation }: { simulation: SimulationResult }) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
        程序头表（教学模拟）
      </p>
      <div className="mt-1.5 overflow-x-auto rounded-xl border border-line/70">
        <table
          className="w-full min-w-[700px] border-collapse text-left font-mono text-[10.5px]"
          data-testid="segments-table"
        >
          <thead className="bg-surface-2/70 text-[9.5px] uppercase tracking-wider text-muted">
            <tr>
              <th className="px-2.5 py-2 font-medium">#</th>
              <th className="px-2.5 py-2 font-medium">类型</th>
              <th className="px-2.5 py-2 font-medium">Flg</th>
              <th className="px-2.5 py-2 font-medium">Offset</th>
              <th className="px-2.5 py-2 font-medium">VirtAddr</th>
              <th className="px-2.5 py-2 font-medium">PhysAddr</th>
              <th className="px-2.5 py-2 font-medium">FileSiz</th>
              <th className="px-2.5 py-2 font-medium">MemSiz</th>
              <th className="px-2.5 py-2 font-medium">Align</th>
              <th className="px-2.5 py-2 font-medium">映射节</th>
            </tr>
          </thead>
          <tbody>
            {simulation.segments.map((segment) => (
              <tr
                key={segment.index}
                data-segment-index={segment.index}
                className="border-t border-line/50 align-top"
              >
                <td className="px-2.5 py-2 text-muted">{String(segment.index).padStart(2, '0')}</td>
                <td className="px-2.5 py-2">
                  <span className={segment.typeName === 'LOAD' ? 'text-code' : 'text-muted'}>
                    {segment.typeName}
                  </span>
                  {segment.note && (
                    <span className="mt-0.5 block text-[9px] font-sans text-muted">
                      {segment.note}
                    </span>
                  )}
                </td>
                <td className="px-2.5 py-2">
                  <span className="text-paper/85">{pfLabel(segment.pfFlags)}</span>
                  <span className="ml-1 text-[9px] text-muted">{segment.pfFlags}</span>
                </td>
                <td className="px-2.5 py-2 text-paper/80">{hexPad(segment.offset, 6)}</td>
                <td className="px-2.5 py-2 text-paper/80">{hexPad(segment.vaddr, 8)}</td>
                <td className="px-2.5 py-2 text-muted">{hexPad(segment.paddr, 8)}</td>
                <td className="px-2.5 py-2 text-paper/80">{hexPad(segment.filesz, 6)}</td>
                <td className="px-2.5 py-2 text-paper/80">{hexPad(segment.memsz, 6)}</td>
                <td className="px-2.5 py-2 text-muted">{hexPad(segment.align)}</td>
                <td className="px-2.5 py-2">
                  <div className="flex flex-wrap gap-1">
                    {segment.sections.length === 0 ? (
                      <span className="text-muted">—</span>
                    ) : (
                      segment.sections.map((name) => (
                        <span
                          key={name}
                          className={clsx(
                            'rounded border px-1 py-0.5 text-[9px]',
                            SECTION_TONE[name] ?? 'border-line text-muted',
                          )}
                        >
                          {name}
                        </span>
                      ))
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const VERSION_TABLE_ROWS: Array<{
  label: string;
  control: string;
  version: string;
}> = [
  {
    label: '命令行选项',
    control: '-Wl,-T,src/tiny/link_flat.ld',
    version: '-Wl,--version-script=greet.map',
  },
  {
    label: '作用对象',
    control: '输出文件布局：MEMORY 区域、SECTIONS 输出节、PHDRS 段、变量 . / ALIGN 与 AT> 的 LMA',
    version: '共享库导出的符号与版本节点：GREET_1.0 下的 greet / greet_version',
  },
  {
    label: '改变 ELF 的哪里',
    control: '节 sh_addr / sh_offset、PT_LOAD 数量与权限、p_paddr（LMA）、e_entry',
    version: '.gnu.version_d / .gnu.version_r 等动态表与符号版本记录',
  },
  {
    label: '不影响',
    control: '不改输入节内容、不参与编译；不生成符号版本表',
    version: '不改 MEMORY / SECTIONS / 地址布局 / PT_LOAD 结构',
  },
  {
    label: '真实文件',
    control: 'src/tiny/link_flat.ld（本章沙盘对照）',
    version: 'src/greet/greet.map（构建真实 libgreet.so.1）',
  },
  {
    label: '在本站哪里继续',
    control: '本章 02 逐行走查与 03 布局沙盘',
    version: '第 7 章拆解 SONAME 与符号版本',
  },
];

function VersionScriptContrast({ versionScript }: { versionScript?: string }) {
  return (
    <section className="panel p-5 sm:p-6" aria-label="链接脚本与版本脚本对照">
      <SectionHeading
        eyebrow="04 · Linker script vs version script"
        title="链接控制脚本 ≠ 版本脚本：一张表看清区别"
        description="两者都交给 GNU ld，但一个用 -T 决定地址与段，一个用 --version-script 决定共享库导出哪些符号、带什么版本名。"
        right={<span className="mono-chip">真实文件对照</span>}
      />
      <div className="mt-4 overflow-x-auto rounded-xl border border-line/70">
        <table
          className="w-full min-w-[720px] border-collapse text-left text-[11.5px]"
          data-testid="version-script-table"
        >
          <thead className="bg-surface-2/70 font-mono text-[10px] uppercase tracking-wider text-muted">
            <tr>
              <th className="w-[16%] px-3 py-2 font-medium">对比维度</th>
              <th className="w-[42%] px-3 py-2 font-medium text-code">
                链接控制脚本 <span className="normal-case text-muted">Linker control script</span>
              </th>
              <th className="w-[42%] px-3 py-2 font-medium text-dyn">
                版本脚本 <span className="normal-case text-muted">Version script</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {VERSION_TABLE_ROWS.map((row) => (
              <tr key={row.label} className="border-t border-line/50 align-top">
                <th
                  scope="row"
                  className="px-3 py-2 font-mono text-[10.5px] font-medium text-muted"
                >
                  {row.label}
                </th>
                <td className="px-3 py-2 break-words leading-5 text-paper/85">{row.control}</td>
                <td className="px-3 py-2 break-words leading-5 text-paper/85">{row.version}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
        <Link
          to="/ch/02"
          className="inline-flex items-center gap-1.5 font-medium text-code hover:underline"
        >
          去第 2 章看节、段与重定位
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <Link
          to="/ch/07"
          className="inline-flex items-center gap-1.5 font-medium text-dyn hover:underline"
        >
          去第 7 章看符号版本与 .gnu.version_d
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
      {versionScript && (
        <details
          className="mt-3 rounded-xl border border-line/70 bg-ink/45"
          data-testid="version-script-source"
        >
          <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper/90">
            真实版本脚本原文（src/greet/greet.map）
          </summary>
          <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words border-t border-line/60 px-3.5 py-2.5 font-mono text-[10px] leading-5 text-paper/80">
            {versionScript.trim()}
          </pre>
        </details>
      )}
    </section>
  );
}
