import { useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Info,
  ScrollText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChapterHeader } from '../../app/ChapterHeader';
import { DemoBadge, ErrorPanel, LoadingPanel, RealBadge, SectionHeading } from '../../components/Feedback';
import { toSamplePackagePath } from '../../data/samples';
import { hexPad } from '../../lib/format';
import {
  PRESETS,
  RAM_BASE,
  RAM_LENGTH,
  RAM_LMA_BASE,
  ROM_NORMAL_LENGTH,
  ROM_ORIGIN,
  ROM_SMALL_LENGTH,
  compareSimulationWithReal,
  detectPreset,
  normalizeConfig,
  parseLdOverflow,
  pfLabel,
  simulateLayout,
  type LaneBlock,
  type SandboxConfig,
  type SandboxLane,
  type SandboxPresetId,
  type SimulationResult,
} from './sandboxModel';
import { useTinyScriptData, type TinyScriptData } from './useTinyScriptData';

const PRESET_BUTTONS: Array<{ id: Exclude<SandboxPresetId, 'custom'>; title: string; sub: string }> = [
  { id: 'default', title: '默认脚本', sub: 'GNU ld 内置 · 4 LOAD' },
  { id: 'flat', title: 'link_flat.ld', sub: '3 LOAD · 按页对齐' },
  { id: 'lma', title: 'link_lma.ld', sub: 'AT> ROM · VMA/LMA 分离' },
  { id: 'merge', title: 'link_merge.ld', sub: '无 PHDRS · 合并 RWX' },
  { id: 'overflow', title: 'link_overflow.ld', sub: 'ROM 太小 · 溢出错误' },
];

const SECTION_TONE: Record<string, string> = {
  '.text': 'border-code/35 bg-code/10 text-code',
  '.rodata': 'border-rodata/35 bg-rodata/10 text-rodata',
  '.data': 'border-data/35 bg-data/10 text-data',
  '.bss': 'border-bss/35 bg-bss/10 text-bss',
  headers: 'border-line-strong bg-surface-2 text-paper/85',
};

function blockTone(block: LaneBlock): string {
  if (block.kind === 'lma') return 'border-dashed border-data/50 bg-data/5 text-data';
  if (block.kind === 'headers') return SECTION_TONE.headers;
  return SECTION_TONE[block.name] ?? 'border-line bg-ink/50 text-paper';
}

function defaultScriptSnippet(): string {
  return `/* GNU ld 内置默认脚本 · 结构示意（只描述本样本用到的部分，不是完整脚本文件） */
ENTRY(_start)
SECTIONS {
  . = 0x400000 + SIZEOF_HEADERS;       /* 第 0 页：ELF 头 + 程序头 → LOAD[0] R */
  .text : { *(.text .text.*) }          /* 0x401000 页 → LOAD[1] R E */
  .rodata : { *(.rodata .rodata.*) }    /* 0x402000 页 → LOAD[2] R（-z separate-code） */
  .data : { *(.data .data.*) }          /* 0x403010（注意 +0x10 的同余偏移）→ LOAD[3] RW */
  .bss : { *(.bss .bss.*) *(COMMON) }   /* 0x403020，NOBITS，并入 LOAD[3] 的 memsz */
  /* 没有 PHDRS 块时，ld 还会自动追加 GNU_STACK (RW) */
}
`;
}

