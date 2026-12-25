import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { bytesHex, hexPad } from '../../lib/format';
import { usePrefersReducedMotion } from '../chapter06/usePrefersReducedMotion';
import {
  buildPltModel,
  buildPltTimeline,
  computePagePerms,
  findPltCallSites,
  gotStateAtStep,
  pagePermFor,
  summarizeDynamic,
  type CallSite,
  type DynElfInput,
  type PltEntry,
  type PltModel,
  type PltNodeId,
  type PltTimelineStep,
  type StepLayer,
} from './dynModel';
import type { DynData } from './useDynData';

const C = {
  ink: '#071016',
  surface: '#0c1a23',
  line: '#1e3a47',
  lineStrong: '#2b5263',
  paper: '#e8f1f2',
  muted: '#8aa3ad',
  code: '#45c6f0',
  rodata: '#67d99a',
  data: '#f2b45c',
  dyn: '#e66fd0',
  danger: '#ff7a6b',
};

const MONO = '"SFMono-Regular", Menlo, Monaco, Consolas, monospace';

type BinaryOption = {
  id: 'greet_lazy' | 'greet' | 'greet_norelro' | 'greet_nopie';
  mode: string;
  blurb: string;
};

const BINARY_OPTIONS: BinaryOption[] = [
  { id: 'greet_lazy', mode: 'lazy · partial RELRO', blurb: 'DT_RUNPATH=$ORIGIN，.got.plt 可写' },
  { id: 'greet', mode: 'NOW · full RELRO', blurb: 'BIND_NOW，GOT 整页只读' },
  { id: 'greet_norelro', mode: 'lazy · no RELRO', blurb: '无 PT_GNU_RELRO，GOT 页一直可写' },
  { id: 'greet_nopie', mode: 'NOW · full RELRO · no-PIE', blurb: 'ET_EXEC，固定地址 0x40xxxx' },
];

const SYMBOL_OPTIONS = ['greet', 'printf', 'greet_version'] as const;
type SymbolName = (typeof SYMBOL_OPTIONS)[number];

type EdgeDef = { id: string; d: string; tone: string };

const EDGES: EdgeDef[] = [
  { id: 'main->pltsec', d: 'M 170 72 L 220 72', tone: C.code },
  { id: 'pltsec->got', d: 'M 390 72 L 440 72', tone: C.code },
  { id: 'got->lib', d: 'M 630 72 L 690 72', tone: C.rodata },
  { id: 'got->plt', d: 'M 505 104 C 505 152 340 148 305 200', tone: C.dyn },
  { id: 'plt->plt0', d: 'M 390 232 L 440 232', tone: C.dyn },
  { id: 'plt0->resolver', d: 'M 590 232 L 640 232', tone: C.dyn },
  { id: 'resolver->got', d: 'M 665 200 C 640 140 570 140 535 104', tone: C.dyn },
  { id: 'resolver->lib', d: 'M 750 200 C 800 175 850 145 850 104', tone: C.rodata },
  { id: 'lib->main', d: 'M 720 40 C 560 6 240 6 95 40', tone: C.muted },
  { id: 'loader->got', d: 'M 880 200 C 870 160 680 140 600 104', tone: C.data },
];

function layerTone(layer: StepLayer): string {
  if (layer === '真实 ELF 字节') return 'border-rodata/40 bg-rodata/10 text-rodata';
  if (layer === '参考实现') return 'border-code/40 bg-code/10 text-code';
  return 'border-data/40 bg-data/10 text-data';
}

function shortTarget(text: string): string {
  return text
    .replace(' (base + ', ' + ')
    .replace('（运行时地址，示意）', '')
    .replace(/\)$/, '');
}

function gotSlotShort(text: string | undefined): string {
  if (!text) return '—';
  if (text.startsWith('0x')) return text;
  return shortTarget(text);
}

function activeEdgesForStep(step: PltTimelineStep | undefined): Set<string> {
  return new Set(step?.activeEdges ?? []);
}

function edgeStroke(active: boolean): string {
  return active ? C.code : C.line;
}

function NodeBox({
  node,
  x,
  y,
  w,
  h,
  title,
  sub,
  tone,
  active,
}: {
  node: PltNodeId;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub: string;
  tone: string;
  active: boolean;
}) {
  return (
    <g data-testid={`plt-node-${node}`} data-active={active ? 'true' : 'false'}>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={10}
        fill={active ? '#102b38' : C.surface}
        stroke={active ? tone : C.lineStrong}
        strokeWidth={active ? 2 : 1.2}
      />
      <text x={x + 12} y={y + 25} fill={active ? C.paper : C.paper} fontSize="12.5" fontWeight="600" fontFamily={MONO}>
        {title}
      </text>
      <text x={x + 12} y={y + 45} fill={active ? tone : C.muted} fontSize="10" fontFamily={MONO}>
        {sub}
      </text>
    </g>
  );
}