function buildCustomSnippet(config: SandboxConfig): string {
  const c = normalizeConfig(config);
  const ramOrigin = c.dataAtRom ? RAM_LMA_BASE : RAM_BASE;
  const lines: string[] = [
    '/* 教学模拟脚本片段（根据当前开关生成，未交给 GNU ld 重新链接） */',
    'ENTRY(_start)',
    '',
  ];

  if (!c.separatePages) {
    if (c.romLength === ROM_SMALL_LENGTH) {
      lines.push(
        'MEMORY { ROM (rx) : ORIGIN = 0x400000, LENGTH = 0x20 }',
        '',
        'SECTIONS {',
        '  . = 0x400000;',
        '  .text   : { *(.text .text.*) }       > ROM',
        '  .rodata : { *(.rodata .rodata.*) }   > ROM',
        '  .data   : { *(.data .data.*) }       > ROM',
        '  .bss    : { *(.bss .bss.*) *(COMMON) } > ROM',
        '  /DISCARD/ : { *(.comment) *(.note.GNU-stack) *(.note.gnu.property) *(.eh_frame*) }',
        '}',
      );
    } else {
      lines.push(
        'SECTIONS {',
        '  . = 0x400000;',
        '  .text   : { *(.text .text.*) }',
        '  .rodata : { *(.rodata .rodata.*) }',
        '  .data   : { *(.data .data.*) }',
        '  .bss    : { *(.bss .bss.*) *(COMMON) }',
        '  /DISCARD/ : { *(.comment) *(.note.GNU-stack) *(.note.gnu.property) *(.eh_frame*) }',
        '}',
        '',
        '/* 未写 PHDRS：同一页里的 .text/.rodata/.data/.bss 被 ld 合并为单个 RWE LOAD */',
      );
    }
    return `${lines.join('\n')}\n`;
  }

  lines.push(
    'MEMORY {',
    `  ROM (rx) : ORIGIN = 0x400000, LENGTH = ${hexPad(c.romLength)}`,
    `  RAM (rw) : ORIGIN = ${hexPad(ramOrigin)}, LENGTH = ${hexPad(RAM_LENGTH)}`,
    '}',
    '',
  );

  if (c.explicitPhdrs) {
    lines.push(
      'PHDRS {',
      '  text   PT_LOAD FLAGS(5);',
      '  rodata PT_LOAD FLAGS(4);',
      '  data   PT_LOAD FLAGS(6);',
      ...(c.dataAtRom ? ['  bss    PT_LOAD FLAGS(6);'] : []),
      '}',
      '',
    );
  }

  lines.push(
    'SECTIONS {',
    '  . = 0x400000;',
    `  .text : { *(.text .text.*) } > ROM${c.explicitPhdrs ? ' :text' : ''}`,
    `  .rodata ALIGN(0x1000) : { *(.rodata .rodata.*) } > ROM${c.explicitPhdrs ? ' :rodata' : ''}`,
    `  . = ${hexPad(ramOrigin)};`,
    `  .data : { *(.data .data.*) } > RAM${c.dataAtRom ? ' AT> ROM' : ''}${c.explicitPhdrs ? ' :data' : ''}`,
    `  .bss (NOLOAD) : { *(.bss .bss.*) *(COMMON) } > RAM${c.explicitPhdrs ? (c.dataAtRom ? ' :bss' : ' :data') : ''}`,
    '  /DISCARD/ : { *(.comment) *(.note.GNU-stack) *(.note.gnu.property) *(.eh_frame*) }',
    '}',
  );
  if (!c.explicitPhdrs) {
    lines.push('', '/* 未写 PHDRS：ld 按节权限自动合成 LOAD 段，并追加 GNU_STACK */');
  }
  return `${lines.join('\n')}\n`;
}

export function Chapter05Page() {
  const state = useTinyScriptData();
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="05"
        note="同一份真实 tiny.o 分别用 GNU ld 默认脚本与 link_flat / link_lma / link_merge / link_overflow 链接；页内布局沙盘按教学子集预测 MEMORY / SECTIONS / PHDRS / AT> 的结果，并与真实 readelf -S -l 逐字段对照。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 tiny.o、真实链接脚本与四个 tiny 产物…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <LayoutSandboxLab data={state.data} />}
      </div>
    </article>
  );
}

function LayoutSandboxLab({ data }: { data: TinyScriptData }) {
  const [config, setConfig] = useState<SandboxConfig>(PRESETS.flat);

  const normalized = useMemo(() => normalizeConfig(config), [config]);
  const preset = useMemo(() => detectPreset(config), [config]);
  const simulation = useMemo(() => simulateLayout(config, data.input), [config, data.input]);
  const isDefault = normalized.script === 'default';
  const controlsDisabled = isDefault;

  const realPreset: 'default' | 'flat' | 'lma' | 'merge' | null =
    preset === 'default' || preset === 'flat' || preset === 'lma' || preset === 'merge'
      ? preset
      : null;
  const realArtifact = realPreset ? data.reals[realPreset] : undefined;
  const comparison =
    realArtifact && simulation.ok
      ? compareSimulationWithReal(simulation, realArtifact.facts)
      : undefined;
  const realOverflow =
    preset === 'overflow' && data.overflowScenario
      ? parseLdOverflow(data.overflowScenario.stderr)
      : null;
  const simulatedOverflow = simulation.errors[0];
  const overflowMatches =
    preset === 'overflow' &&
    realOverflow !== null &&
    simulatedOverflow !== undefined &&
    realOverflow.region === simulatedOverflow.region &&
    realOverflow.overflowBytes === Number(simulatedOverflow.overflowBytes) &&
    (!realOverflow.section || realOverflow.section === simulatedOverflow.section);
  const realMergeWarning =
    preset === 'merge' ? data.reals.merge.artifact.linkWarnings?.[0] : undefined;

  const update = (patch: Partial<SandboxConfig>) => {
    setConfig(normalizeConfig({ ...normalized, ...patch, script: 'custom' }));
  };

  const selectPreset = (id: Exclude<SandboxPresetId, 'custom'>) => {
    setConfig(PRESETS[id]);
  };

  const scriptText = (() => {
    if (preset === 'default') return defaultScriptSnippet();
    if (preset === 'custom') return buildCustomSnippet(normalized);
    return data.scripts[preset];
  })();

  const scriptTitle =
    preset === 'default'
      ? 'GNU ld 默认脚本 · 结构示意'
      : preset === 'custom'
        ? '教学模拟脚本片段'
        : `src/tiny/link_${preset === 'flat' ? 'flat' : preset === 'lma' ? 'lma' : preset === 'merge' ? 'merge' : 'overflow'}.ld`;

  const command = preset === 'custom' ? undefined : data.commands[preset];

  return (
    <div className="space-y-5">
      <section className="panel overflow-hidden p-5 sm:p-6" aria-label="真实样例与模拟边界">
        <div className="flex flex-wrap items-center gap-2">
          <RealBadge>真实产物 · tiny 家族</RealBadge>
          <DemoBadge>教学模拟 · 布局沙盘</DemoBadge>
          <span className="mono-chip">tiny.o：.text 0x2a · .rodata 0x10 · .data 0x8 · .bss 0x40</span>
          <span className="mono-chip">GNU ld {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0]}</span>
        </div>
        <p className="mt-3 max-w-4xl text-[13px] leading-6 text-muted">
          沙盘读取真实的 <span className="font-mono text-paper/85">tiny.o</span> 节大小 / 对齐 / 权限与四个真实脚本文件；
          预测结果与 manifest 中由 GNU readelf 导出的{' '}
          <span className="font-mono text-paper/85">-S / -l</span> golden facts 逐字段核对。改动开关得到的是页内教学模拟，不会在浏览器里运行 GNU ld；
          只有 <span className="font-mono text-paper/85">link_overflow.ld</span> 的失败诊断来自构建时真实执行的 ld。
        </p>

        <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-5" role="group" aria-label="脚本预设">
          {PRESET_BUTTONS.map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`preset-${item.id}`}
              aria-pressed={preset === item.id}
              onClick={() => selectPreset(item.id)}
              className={clsx(
                'rounded-xl border px-3 py-2.5 text-left transition-colors',
                preset === item.id
                  ? item.id === 'overflow'
                    ? 'border-danger/50 bg-danger/10'
                    : 'border-code/50 bg-code/10'
                  : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
              )}
            >
              <p
                className={clsx(
                  'font-mono text-[11.5px] font-semibold',
                  preset === item.id ? (item.id === 'overflow' ? 'text-danger' : 'text-code') : 'text-paper',
                )}
              >
                {item.title}
              </p>
              <p className="mt-0.5 text-[10.5px] text-muted">{item.sub}</p>
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <p className="mt-2 font-mono text-[10.5px] text-data">
            当前：自定义配置（开关未匹配任何真实脚本预设，因此没有真实产物可对照）
          </p>
        )}
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        <div className="space-y-4">
          <section className="panel overflow-hidden" data-testid="script-viewer">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 bg-surface-2/60 px-4 py-3">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">Script</p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-muted">{scriptTitle}</p>
              </div>
              {preset === 'default' ? (
                <DemoBadge>结构示意</DemoBadge>
              ) : preset === 'custom' ? (
                <DemoBadge>教学模拟</DemoBadge>
              ) : (
                <RealBadge>真实脚本文件</RealBadge>
              )}
            </header>
            <div className="max-h-[430px] overflow-auto px-2 py-2 font-mono text-[10.5px] leading-[1.6]">
              {scriptText.replace(/\n$/, '').split('\n').map((line, index) => {
                const trimmed = line.trim();
                const isComment =
                  trimmed.startsWith('/*') ||
                  trimmed.startsWith('*') ||
                  trimmed.startsWith('*/') ||
                  trimmed.startsWith('//') ||
                  trimmed.includes('/*');
                return (
                  <div key={index} className="flex items-start gap-2">
                    <span className="w-6 shrink-0 select-none text-right text-[9.5px] text-muted/60">
                      {index + 1}
                    </span>
                    <span
                      className={clsx(
                        'min-w-0 flex-1 whitespace-pre-wrap break-words',
                        isComment ? 'text-muted/70' : 'text-paper/90',
                      )}
                    >
                      {line.length > 0 ? line : ' '}
                    </span>
                  </div>
                );
              })}
            </div>
            {command && (
              <pre className="whitespace-pre-wrap break-all border-t border-line/60 bg-ink/60 px-4 py-2.5 font-mono text-[10px] leading-5 text-muted">
                $ {toSamplePackagePath(command)}
              </pre>
            )}
            {!command && (
              <p className="border-t border-line/60 bg-ink/60 px-4 py-2.5 font-mono text-[10px] leading-5 text-muted">
                # 自定义配置：仅页内模拟，未执行 GNU ld 链接命令
              </p>
            )}
          </section>

          <section className="panel p-4 sm:p-5" data-testid="sandbox-controls" aria-label="布局沙盘开关">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">Sandbox controls</p>
              {controlsDisabled && (
                <span className="font-mono text-[10px] text-muted">默认脚本不可编辑：切到自定义预设后调整</span>
              )}
            </div>
            <div className="mt-3 space-y-2.5">
              <ToggleRow
                id="toggle-separate-pages"
                label="按页分离 .text / .rodata / .data"
                hint="关闭后四节紧凑挤在 0x400000 同一页，PHDRS 与 AT> 失效"
                checked={normalized.separatePages}
                disabled={controlsDisabled}
                onChange={(checked) =>
                  update(
                    checked
                      ? { separatePages: true, explicitPhdrs: true, dataAtRom: false }
                      : { separatePages: false, explicitPhdrs: false, dataAtRom: false },
                  )
                }
              />
              <ToggleRow
                id="toggle-explicit-phdrs"
                label="显式 PHDRS 块"
                hint={
                  normalized.dataAtRom
                    ? 'AT> 需要显式 PHDRS，因此保持开启'
                    : normalized.separatePages
                      ? '关闭后由 ld 按权限自动合成 LOAD 并追加 GNU_STACK'
                      : '未按页分离时没有 PHDRS 可写'
                }
                checked={normalized.explicitPhdrs}
                disabled={controlsDisabled || !normalized.separatePages || normalized.dataAtRom}
                onChange={(checked) => update({ explicitPhdrs: checked })}
              />
              <ToggleRow
                id="toggle-at-rom"
                label=".data 使用 AT> ROM（LMA 留在 ROM）"
                hint={
                  normalized.separatePages
                    ? '打开后 RAM 起点为 0x410000，.bss 自动获得独立 bss PHDR'
                    : '紧凑布局没有独立的 ROM / RAM 区域'
                }
                checked={normalized.dataAtRom}
                disabled={controlsDisabled || !normalized.separatePages}
                onChange={(checked) =>
                  update({ dataAtRom: checked, ...(checked ? { explicitPhdrs: true } : {}) })
                }
              />
            </div>

            <div className="mt-4 border-t border-line/60 pt-3.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">ROM 容量（MEMORY LENGTH）</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="rom-length-normal"
                  aria-pressed={normalized.romLength === ROM_NORMAL_LENGTH}
                  disabled={controlsDisabled}
                  onClick={() => update({ romLength: ROM_NORMAL_LENGTH })}
                  className={clsx(
                    'rounded-lg border px-3 py-1.5 font-mono text-[11px] transition-colors disabled:opacity-50',
                    normalized.romLength === ROM_NORMAL_LENGTH
                      ? 'border-code/45 bg-code/10 text-code'
                      : 'border-line bg-ink/45 text-muted hover:border-line-strong',
                  )}
                >
                  0x2000 · 正常
                </button>
                <button
                  type="button"
                  data-testid="rom-length-small"
                  aria-pressed={normalized.romLength === ROM_SMALL_LENGTH}
                  disabled={controlsDisabled}
                  onClick={() => update({ romLength: ROM_SMALL_LENGTH })}
                  className={clsx(
                    'rounded-lg border px-3 py-1.5 font-mono text-[11px] transition-colors disabled:opacity-50',
                    normalized.romLength === ROM_SMALL_LENGTH
                      ? 'border-danger/50 bg-danger/10 text-danger'
                      : 'border-line bg-ink/45 text-muted hover:border-line-strong',
                  )}
                >
                  0x20 · 故意溢出
                </button>
              </div>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <SimulationSummary
            simulation={simulation}
            preset={preset}
            comparison={comparison}
            realArtifactPath={realArtifact?.artifact.path}
            overflowMatches={overflowMatches}
            realOverflowBytes={realOverflow?.overflowBytes}
            realOverflowSection={realOverflow?.section}
            overflowStderr={preset === 'overflow' ? data.overflowScenario?.stderr : undefined}
            realMergeWarning={realMergeWarning}
          />

          <LanesView simulation={simulation} />
        </div>
      </div>

      <section className="panel overflow-hidden" aria-label="输出节与程序头表">
        <div className="border-b border-line/70 bg-surface-2/60 px-4 py-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">Result tables</p>
          <p className="mt-0.5 text-[12px] text-muted">
            教学模拟输出节（VMA / LMA / 大小 / 权限 / 偏移）与程序头表；用于和真实 readelf -S -l 对照。
          </p>
        </div>
        <div className="space-y-4 p-4">
          <SectionsTable simulation={simulation} />
          <SegmentsTable simulation={simulation} />

          {comparison && realArtifact && (
            <details
              className="rounded-xl border border-line/70 bg-ink/45"
              data-testid="comparison-details"
            >
              <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper marker:text-code">
                逐字段对照：{comparison.matched} / {comparison.total} 项一致（{realArtifact.artifact.path}）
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
                      <tr key={`${check.group}-${check.label}-${index}`} className="border-t border-line/40">
                        <td className="px-3 py-1.5 text-muted">{check.group}</td>
                        <td className="px-3 py-1.5 text-paper/85">{check.label}</td>
                        <td className="px-3 py-1.5 text-code">{check.simulated}</td>
                        <td className="px-3 py-1.5 text-rodata">{check.real}</td>
                        <td className={clsx('px-3 py-1.5', check.match ? 'text-rodata' : 'text-danger')}>
                          {check.match ? '✓' : '✗'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}

          {realArtifact && (
            <details className="rounded-xl border border-line/70 bg-ink/45">
              <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper marker:text-code">
                真实 readelf -lW 原文（{realArtifact.artifact.path}）
              </summary>
              <pre className="max-h-72 overflow-auto whitespace-pre border-t border-line/60 px-3.5 py-2.5 font-mono text-[10.5px] leading-5 text-muted">
                {realArtifact.readelf.programHeaders.trim()}
              </pre>
            </details>
          )}
        </div>
      </section>

      <VersionScriptContrast versionScript={data.versionScript} />

      <section className="rounded-2xl border border-data/25 bg-data/5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] leading-6 text-muted">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-data">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            真实 vs 模拟
          </span>
          <span className="max-w-4xl">
            真实产物：tiny.o、四个 tiny 链接产物及其 readelf facts、四个 .ld 脚本文件、ld 的真实溢出诊断与 RWX 警告。
            教学模拟：按 MEMORY / SECTIONS / PHDRS / AT&gt; 的教学子集预测地址、偏移、段合并与区域溢出；预设结果与真实 readelf 逐字段一致，自定义开关结果仅作预测，不会替代真实 GNU ld。
            第 6 章会接着用这些 PT_LOAD 讲内核如何映射内存。
          </span>
        </div>
      </section>
    </div>
  );
}