function PltSwitchboard({
  step,
  entry,
  model,
  gotState,
  callSite,
}: {
  step: PltTimelineStep | undefined;
  entry: PltEntry;
  model: PltModel;
  gotState: Record<number, string>;
  callSite: CallSite | undefined;
}) {
  const activeNode = step?.activeNode;
  const activeEdges = activeEdgesForStep(step);
  const slotText = gotSlotShort(gotState[entry.gotSlotIndex]);
  const callAddr = callSite ? hexPad(callSite.address) : '—';

  const summary = step
    ? `${step.title}。当前高亮节点 ${activeNode ?? '无'}，激活路径 ${[...activeEdges].join('、') || '无'}。`
    : 'PLT/GOT 电话交换台';

  return (
    <div className="overflow-x-auto" data-testid="plt-switchboard" data-active-node={activeNode ?? 'none'}>
      <p className="mb-2 text-[11px] leading-5 text-muted lg:hidden">
        交换台较宽：可在框内左右滑动；当前步骤与 GOT 数值在下方时间线和表格中同步。
      </p>
      <svg
        viewBox="0 0 1000 300"
        className="block h-auto w-full min-w-[880px]"
        role="img"
        aria-label={summary}
      >
        <defs>
          <marker id="plt-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={C.lineStrong} />
          </marker>
          <marker id="plt-arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={C.code} />
          </marker>
        </defs>

        <text x="20" y="22" fill={C.muted} fontSize="10" fontFamily={MONO}>
          {model.bindNow ? 'BIND_NOW：装载时解析，运行时直达' : 'lazy：首次调用绕行 .plt → resolver → 回填 GOT'}
        </text>

        {EDGES.map((edge) => {
          const active = activeEdges.has(edge.id);
          return (
            <path
              key={edge.id}
              d={edge.d}
              fill="none"
              stroke={edgeStroke(active)}
              strokeWidth={active ? 2.4 : 1.2}
              strokeOpacity={active ? 0.95 : 0.75}
              markerEnd={active ? 'url(#plt-arrow-active)' : 'url(#plt-arrow)'}
              className={active ? 'flow-line' : undefined}
              data-edge={edge.id}
              data-active={active ? 'true' : 'false'}
            />
          );
        })}

        <NodeBox
          node="main"
          x={20}
          y={40}
          w={150}
          h={64}
          title="调用点"
          sub={callAddr}
          tone={C.code}
          active={activeNode === 'main'}
        />
        <NodeBox
          node="pltsec"
          x={220}
          y={40}
          w={170}
          h={64}
          title={entry.pltSecStub ? '.plt.sec 桩' : '.plt 桩'}
          sub={entry.pltSecStub ? `${hexPad(entry.pltSecStub)} · ${entry.symbolName}@plt` : entry.symbolName}
          tone={C.code}
          active={activeNode === 'pltsec'}
        />
        <NodeBox
          node="got"
          x={440}
          y={40}
          w={190}
          h={64}
          title={`GOT 槽 ${hexPad(entry.relOffset)}`}
          sub={gotSlotShort(slotText).slice(0, 26)}
          tone={C.dyn}
          active={activeNode === 'got'}
        />
        <NodeBox
          node="lib"
          x={690}
          y={40}
          w={290}
          h={64}
          title={`${entry.resolvedTarget.module}!${entry.symbolName}`}
          sub={
            entry.resolvedTarget.valueOffset !== undefined
              ? `真实 st_value ${hexPad(entry.resolvedTarget.valueOffset)} · 运行时基址 + 偏移`
              : 'libc 运行时地址（示意，不写死数值）'
          }
          tone={C.rodata}
          active={activeNode === 'lib'}
        />
        <NodeBox
          node="plt"
          x={220}
          y={200}
          w={170}
          h={64}
          title=".plt 推索引桩"
          sub={entry.pltPushStub ? `${hexPad(entry.pltPushStub)} · push ${entry.index}` : '—'}
          tone={C.dyn}
          active={activeNode === 'plt'}
        />
        <NodeBox
          node="plt0"
          x={440}
          y={200}
          w={150}
          h={64}
          title="PLT0"
          sub={model.plt0 ? `${hexPad(model.plt0.address)} · link_map` : '—'}
          tone={C.dyn}
          active={activeNode === 'plt0'}
        />
        <NodeBox
          node="resolver"
          x={640}
          y={200}
          w={170}
          h={64}
          title="_dl_runtime_resolve"
          sub="参考实现 · 简化"
          tone={C.danger}
          active={activeNode === 'resolver'}
        />
        <NodeBox
          node="relro"
          x={840}
          y={200}
          w={140}
          h={64}
          title="RELRO"
          sub={model.entries.length > 0 ? `页 ${entry.page !== undefined ? hexPad(entry.page) : '—'} → ${entry.permsAfter}` : '—'}
          tone={C.data}
          active={activeNode === 'relro' || activeNode === 'loader'}
        />
      </svg>
    </div>
  );
}