function ToggleRow({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      className={clsx(
        'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors',
        checked ? 'border-code/30 bg-code/5' : 'border-line/70 bg-ink/45',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <input
        type="checkbox"
        data-testid={id}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-3.5 w-3.5 accent-[#45c6f0]"
      />
      <span className="min-w-0">
        <span className="block font-mono text-[11.5px] font-medium text-paper">{label}</span>
        <span className="mt-0.5 block text-[11px] leading-5 text-muted">{hint}</span>
      </span>
    </label>
  );
}

function SimulationSummary({
  simulation,
  preset,
  comparison,
  realArtifactPath,
  overflowMatches,
  realOverflowBytes,
  realOverflowSection,
  overflowStderr,
  realMergeWarning,
}: {
  simulation: SimulationResult;
  preset: SandboxPresetId;
  comparison?: ReturnType<typeof compareSimulationWithReal>;
  realArtifactPath?: string;
  overflowMatches: boolean;
  realOverflowBytes?: number;
  realOverflowSection?: string;
  overflowStderr?: string;
  realMergeWarning?: string;
}) {
  const error = simulation.errors[0];
  return (
    <section className="panel space-y-3 p-4 sm:p-5" data-testid="ch05-summary" aria-label="模拟结果摘要">
      {simulation.ok ? (
        <div
          data-testid="ch05-sim-status"
          data-ok="true"
          className="rounded-xl border border-rodata/30 bg-rodata/5 px-3.5 py-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-rodata" aria-hidden="true" />
            <p className="text-[13px] font-semibold text-rodata">
              教学模拟：布局成功{preset === 'custom' ? '（自定义配置）' : ''}
            </p>
            <span className="font-mono text-[10px] text-muted">
              {simulation.segments.length} 个程序头 · {simulation.segments.filter((s) => s.typeName === 'LOAD').length} 个 PT_LOAD
            </span>
          </div>
          <p className="mt-1.5 text-[12px] leading-5 text-muted">
            {simulation.config.separatePages
              ? simulation.config.dataAtRom
                ? '.text/.rodata 在 ROM，.data 的 VMA 在 RAM 0x410000、LMA 在 ROM；.bss 使用独立 bss PHDR。'
                : simulation.config.explicitPhdrs
                  ? 'MEMORY + SECTIONS + 显式 PHDRS：text (RX) / rodata (R) / data+bss (RW) 三个 PT_LOAD 各自按页对齐。'
                  : 'SECTIONS 按页分离但未写 PHDRS：ld 按权限自动合成三个 PT_LOAD，并追加 GNU_STACK。'
              : '紧凑布局：.text/.rodata/.data/.bss 都在同一页，所有节被合并进一个 PT_LOAD。'}
          </p>
        </div>
      ) : (
        <div
          data-testid="ch05-sim-error"
          data-ok="false"
          className="rounded-xl border border-danger/35 bg-danger/5 px-3.5 py-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-danger" aria-hidden="true" />
            <p className="text-[13px] font-semibold text-danger">教学模拟预测：链接失败（region overflow）</p>
          </div>
          {error &&
            (() => {
              const regionOrigin =
                error.region === 'ROM'
                  ? ROM_ORIGIN
                  : simulation.config.dataAtRom
                    ? RAM_LMA_BASE
                    : RAM_BASE;
              const regionLength =
                error.region === 'ROM' ? simulation.config.romLength : RAM_LENGTH;
              return (
                <div className="mt-2 space-y-1 font-mono text-[11px] leading-5 text-paper/85">
                  <p>
                    {`section \`${error.section}' will not fit in region \`${error.region}'`}
                  </p>
                  <p className="text-danger">
                    {`region \`${error.region}' overflowed by ${error.overflowBytes.toString()} bytes`}
                  </p>
                  <p className="text-muted">
                    放不下的节：{error.offendingSections.join('、')}；区域范围 {hexPad(regionOrigin, 8)} –{' '}
                    {hexPad(regionOrigin + regionLength, 8)}
                  </p>
                </div>
              );
            })()}
          <p className="mt-2 text-[12px] leading-5 text-muted">
            教学模拟与 GNU ld 一样：区域容量不足时不会生成可执行文件。到第 2 章文件地图里可以看到正常的 tiny 产物；这里先理解“容量检查发生在布局阶段”。
          </p>
        </div>
      )}

      {simulation.ok && comparison && realArtifactPath && (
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
              ? `✓ 与真实 ${realArtifactPath} 的 readelf -S -l 一致：${comparison.matched} / ${comparison.total} 项字段全部相等（地址、大小、偏移、程序头字段）。`
              : `与真实 ${realArtifactPath} 有 ${comparison.total - comparison.matched} / ${comparison.total} 项字段不一致，请展开下方逐字段对照。`}
          </span>
        </div>
      )}

      {simulation.ok && !comparison && preset === 'custom' && (
        <div
          data-testid="ch05-custom-note"
          className="flex items-start gap-2 rounded-xl border border-data/30 bg-data/5 px-3.5 py-2.5 text-[12px] leading-5 text-data"
        >
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            自定义配置：以上是页内教学模拟预测，没有重新调用 GNU ld 链接；点回任一预设即可与真实 readelf 产物逐字段对照。
          </span>
        </div>
      )}

      {simulation.ok && simulation.warnings.length > 0 && (
        <div
          data-testid="ch05-sim-warning"
          className="rounded-xl border border-data/35 bg-data/5 px-3.5 py-2.5 text-[12px] leading-5"
        >
          <p className="flex items-start gap-2 text-data">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              教学模拟警告：{simulation.warnings[0]}
            </span>
          </p>
          {realMergeWarning && (
            <div className="mt-2 border-t border-data/20 pt-2">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                真实 GNU ld 构建 tiny_merge 时的 stderr
              </p>
              <pre
                data-testid="ch05-real-warning"
                className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-[10.5px] leading-5 text-paper/85"
              >
                {realMergeWarning}
              </pre>
              <p className="mt-1 text-[11.5px] text-rodata">
                ✓ 与真实 ld 警告一致：同一页里的代码与可写数据被合并成 RWE 的 PT_LOAD。
              </p>
            </div>
          )}
        </div>
      )}

      {!simulation.ok && preset === 'overflow' && overflowStderr && (
        <div
          data-testid="ch05-real-check"
          className={clsx(
            'rounded-xl border px-3.5 py-3 text-[12px] leading-5',
            overflowMatches
              ? 'border-rodata/30 bg-rodata/5 text-rodata'
              : 'border-danger/30 bg-danger/5 text-danger',
          )}
        >
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {overflowMatches
                ? `✓ 与真实 ld 诊断一致：section \`${realOverflowSection ?? '.text'}' will not fit in region \`ROM'，region \`ROM' overflowed by ${realOverflowBytes} bytes。`
                : '教学模拟的错误类型 / 溢出字节数与真实 ld 诊断不一致，请检查。'}
            </span>
          </p>
          <div className="mt-2 border-t border-line/40 pt-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
              真实 GNU ld 输出（stderr，退出码 {dataExitCode(overflowStderr)}）
            </p>
            <pre
              data-testid="ch05-ld-stderr"
              className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-[10.5px] leading-5 text-paper/85"
            >
              {overflowStderr.trim()}
            </pre>
          </div>
        </div>
      )}

      {!simulation.ok && preset !== 'overflow' && (
        <div
          data-testid="ch05-custom-error-note"
          className="flex items-start gap-2 rounded-xl border border-data/30 bg-data/5 px-3.5 py-2.5 text-[12px] leading-5 text-data"
        >
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            当前错误是页内教学模拟对自定义配置的预测（未重新运行 ld）。选择 <span className="font-mono">link_overflow.ld</span>{' '}
            预设可对照真实构建时记录的 ld 诊断。
          </span>
        </div>
      )}
    </section>
  );
}

function dataExitCode(stderr: string): string {
  // The scenario record always exits 1 for GNU ld link failures; the stderr itself contains collect2's line.
  return stderr.includes('collect2: error: ld returned 1 exit status') ? '1' : '非 0';
}

function LanesView({ simulation }: { simulation: SimulationResult }) {
  return (
    <section className="panel p-4 sm:p-5" data-testid="ch05-lanes" aria-label="区域布局视图">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">Layout sandbox</p>
        <span className="font-mono text-[10px] text-muted">按地址顺序排列；虚线块表示地址空隙或 LMA 加载镜像</span>
      </div>
      <div className="mt-3 space-y-3">
        {simulation.lanes.map((lane) => (
          <LaneCard key={lane.id} lane={lane} simulation={simulation} />
        ))}
      </div>
    </section>
  );
}

function LaneCard({ lane, simulation }: { lane: SandboxLane; simulation: SimulationResult }) {
  const laneEnd = lane.origin + lane.length;
  const overflow = simulation.errors.some((error) => error.region === lane.id);
  return (
    <div
      className="rounded-xl border border-line/75 bg-ink/45 p-3"
      data-testid={`lane-${lane.id}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-mono text-[10.5px] text-paper/85">{lane.title}</p>
        <span
          className={clsx(
            'font-mono text-[9.5px]',
            overflow ? 'text-danger' : 'text-muted',
          )}
        >
          {lane.blocks.length} 个块 · 结束 {hexPad(laneEnd, 8)}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {lane.blocks.length === 0 && (
          <span className="rounded-lg border border-dashed border-line px-2.5 py-1.5 font-mono text-[10px] text-muted">
            未放置任何节
          </span>
        )}
        {lane.blocks.map((block, index) => {
          const previous = index > 0 ? lane.blocks[index - 1] : undefined;
          const gap = previous
            ? block.addr - (previous.addr + previous.size)
            : block.addr - lane.origin;
          const beyond =
            block.addr < lane.origin || block.addr + block.size > laneEnd;
          return (
            <span key={`${block.kind}-${block.name}-${block.addr}`} className="contents">
              <span
                data-lane-block={block.name}
                data-lane-id={lane.id}
                className={clsx(
                  'inline-flex flex-col rounded-lg border px-2 py-1.5 font-mono text-[10px] leading-4',
                  blockTone(block),
                  beyond && overflow && 'border-danger/60 ring-1 ring-danger/30',
                )}
              >
                <span className="flex items-center gap-1.5 font-semibold">
                  {block.name}
                  {block.kind === 'lma' && (
                    <span className="rounded border border-data/40 px-1 text-[8.5px]">AT&gt; LMA</span>
                  )}
                  {block.kind === 'headers' && (
                    <span className="rounded border border-line px-1 text-[8.5px] text-muted">file only</span>
                  )}
                </span>
                <span className="text-[9.5px] opacity-80">
                  {hexPad(block.addr, 8)} · {hexPad(block.size)}
                </span>
                {block.detail && <span className="max-w-[200px] text-[9px] text-muted">{block.detail}</span>}
              </span>
              {gap > 0n && (
                <span className="rounded border border-dashed border-line px-1.5 py-1 font-mono text-[9px] text-muted/80">
                  gap 0x{gap.toString(16)}
                </span>
              )}
              {gap < 0n && (
                <span className="rounded border border-danger/50 bg-danger/10 px-1.5 py-1 font-mono text-[9px] text-danger">
                  overlap 0x{(-gap).toString(16)}
                </span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function SectionsTable({ simulation }: { simulation: SimulationResult }) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-wider text-muted">输出节（教学模拟）</p>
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
                  <span className="text-paper/85">{pfLabel(section.pfFlags)}</span> · {section.pfFlags}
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
        注意：.bss 的 sh_offset 在 GNU ld 中只是占位值（不占文件字节），所以逐字段对照时只比较 VMA / LMA / 大小 / 权限与程序头。
      </p>
    </div>
  );
}

function SegmentsTable({ simulation }: { simulation: SimulationResult }) {
  if (simulation.segments.length === 0) {
    return (
      <div>
        <p className="font-mono text-[10px] uppercase tracking-wider text-muted">程序头表（教学模拟）</p>
        <p className="mt-1.5 rounded-xl border border-danger/25 bg-danger/5 px-3.5 py-2.5 text-[12px] text-danger">
          链接失败：没有生成程序头表（与真实 ld 失败时不产生输出文件一致）。
        </p>
      </div>
    );
  }
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-wider text-muted">程序头表（教学模拟）</p>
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
                    <span className="mt-0.5 block text-[9px] font-sans text-muted">{segment.note}</span>
                  )}
                </td>
                <td className="px-2.5 py-2">
                  <span className="text-paper/85">{pfLabel(segment.pfFlags)}</span>
                  <span className="ml-1 text-[9px] text-muted">{segment.pfFlags}</span>
                </td>
                <td className="px-2.5 py-2 text-paper/80">{hexPad(segment.offset, 6)}</td>
                <td
                  className={clsx(
                    'px-2.5 py-2',
                    segment.vaddr === segment.paddr ? 'text-paper/80' : 'text-code',
                  )}
                >
                  {hexPad(segment.vaddr, 8)}
                </td>
                <td
                  className={clsx(
                    'px-2.5 py-2',
                    segment.vaddr === segment.paddr ? 'text-muted' : 'text-data',
                  )}
                >
                  {hexPad(segment.paddr, 8)}
                </td>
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

function VersionScriptContrast({ versionScript }: { versionScript?: string }) {
  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="ch05-contrast-title">
      <SectionHeading
        eyebrow="Naming trap"
        title="链接控制脚本 ≠ 版本脚本：都叫 .ld / .map，但改的是完全不同的东西"
        description="两者都交给 GNU ld，命令行选项却不同：-T 决定地址、输出节与段；--version-script 只决定共享库里哪些符号以什么版本名导出。"
        right={
          <span className="mono-chip">
            <ScrollText className="h-3 w-3" aria-hidden="true" />
            真实文件对照
          </span>
        }
      />
      <div id="ch05-contrast-title" className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-data/30 bg-data/5 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <RealBadge>链接控制脚本</RealBadge>
            <span className="font-mono text-[10px] text-muted">-Wl,-T,link_flat.ld</span>
          </div>
          <h3 className="mt-2.5 text-[15px] font-semibold text-paper">Linker control script</h3>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-muted">
            <li>· 作用对象：输出文件布局——MEMORY 区域、SECTIONS 输出节与输入节匹配、PHDRS 段声明、AT&gt; 的 LMA、ALIGN。</li>
            <li>· 影响：节的 VMA/LMA、文件偏移、PT_LOAD 数量与权限、是否合并成 RWX。</li>
            <li>· 真实文件：<span className="font-mono text-paper/80">src/tiny/link_flat.ld / link_lma.ld / link_merge.ld / link_overflow.ld</span>。</li>
            <li>· 本页沙盘建模的正是这一种；真实产物见上方的 tiny 家族。</li>
          </ul>
          <Link
            to="/ch/02?artifact=tiny%2Ftiny_flat"
            className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-data hover:underline"
          >
            去第 2 章打开 tiny_flat 文件地图
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="rounded-xl border border-dyn/30 bg-dyn/5 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <RealBadge>版本脚本</RealBadge>
            <span className="font-mono text-[10px] text-muted">-Wl,--version-script=greet.map</span>
          </div>
          <h3 className="mt-2.5 text-[15px] font-semibold text-paper">Version script</h3>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-muted">
            <li>· 作用对象：共享库导出的符号与版本节点（这里是 GREET_1.0），产生 .gnu.version_d / .gnu.version_r 等动态表。</li>
            <li>· 不影响：MEMORY / SECTIONS / 地址布局 / PT_LOAD 结构；libgreet.so.1 的段布局与它无关。</li>
            <li>· 真实文件：<span className="font-mono text-paper/80">src/greet/greet.map</span>，在构建 libgreet.so.1 时由 --version-script 传入。</li>
            <li>· 第 7 章会专门拆解 SONAME 与符号版本；这里先把它和链接控制脚本分开。</li>
          </ul>
          {versionScript && (
            <pre className="mt-3 max-h-44 overflow-auto rounded-lg border border-dyn/20 bg-ink/65 px-3 py-2 font-mono text-[10px] leading-5 text-paper/80">
              {versionScript.trim()}
            </pre>
          )}
          <Link
            to="/ch/02?artifact=greet%2Flibgreet.so.1"
            className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-dyn hover:underline"
          >
            去第 2 章看 libgreet.so.1 的 .gnu.version_d
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
      <p className="mt-3 flex items-start gap-2 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-2.5 text-[12px] leading-5 text-muted">
        <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-code" aria-hidden="true" />
        <span>
          记忆要点：看到 <span className="font-mono text-paper/85">-T</span> 或 <span className="font-mono text-paper/85">MEMORY / SECTIONS / PHDRS</span>，就是链接控制脚本，改布局；
          看到 <span className="font-mono text-paper/85">--version-script</span> 或 <span className="font-mono text-paper/85">global: / local:</span> 版本节点，就是符号版本脚本，改导出与版本名。
        </span>
      </p>
    </section>
  );
}