function PltBytesPanel({
  input,
  entry,
  model,
  step,
}: {
  input: DynElfInput;
  entry: PltEntry;
  model: PltModel;
  step: PltTimelineStep | undefined;
}) {
  const kind = step?.id;
  const highlightPlt0 = kind === 'plt0';
  const highlightPush = kind === 'plt-push' || kind === 'plt0';
  const highlightSec = kind === 'plt-sec' || kind === 'got-jump' || kind === 'got-direct';
  const gotBytes =
    entry.gotSlotFileOffset !== undefined
      ? bytesHex(input.bytes.subarray(entry.gotSlotFileOffset, entry.gotSlotFileOffset + 8))
      : '—';

  return (
    <div className="space-y-3" data-testid="plt-bytes">
      <div
        className={clsx(
          'rounded-xl border p-3 transition-colors',
          highlightSec ? 'border-code/50 bg-code/5' : 'border-line/70 bg-ink/40',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-code">
            .plt.sec 桩 {entry.symbolName}@plt {entry.pltSecStub ? hexPad(entry.pltSecStub) : ''}
          </span>
          <span className="font-mono text-[10px] text-muted">16 字节 · 真实文件</span>
        </div>
        <p className="mt-1.5 break-all font-mono text-[11px] leading-5 text-paper/90">
          {entry.pltSecBytes ? bytesHex(entry.pltSecBytes) : '—'}
        </p>
        <p className="mt-1 text-[11px] leading-5 text-muted">
          <span className="font-mono text-code">f3 0f 1e fa</span> = endbr64；
          <span className="font-mono text-dyn">ff 25 rel32</span> = jmp QWORD PTR [rip+rel32]，目标为 GOT 槽{' '}
          <span className="font-mono text-paper">{hexPad(entry.relOffset)}</span>。
        </p>
      </div>

      <div
        className={clsx(
          'rounded-xl border p-3 transition-colors',
          highlightPush || highlightPlt0 ? 'border-dyn/50 bg-dyn/5' : 'border-line/70 bg-ink/40',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-dyn">
            .plt 推索引桩 {entry.pltPushStub ? hexPad(entry.pltPushStub) : ''} · push {entry.index}
          </span>
          <span className="font-mono text-[10px] text-muted">16 字节 · 真实文件</span>
        </div>
        <p className="mt-1.5 break-all font-mono text-[11px] leading-5 text-paper/90">
          {entry.pltPushBytes ? bytesHex(entry.pltPushBytes) : '—'}
        </p>
        <div className="mt-2 border-t border-line/50 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-dyn">
              PLT0 {model.plt0 ? hexPad(model.plt0.address) : ''}
            </span>
            <span className="font-mono text-[10px] text-muted">
              push [{model.plt0 ? hexPad(model.plt0.pushTarget) : '—'}] → jmp [{model.plt0 ? hexPad(model.plt0.jumpTarget) : '—'}]
            </span>
          </div>
          <p className="mt-1 break-all font-mono text-[11px] leading-5 text-paper/90">
            {model.plt0 ? bytesHex(model.plt0.bytes) : '—'}
          </p>
        </div>
      </div>

      <div
        className={clsx(
          'rounded-xl border p-3 transition-colors',
          kind === 'got-jump' || kind === 'write-got' || kind === 'got-direct' || kind === 'now-load'
            ? 'border-data/50 bg-data/5'
            : 'border-line/70 bg-ink/40',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-data">
            GOT 槽 {hexPad(entry.relOffset)} 文件字节
          </span>
          <span className="font-mono text-[10px] text-muted">
            文件偏移 {entry.gotSlotFileOffset !== undefined ? hexPad(entry.gotSlotFileOffset) : '—'}
          </span>
        </div>
        <p className="mt-1.5 break-all font-mono text-[11px] leading-5 text-paper/90">{gotBytes}</p>
        <p className="mt-1 text-[11px] leading-5 text-muted">
          小端 8 字节初值 ={' '}
          <span className="font-mono text-paper">
            {entry.initialGotValue !== undefined ? hexPad(entry.initialGotValue, 8) : '—'}
          </span>
          {entry.initialGotMatchesPltPush ? '，正好等于 .plt 推索引桩地址（还没解析）。' : '。'}
        </p>
      </div>
    </div>
  );
}

function RelocTable({
  input,
  entry,
  model,
  activeIndex,
}: {
  input: DynElfInput;
  entry: PltEntry;
  model: PltModel;
  activeIndex: number;
}) {
  const relaDyn = input.elf.relocations.find((section) => section.sectionName === '.rela.dyn');
  return (
    <div data-testid="plt-reloc-table">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[12.5px] font-semibold text-paper">.rela.plt 重定位表（JUMP_SLOT）</h4>
        <span className="mono-chip">DT_JMPREL → 真实重定位节</span>
      </div>
      <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
      <table className="w-full min-w-[640px] border-collapse text-left font-mono text-[10.5px]">
        <thead className="bg-surface-2/60 text-[9.5px] uppercase tracking-wider text-muted">
          <tr>
            <th className="px-2.5 py-1.5 font-medium">idx</th>
            <th className="px-2.5 py-1.5 font-medium">r_offset</th>
            <th className="px-2.5 py-1.5 font-medium">类型</th>
            <th className="px-2.5 py-1.5 font-medium">符号（.dynsym + 版本）</th>
            <th className="px-2.5 py-1.5 font-medium">.plt.sec</th>
            <th className="px-2.5 py-1.5 font-medium">初值</th>
          </tr>
        </thead>
        <tbody>
          {model.entries.map((item) => {
            const active = item.index === activeIndex;
            const isSelected = item.index === entry.index;
            return (
              <tr
                key={item.index}
                data-testid={`plt-reloc-row-${item.index}`}
                className={clsx(
                  'border-t border-line/40',
                  active ? 'bg-dyn/10' : isSelected ? 'bg-surface-2/40' : '',
                )}
              >
                <td className={clsx('px-2.5 py-1.5', active ? 'text-dyn' : 'text-muted')}>{item.index}</td>
                <td className="px-2.5 py-1.5 text-paper/90">{hexPad(item.relOffset, 8)}</td>
                <td className="px-2.5 py-1.5 text-dyn">{item.relocationTypeName}</td>
                <td className="px-2.5 py-1.5 text-paper/90">{item.symbolDisplayName}</td>
                <td className="px-2.5 py-1.5 text-code">{item.pltSecStub ? hexPad(item.pltSecStub) : '—'}</td>
                <td className="px-2.5 py-1.5 text-muted">
                  {item.initialGotValue !== undefined ? hexPad(item.initialGotValue, 8) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-muted">
        `.rela.plt` 的 r_offset 是 GOT 槽的虚拟地址；重定位索引就是 `.plt` 推索引桩 push 的立即数。切换上方二进制时，可对比
        greet（NOW/full RELRO，槽在 0x3fc0 起）与 greet_lazy（lazy/partial RELRO，槽在 0x4000 起）的 r_offset 差异。
      </p>

      <div className="mt-4 border-t border-line/50 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[12px] font-semibold text-paper">
            .rela.dyn 非 PLT 重定位（{relaDyn ? relaDyn.entries.length : 0} 项 · 装载时由 ld.so 处理）
          </h4>
          <span className="mono-chip">DT_RELA / DT_RELASZ</span>
        </div>
        {relaDyn && relaDyn.entries.length > 0 ? (
          <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
            <table className="w-full min-w-[620px] border-collapse text-left font-mono text-[10.5px]">
              <thead className="bg-surface-2/60 text-[9.5px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-2.5 py-1.5 font-medium">#</th>
                  <th className="px-2.5 py-1.5 font-medium">r_offset</th>
                  <th className="px-2.5 py-1.5 font-medium">类型</th>
                  <th className="px-2.5 py-1.5 font-medium">符号 / 版本</th>
                  <th className="px-2.5 py-1.5 font-medium">r_addend</th>
                </tr>
              </thead>
              <tbody>
                {relaDyn.entries.map((relocation) => (
                  <tr key={relocation.index} className="border-t border-line/40">
                    <td className="px-2.5 py-1.5 text-muted">{relocation.index}</td>
                    <td className="px-2.5 py-1.5 text-paper/90">{hexPad(relocation.offset, 8)}</td>
                    <td
                      className={clsx(
                        'px-2.5 py-1.5',
                        relocation.typeName === 'R_X86_64_RELATIVE'
                          ? 'text-rodata'
                          : relocation.typeName === 'R_X86_64_IRELATIVE'
                            ? 'text-danger'
                            : 'text-dyn',
                      )}
                    >
                      {relocation.typeName}
                    </td>
                    <td className="px-2.5 py-1.5 text-paper/90">
                      {relocation.symbolDisplayName ?? relocation.symbolName ?? '（相对重定位，无符号）'}
                    </td>
                    <td className="px-2.5 py-1.5 text-muted">
                      {relocation.addend !== 0n ? `0x${relocation.addend.toString(16)}` : '0'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-[11px] leading-5 text-muted">该样本没有 `.rela.dyn`。</p>
        )}
        <p className="mt-1.5 text-[11px] leading-5 text-muted">
          `.rela.dyn` 与惰性绑定无关：`R_X86_64_GLOB_DAT`（如 `__libc_start_main` / `__cxa_finalize` 的 GOT 槽）、
          `R_X86_64_RELATIVE`（`.init_array` / `.fini_array` / `__dso_handle` 指针加上装载基址）等都在装载时处理；样本里只有 IFUNC 示例会出现
          `R_X86_64_IRELATIVE`（见下方扩展卡片）。
        </p>
      </div>
    </div>
  );
}

function GotTable({
  model,
  input,
  gotState,
  activeSlotIndex,
  step,
}: {
  model: PltModel;
  input: DynElfInput;
  gotState: Record<number, string>;
  activeSlotIndex: number | undefined;
  step: PltTimelineStep | undefined;
}) {
  const perms = computePagePerms(input.elf);
  const rows: Array<{
    slotIndex: number;
    address: number;
    label: string;
    fileValue: string;
    currentValue: string;
    note: string;
    permsAfter: string;
    entry?: PltEntry;
  }> = [
    ...model.reservedGot.map((slot) => {
      const page = pagePermFor(perms, slot.address);
      return {
        slotIndex: slot.index,
        address: slot.address,
        label: `GOT[${slot.index}] · ${slot.label}`,
        fileValue: slot.fileValue !== undefined ? hexPad(slot.fileValue, 8) : '—',
        currentValue:
          slot.fileValue !== undefined
            ? slot.index === 0
              ? hexPad(slot.fileValue, 8)
              : `${hexPad(slot.fileValue, 8)}（装载时写入 ${slot.label}）`
            : '—',
        note: slot.note,
        permsAfter: page?.after ?? '—',
      };
    }),
    ...model.entries.map((entry) => {
      const current = gotState[entry.gotSlotIndex] ?? (entry.initialGotValue !== undefined ? hexPad(entry.initialGotValue, 8) : '—');
      return {
        slotIndex: entry.gotSlotIndex,
        address: entry.relOffset,
        label: `GOT[${entry.gotSlotIndex}] · ${entry.symbolDisplayName}`,
        fileValue: entry.initialGotValue !== undefined ? hexPad(entry.initialGotValue, 8) : '—',
        currentValue: current,
        note: `页面权限 ${entry.permsBefore} → ${entry.permsAfter}${entry.inRelro ? '（RELRO）' : ''}`,
        permsAfter: entry.permsAfter,
        entry,
      };
    }),
  ];

  return (
    <div data-testid="plt-got-table">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[12.5px] font-semibold text-paper">GOT 槽：文件初值 vs 当前步骤状态</h4>
        <span className="mono-chip">PLTGOT {model.pltGot !== undefined ? hexPad(model.pltGot) : '—'}</span>
      </div>
      <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
        <table className="w-full min-w-[620px] border-collapse text-left font-mono text-[10.5px]">
          <thead className="bg-surface-2/60 text-[9.5px] uppercase tracking-wider text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">槽</th>
              <th className="px-3 py-2 font-medium">地址</th>
              <th className="px-3 py-2 font-medium">文件初值</th>
              <th className="px-3 py-2 font-medium">当前值（步骤 {step ? step.id : '—'}）</th>
              <th className="px-3 py-2 font-medium">页权限</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const active = row.slotIndex === activeSlotIndex;
              return (
                <tr
                  key={row.slotIndex}
                  data-testid={`got-row-${row.slotIndex}`}
                  title={row.note}
                  className={clsx('border-t border-line/40', active ? 'bg-dyn/10' : '')}
                >
                  <td className={clsx('px-3 py-1.5', active ? 'text-dyn' : 'text-paper/85')}>{row.label}</td>
                  <td className="px-3 py-1.5 text-muted">{hexPad(row.address, 8)}</td>
                  <td className="px-3 py-1.5 text-muted">{row.fileValue}</td>
                  <td className={clsx('px-3 py-1.5', row.currentValue.startsWith('0x') ? 'text-paper/85' : 'text-rodata')}>
                    {row.currentValue}
                  </td>
                  <td
                    className={clsx(
                      'px-3 py-1.5',
                      row.permsAfter.includes('w') ? 'text-data' : 'text-rodata',
                    )}
                  >
                    {row.permsAfter}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-[11px] leading-5 text-muted">
        GOT[0]–GOT[2] 是保留槽：GOT[0] 指向 `.dynamic`（文件里可核对真实值），GOT[1] / GOT[2] 由 ld.so
        在装载时写入 link_map 与解析器地址（参考实现）。JUMP_SLOT 槽的文件初值都是真实 `.plt` 桩地址。
      </p>
    </div>
  );
}

function PermsPanel({ input, entry }: { input: DynElfInput; entry: PltEntry }) {
  const perms = computePagePerms(input.elf);
  const summary = summarizeDynamic(input.elf);
  const rwPages = perms.pages.filter((page) => page.before.includes('w'));
  return (
    <div data-testid="plt-perms">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[12.5px] font-semibold text-paper">GOT 页权限与 RELRO</h4>
        <div className="flex flex-wrap gap-1.5">
          {summary.bindNow ? (
            summary.bindNowReasons.map((reason) => (
              <span key={reason} className="mono-chip text-dyn">
                {reason}
              </span>
            ))
          ) : (
            <span className="mono-chip">无 BIND_NOW</span>
          )}
        </div>
      </div>
      <div className="mt-2 grid gap-2 font-mono text-[10.5px] text-muted sm:grid-cols-2">
        <span>
          PT_GNU_RELRO:{' '}
          <span className={perms.relro.present ? 'text-paper' : 'text-muted'}>
            {perms.relro.present
              ? `${hexPad(perms.relro.rawStart ?? 0)} + ${hexPad(perms.relro.memsz ?? 0)}`
              : '不存在'}
          </span>
        </span>
        <span>
          mprotect 页范围:{' '}
          <span className={perms.relro.present ? 'text-paper' : 'text-muted'}>
            {perms.relro.present && perms.relro.protectStart !== undefined && perms.relro.protectEnd !== undefined
              ? `[${hexPad(perms.relro.protectStart)}, ${hexPad(perms.relro.protectEnd)}) → r--p`
              : '—'}
          </span>
        </span>
      </div>
      <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
        <table className="w-full min-w-[520px] border-collapse text-left font-mono text-[10.5px]">
          <thead className="bg-surface-2/60 text-[9.5px] uppercase tracking-wider text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">可写页</th>
              <th className="px-3 py-2 font-medium">PT_LOAD</th>
              <th className="px-3 py-2 font-medium">RELRO 后</th>
              <th className="px-3 py-2 font-medium">说明</th>
            </tr>
          </thead>
          <tbody>
            {rwPages.map((page) => {
              const isSlotPage = entry.page === page.start;
              const holdsSlot =
                page.start <= entry.relOffset && entry.relOffset < page.end;
              return (
                <tr
                  key={page.start}
                  className={clsx('border-t border-line/40', holdsSlot ? 'bg-dyn/10' : '')}
                >
                  <td className={clsx('px-3 py-1.5', holdsSlot ? 'text-dyn' : 'text-paper/85')}>
                    {hexPad(page.start, 6)}–{hexPad(page.end, 6)}
                  </td>
                  <td className="px-3 py-1.5 text-data">{page.before}</td>
                  <td className={clsx('px-3 py-1.5', page.after.includes('w') ? 'text-data' : 'text-rodata')}>
                    {page.after}
                  </td>
                  <td className="px-3 py-1.5 font-sans text-[11px] text-muted">
                    {holdsSlot
                      ? `当前 GOT 槽 ${hexPad(entry.relOffset)}${isSlotPage ? '' : ''}（${page.inRelro ? '在 RELRO 页内' : '不在 RELRO 范围内'}）`
                      : page.inRelro
                        ? 'RELRO 覆盖：装载期写完后只读'
                        : '可写数据页（如 .data）'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-[11px] leading-5 text-muted">
        PT_LOAD 权限来自真实程序头；“mprotect 后变成 r--p” 是 glibc ld.so 参考实现。partial RELRO
        只保护 `.got` 与 GOT 保留槽所在页，`.got.plt` 的 JUMP_SLOT 落在下一页所以仍可写；full RELRO 把
        JUMP_SLOT 放进被保护页，要求装载时完成全部解析。
      </p>
    </div>
  );
}

export function PltWorkbench({ data }: { data: DynData }) {
  const [binaryId, setBinaryId] = useState<BinaryOption['id']>('greet_lazy');
  const [symbol, setSymbol] = useState<SymbolName>('greet');
  const [call, setCall] = useState<'first' | 'second'>('first');
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  const input = data.inputs[binaryId];
  const artifact = data.artifacts[binaryId];
  const model = useMemo(
    () => buildPltModel(input.elf, input.bytes, { libExports: data.libExports, libModule: 'libgreet.so.1' }),
    [input, data.libExports],
  );
  const callSites = useMemo(
    () => findPltCallSites(input.elf, input.bytes, model.entries),
    [input, model],
  );
  const timeline = useMemo(
    () =>
      buildPltTimeline(input.elf, model, {
        symbol,
        call,
        callSites,
        binaryLabel: binaryId,
      }),
    [input, model, symbol, call, callSites, binaryId],
  );
  const entry = model.entries.find((candidate) => candidate.symbolName === symbol) ?? model.entries[0];
  const lastStepIndex = Math.max(0, timeline.steps.length - 1);
  const safeStepIndex = Math.min(stepIndex, lastStepIndex);
  const step = timeline.steps[safeStepIndex];
  const gotState = useMemo(() => gotStateAtStep(timeline, safeStepIndex), [timeline, safeStepIndex]);

  useEffect(() => {
    setPlaying(false);
    setStepIndex(0);
  }, [binaryId, symbol, call]);

  useEffect(() => {
    if (!playing) return;
    if (reducedMotion) {
      setPlaying(false);
      return;
    }
    if (safeStepIndex >= lastStepIndex) {
      setPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setStepIndex((previous) => Math.min(previous + 1, lastStepIndex));
    }, 1600);
    return () => window.clearInterval(timer);
  }, [playing, reducedMotion, safeStepIndex, lastStepIndex]);

  if (!entry) {
    return (
      <section className="panel p-5" data-testid="plt-workbench">
        <p className="text-[13px] text-danger">无法解析该样本的 .plt / .rela.plt。</p>
      </section>
    );
  }

  const selectStep = (index: number) => {
    setPlaying(false);
    setStepIndex(Math.max(0, Math.min(index, lastStepIndex)));
  };
  const togglePlay = () => {
    if (reducedMotion) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (safeStepIndex >= lastStepIndex) setStepIndex(0);
    setPlaying(true);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      selectStep(safeStepIndex + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      selectStep(safeStepIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectStep(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectStep(lastStepIndex);
    }
  };

  const summary = summarizeDynamic(input.elf);

  return (
    <section
      className="panel overflow-hidden p-5 sm:p-6"
      data-testid="plt-workbench"
      aria-label="PLT/GOT 电话交换台"
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      <SectionHeading
        eyebrow="PLT / GOT switchboard"
        title="电话交换台：第一次调用 greet 时到底绕了几道弯？"
        description="真实读取 greet 四个变体的 .plt、.plt.sec、.got、.got.plt、.rela.plt 与 .dynamic；切到 NOW/full RELRO 看惰性解析步骤如何消失，切到 no-RELRO 看 GOT 页为何一直可写。"
        right={
          <>
            <RealBadge>真实产物 · PLT/GOT 字节 / .rela.plt / 动态标志</RealBadge>
            <DemoBadge>参考实现 · resolver / GOT 运行时值 / mprotect</DemoBadge>
          </>
        }
      />

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label="选择真实消费者变体">
        {BINARY_OPTIONS.map((option) => {
          const active = option.id === binaryId;
          const optArtifact = data.artifacts[option.id];
          const optSummary = summarizeDynamic(data.inputs[option.id].elf);
          return (
            <button
              key={option.id}
              type="button"
              data-testid={`plt-binary-${option.id}`}
              aria-pressed={active}
              onClick={() => setBinaryId(option.id)}
              className={clsx(
                'rounded-xl border px-3 py-2.5 text-left transition-colors',
                active ? 'border-code/55 bg-code/10' : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className={clsx('font-mono text-[12.5px] font-semibold', active ? 'text-code' : 'text-paper')}>
                  {option.id}
                </span>
                <span className="font-mono text-[9.5px] text-muted">{optArtifact.kind === 'elf-executable' ? 'ET_DYN/EXEC' : '—'}</span>
              </span>
              <span className="mt-1 block text-[11px] leading-4 text-muted">{option.mode}</span>
              <span className="mt-1 block text-[11px] leading-4 text-muted">{option.blurb}</span>
              <span className="mt-1.5 block font-mono text-[10px] text-muted/80">
                {optSummary.bindNow ? 'BIND_NOW' : 'lazy'} · PLTGOT {optSummary.pltGot !== undefined ? hexPad(optSummary.pltGot) : '—'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-3">
        <div>
          <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">被调用的符号（.rela.plt）</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="选择符号">
            {SYMBOL_OPTIONS.map((name) => (
              <button
                key={name}
                type="button"
                data-testid={`plt-symbol-${name}`}
                aria-pressed={name === symbol}
                onClick={() => setSymbol(name)}
                className={clsx(
                  'rounded-lg border px-3 py-1.5 font-mono text-[11.5px] transition-colors',
                  name === symbol
                    ? 'border-dyn/55 bg-dyn/10 text-dyn'
                    : 'border-line bg-ink/50 text-muted hover:text-paper',
                )}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">第几次调用</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="选择第几次调用">
            {(['first', 'second'] as const).map((value) => (
              <button
                key={value}
                type="button"
                data-testid={`plt-call-${value}`}
                aria-pressed={call === value}
                onClick={() => setCall(value)}
                className={clsx(
                  'rounded-lg border px-3 py-1.5 text-[11.5px] transition-colors',
                  call === value
                    ? 'border-code/55 bg-code/10 text-code'
                    : 'border-line bg-ink/50 text-muted hover:text-paper',
                )}
              >
                {value === 'first' ? '第一次调用' : '第二次调用（教学假设）'}
              </button>
            ))}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <span className="mono-chip">GNU binutils {data.binutilsVersion}</span>
          <span className="mono-chip">
            {model.bindNow ? 'NOW：装载时一次解析' : 'lazy：首次调用才解析'}
          </span>
          <span className="mono-chip">glibc {data.libcVersion}</span>
        </div>
      </div>

      {/* Timeline */}
      <div
        className="mt-5 rounded-2xl border border-line/70 bg-ink/45 p-4"
        data-testid="plt-timeline"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="plt-step-prev"
              onClick={() => selectStep(safeStepIndex - 1)}
              disabled={safeStepIndex === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              上一步
            </button>
            <button
              type="button"
              data-testid="plt-step-next"
              onClick={() => selectStep(safeStepIndex + 1)}
              disabled={safeStepIndex >= lastStepIndex}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              下一步
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="plt-step-play"
              onClick={togglePlay}
              disabled={reducedMotion}
              title={reducedMotion ? '已开启减少动效，自动播放禁用' : undefined}
              className="inline-flex items-center gap-1.5 rounded-lg border border-code/40 bg-code/10 px-2.5 py-1.5 text-[12px] text-code transition-colors hover:bg-code/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
              {playing ? '暂停' : '播放'}
            </button>
            <button
              type="button"
              data-testid="plt-step-reset"
              onClick={() => selectStep(0)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] text-muted transition-colors hover:text-paper"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              回到开头
            </button>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-muted">
            <span className="mono-chip">{reducedMotion ? '减少动效：仅手动步进' : '键盘 ← → Home End'}</span>
            <span data-testid="plt-step-counter" className="rounded-md border border-line bg-surface px-2 py-1 text-paper">
              步骤 {safeStepIndex + 1} / {timeline.steps.length}
            </span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label="步骤列表">
          {timeline.steps.map((candidate, index) => (
            <button
              key={`${candidate.id}-${index}`}
              type="button"
              data-testid={`plt-step-dot-${index}`}
              aria-label={`步骤 ${index + 1}：${candidate.title}`}
              aria-current={index === safeStepIndex ? 'step' : undefined}
              onClick={() => selectStep(index)}
              className={clsx(
                'h-2 rounded-full transition-all',
                index === safeStepIndex
                  ? 'w-7 bg-code'
                  : index < safeStepIndex
                    ? 'w-3 bg-code/45 hover:bg-code/70'
                    : 'w-3 bg-surface-2 hover:bg-line-strong',
              )}
            />
          ))}
        </div>

        {step && (
          <div className="mt-3 grid gap-2 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={clsx('rounded-md border px-2 py-0.5 font-mono text-[10px]', layerTone(step.layer))}>
                  {step.layer}
                </span>
                <span className="font-mono text-[10px] text-muted">step.id = {step.id}</span>
              </div>
              <h3 data-testid="plt-step-title" className="mt-1.5 text-[15px] font-semibold leading-snug text-paper">
                {step.title}
              </h3>
              <p data-testid="plt-step-caption" className="mt-1.5 max-w-4xl text-[12.5px] leading-6 text-muted">
                {step.caption}
              </p>
            </div>
            {step.log && step.log.length > 0 && (
              <pre
                data-testid="plt-step-log"
                className="max-w-full whitespace-pre-wrap break-all rounded-xl border border-line/70 bg-surface px-3 py-2 font-mono text-[10.5px] leading-5 text-rodata lg:max-w-[420px]"
              >
                {step.log.map((line, index) => (
                  <div key={index}>{line}</div>
                ))}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* Switchboard */}
      <div className="mt-4 rounded-2xl border border-line/70 bg-ink/45 p-3 sm:p-4">
        <PltSwitchboard step={step} entry={entry} model={model} gotState={gotState} callSite={timeline.callSite} />
      </div>

      {model.decodeWarnings.length > 0 && (
        <div className="mt-3 rounded-xl border border-data/40 bg-data/5 px-3 py-2 text-[11.5px] leading-5 text-data">
          解析提示：{model.decodeWarnings.join('；')}
        </div>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="min-w-0">
          <PltBytesPanel input={input} entry={entry} model={model} step={step} />
          <details className="mt-3 rounded-xl border border-line/70 bg-ink/40 px-3 py-2">
            <summary className="cursor-pointer text-[12px] font-medium text-paper">
              真实 readelf -dW / -rW 摘录（{binaryId}）
            </summary>
            <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-surface p-3 font-mono text-[10.5px] leading-5 text-paper/85">
              {artifact.readelf?.dynamic ?? '（无 dynamic）'}
              {'\n'}
              {artifact.readelf?.relocations ?? ''}
            </pre>
          </details>
        </div>
        <div className="min-w-0 space-y-4">
          <GotTable
            model={model}
            input={input}
            gotState={gotState}
            activeSlotIndex={step?.activeSlotIndex}
            step={step}
          />
          <PermsPanel input={input} entry={entry} />
          <p className="text-[11px] leading-5 text-muted">
            当前样本：{binaryId} · {summary.needed.join(', ') || '无 NEEDED'} ·{' '}
            {summary.runpath ? `RUNPATH=${summary.runpath}` : summary.rpath ? `RPATH=${summary.rpath}` : '无 RUNPATH/RPATH'}
            。调用点在文件中只调用 {symbol === 'printf' ? 'printf@plt 0x11d9 一次' : symbol === 'greet_version' ? 'greet_version@plt 0x11c3 一次' : 'greet@plt 0x11be 一次'}
            ；第二次调用演示在界面中明确标注为“教学假设”。
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-line/70 bg-ink/45 p-4">
        <RelocTable input={input} entry={entry} model={model} activeIndex={timeline.entryIndex} />
      </div>
    </section>
  );
}
