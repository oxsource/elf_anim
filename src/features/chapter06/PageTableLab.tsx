import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Play, RotateCcw } from 'lucide-react';
import { DemoBadge, RealBadge } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import {
  ACCESS_LABELS,
  TLB_CAPACITY,
  accessPage,
  buildPageLabTargets,
  walkPageTable,
  type LoaderLayout,
  type PageAccessKind,
  type PageAccessOutcome,
  type PageAccessResult,
  type PageLabTarget,
  type PageLabTargetId,
  type PageState,
  type WalkStep,
} from './loaderModel';

type Props = {
  layout: LoaderLayout;
  initialState: PageState;
};

const OUTCOME_META: Record<PageAccessOutcome, { label: string; tone: string; badge: string }> = {
  'tlb-hit': {
    label: 'TLB 命中',
    tone: 'border-rodata/45 bg-rodata/10 text-rodata',
    badge: '第 1 级：查 TLB',
  },
  'tlb-miss-walk-hit': {
    label: 'TLB 未命中 · 页表命中',
    tone: 'border-code/45 bg-code/10 text-code',
    badge: '第 2 级：走查 4 级页表',
  },
  'demand-fault': {
    label: '缺页异常（P=0）· 已补页',
    tone: 'border-data/45 bg-data/10 text-data',
    badge: '按需分页：缺页 → 分配 → 重试',
  },
  'protection-fault': {
    label: '保护错误 #PF（P=1）',
    tone: 'border-danger/50 bg-danger/10 text-danger',
    badge: '页在内存中，但权限不允许',
  },
  segfault: {
    label: '段错误 SIGSEGV',
    tone: 'border-danger/50 bg-danger/10 text-danger',
    badge: '没有任何 VMA 覆盖该地址',
  },
};

const ACCESS_ORDER: PageAccessKind[] = ['exec', 'read', 'write'];

function ptePerm(flags: { writable: boolean; nx: boolean }): string {
  return `R${flags.writable ? 'W' : '-'}${flags.nx ? '-' : 'X'}`;
}

function walkStepTone(step: WalkStep | undefined): string {
  if (!step) return 'border-line bg-ink/45';
  if (step.failedHere) return 'border-danger/50 bg-danger/10';
  if (step.skipped) return 'border-line bg-ink/30 opacity-70';
  return step.present ? 'border-code/40 bg-code/[0.07]' : 'border-line bg-ink/45';
}

function walkStepStatus(step: WalkStep | undefined): { text: string; tone: string } {
  if (!step) return { text: '未走查', tone: 'text-muted' };
  if (step.skipped) return { text: '跳过', tone: 'text-muted' };
  if (step.failedHere) return { text: '✗ 缺失 P=0', tone: 'text-danger' };
  if (step.entry?.kind === 'leaf') return { text: '✓ 叶表项', tone: 'text-rodata' };
  return { text: '✓ Present', tone: 'text-rodata' };
}

function WalkStepCard({ step }: { step: WalkStep | undefined }) {
  if (!step) {
    return (
      <div className="rounded-xl border border-line bg-ink/45 p-3 text-[12px] text-muted">
        尚无走查结果
      </div>
    );
  }
  const status = walkStepStatus(step);
  const entry = step.entry;
  const valueLine = step.skipped
    ? '上层缺失，未访问此级表'
    : !entry
      ? '表项不存在（Present=0）'
      : entry.kind === 'branch'
        ? `→ 下一级表 0x${entry.child.physBase.toString(16)}`
        : `→ 帧 #${entry.frameIndex} · ${hexPad(entry.physBase, 12)} · ${ptePerm(entry.flags)}`;
  return (
    <div
      className={clsx('rounded-xl border p-3', walkStepTone(step))}
      data-testid={`walk-step-${step.level}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[12px] font-semibold text-paper">
          {step.level}
          {!step.skipped && (
            <span className="ml-1.5 font-normal text-muted">
              [{step.entryIndex}] · bits {step.bits}
            </span>
          )}
        </span>
        <span className={clsx('font-mono text-[10px]', status.tone)}>{status.text}</span>
      </div>
      <dl className="mt-2 space-y-1 font-mono text-[10.5px] leading-4">
        {!step.skipped ? (
          <>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">表基址</dt>
              <dd className="text-paper/90">{hexPad(step.tablePhysBase)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">表项地址</dt>
              <dd className="text-paper/90">{hexPad(step.entryPhysAddr)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">表项值</dt>
              <dd className={entry ? 'text-code' : 'text-danger'}>{valueLine}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">覆盖起点</dt>
              <dd className="text-muted">{hexPad(step.coveredBase, 12)}</dd>
            </div>
          </>
        ) : (
          <p className="text-muted">这一级没有访问：更高层表项缺失后走查即停止。</p>
        )}
      </dl>
    </div>
  );
}

export function PageTableLab({ layout, initialState }: Props) {
  const targets = useMemo(() => buildPageLabTargets(layout), [layout]);
  const [state, setState] = useState<PageState>(initialState);
  const [last, setLast] = useState<PageAccessResult | undefined>(undefined);
  const [targetId, setTargetId] = useState<PageLabTargetId>(targets[0]?.id ?? 'entry');
  const [access, setAccess] = useState<PageAccessKind>(targets[0]?.defaultAccess ?? 'exec');

  // A new timeline (artifact / ASLR / seed change) restarts the lab from its final snapshot.
  useEffect(() => {
    setState(initialState);
    setLast(undefined);
    setTargetId(targets[0]?.id ?? 'entry');
    setAccess(targets[0]?.defaultAccess ?? 'exec');
  }, [initialState, targets]);

  const target: PageLabTarget =
    targets.find((candidate) => candidate.id === targetId) ?? targets[0];
  const previewWalk = useMemo(() => walkPageTable(state.root, target.va), [state.root, target.va]);
  const displayWalk = last ? (last.walkAfter ?? last.walkBefore) : previewWalk;
  const walkLabel = last
    ? last.outcome === 'tlb-hit'
      ? 'TLB 命中：本次没有访问页表（下方为当前页表项）'
      : last.outcome === 'demand-fault'
        ? '缺页处理后的 4 级走查（全部 Present）'
        : last.outcome === 'protection-fault'
          ? last.walkAfter
            ? '缺页装入后重试：PTE 已建立，但权限检查拒绝'
            : '本次走查：页表项存在，但权限检查拒绝'
          : last.outcome === 'segfault'
            ? '访问前走查：目标地址没有 VMA'
            : '本次走查：TLB 未命中 → 4 级页表命中'
    : '当前页表走查（访问前预览）';

  const runAccess = () => {
    const result = accessPage(state, layout, target.va, access);
    setState(result.state);
    setLast(result);
  };

  const reset = () => {
    setState(initialState);
    setLast(undefined);
    setAccess(target.defaultAccess);
  };

  const selectTarget = (next: PageLabTarget) => {
    setTargetId(next.id);
    setAccess(next.defaultAccess);
    setLast(undefined);
  };

  const outcomeMeta = last ? OUTCOME_META[last.outcome] : undefined;

  return (
    <section
      className="panel overflow-hidden"
      data-testid="page-lab"
      aria-labelledby="page-lab-title"
    >
      <div className="border-b border-line/70 bg-surface-2/60 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="eyebrow">04 · Page table & TLB</p>
            <h2 id="page-lab-title" className="mt-1 text-[17px] font-semibold text-paper">
              页表走查与 TLB 实验室
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <RealBadge>真实 VMA 权限</RealBadge>
            <DemoBadge>教学模拟 · 页表 / 物理帧 / TLB</DemoBadge>
            <button
              type="button"
              data-testid="page-lab-reset"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-ink/60 px-2.5 py-1.5 text-[11.5px] text-muted transition-colors hover:border-line-strong hover:text-paper"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              重置实验
            </button>
          </div>
        </div>
        <p className="mt-2 max-w-4xl text-[12.5px] leading-6 text-muted">
          从时间线最后一帧继续（入口页已建立 PTE，TLB 中有 1 项）。选择目标页与访问类型，观察
          <span className="text-rodata"> TLB 命中</span>、
          <span className="text-code"> TLB 未命中后走查页表</span>、
          <span className="text-data"> 按需分页缺页（P=0）</span> 与
          <span className="text-danger"> 权限保护错误（P=1）</span>。缺失页的权限来自真实
          PT_LOAD；页表页、物理帧号与 TLB 状态全部是教学模拟。
        </p>
      </div>

      <div className="grid gap-4 p-4 sm:p-5 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="space-y-3">
          <div>
            <p className="eyebrow text-[10px]">1 · Target page</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {targets.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`page-target-${item.id}`}
                  aria-pressed={item.id === target.id}
                  onClick={() => selectTarget(item)}
                  className={clsx(
                    'rounded-xl border px-3 py-2.5 text-left transition-colors',
                    item.id === target.id
                      ? 'border-dyn/50 bg-dyn/10'
                      : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
                  )}
                >
                  <span className="block text-[12px] font-medium text-paper">{item.label}</span>
                  <span className="mt-1 block font-mono text-[10px] text-muted">
                    页 {hexPad(item.pageVa, 12)}
                  </span>
                  <span className="mt-1 block text-[11px] leading-4 text-muted">{item.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div>
              <p className="eyebrow text-[10px]">2 · Access type</p>
              <div
                role="group"
                aria-label="访问类型"
                className="mt-2 inline-flex rounded-xl border border-line bg-ink/60 p-1"
              >
                {ACCESS_ORDER.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    data-testid={`access-${kind}`}
                    aria-pressed={access === kind}
                    onClick={() => setAccess(kind)}
                    className={clsx(
                      'rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors',
                      access === kind ? 'bg-code/15 text-code' : 'text-muted hover:text-paper',
                    )}
                  >
                    {ACCESS_LABELS[kind]}
                    <span className="ml-1 font-mono text-[10px] opacity-80">{kind}</span>
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              data-testid="page-access-button"
              onClick={runAccess}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-code/50 bg-code/15 px-4 py-2.5 text-[13px] font-semibold text-code transition-colors hover:bg-code/20"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              访问这一页（{ACCESS_LABELS[access]}）
            </button>
          </div>

          <p className="rounded-xl border border-line/80 bg-ink/45 px-3 py-2.5 text-[11.5px] leading-5 text-muted">
            <span className="text-paper/85">动手试试：</span>
            对“入口代码页”再点一次取指 → TLB 命中；对“只读数据页”选择写入 →
            先缺页装入只读页，再触发保护错误（P=1）；对“数据页”选择取指 → NX
            拒绝执行；对“初始栈页”写入 → PTE 已存在，TLB 未命中但无需补页。
          </p>
        </div>

        <div className="space-y-3">
          <div
            data-testid="page-lab-result"
            className={clsx(
              'rounded-xl border px-3.5 py-3',
              outcomeMeta ? outcomeMeta.tone : 'border-line bg-ink/45 text-muted',
            )}
          >
            {last && outcomeMeta ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold">{outcomeMeta.label}</span>
                  <span className="font-mono text-[10px] opacity-85">{outcomeMeta.badge}</span>
                </div>
                <p className="mt-1.5 text-[12px] leading-5 text-paper/90">{last.message}</p>
                <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px] text-paper/80">
                  <div>
                    <dt className="inline text-muted">VA </dt>
                    <dd className="inline">{hexPad(last.va, 12)}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted">VPN </dt>
                    <dd className="inline">{hexPad(last.walkBefore.vpn)}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted">TLB </dt>
                    <dd className="inline">{last.tlbHit ? '命中' : '未命中'}</dd>
                  </div>
                  {last.frame && (
                    <div>
                      <dt className="inline text-muted">新帧 </dt>
                      <dd className="inline">
                        #{last.frame.index} · {hexPad(last.frame.physBase, 12)}
                      </dd>
                    </div>
                  )}
                  {last.physAddr !== undefined && (
                    <div>
                      <dt className="inline text-muted">物理地址 </dt>
                      <dd className="inline">{hexPad(last.physAddr, 12)}</dd>
                    </div>
                  )}
                </dl>
              </>
            ) : (
              <>
                <p className="text-[12.5px] font-medium">尚未访问：{target.label}</p>
                <p className="mt-1 text-[11.5px] leading-5">
                  访问前预览：
                  {previewWalk.present
                    ? `PTE 已存在（帧 #${previewWalk.frameIndex}），点击访问会先查 TLB。`
                    : `PTE 尚不存在（在 ${previewWalk.failedAt ?? 'PT'} 处缺失），点击访问会触发缺页异常。`}
                </p>
              </>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-line/80 bg-ink/45 px-3 py-2">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                CPU 页表根
              </p>
              <p className="mt-1 font-mono text-[11.5px] text-paper">
                cr3 = {hexPad(state.root.physBase)} · PML4 项 {state.root.entries.length}
              </p>
            </div>
            <div className="rounded-xl border border-line/80 bg-ink/45 px-3 py-2">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                已分配页表 / 物理帧
              </p>
              <p className="mt-1 font-mono text-[11.5px] text-paper">
                表页 {Number((state.nextTablePhys - state.root.physBase) / 0x1000n)} · 帧{' '}
                {state.frames.length} · TLB {state.tlb.length}/{TLB_CAPACITY}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-line/70 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold text-paper">4 级页表走查 · {walkLabel}</h3>
          <span className="font-mono text-[10.5px] text-muted">
            x86-64 4 级分页 · 每级 512 项 · 每项 8 B · 页大小 4 KiB
          </span>
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4" data-testid="walk-steps">
          {(displayWalk.canonical ? displayWalk.steps : []).map((step) => (
            <WalkStepCard key={step.level} step={step} />
          ))}
          {!displayWalk.canonical && (
            <p className="text-[12px] text-danger sm:col-span-2 xl:col-span-4">
              非规范地址（canonical = false）：在 48 位有效虚拟地址下无法走查，访问会触发异常。
            </p>
          )}
        </div>
        {last && last.outcome === 'demand-fault' && (
          <p className="mt-2 font-mono text-[10.5px] text-muted" data-testid="walk-before-summary">
            缺页前走查：{last.walkBefore.failedAt ?? 'PT'} 处表项不存在（P=0）→ 内核分配{' '}
            {last.frame ? '物理帧 #' + last.frame.index : '页面'} 并补齐页表 → 重试走查（上方 4
            级全部 Present）。
          </p>
        )}
        {last && last.outcome === 'protection-fault' && (
          <p className="mt-2 font-mono text-[10.5px] text-danger" data-testid="walk-before-summary">
            访问前走查：
            {last.walkBefore.present
              ? `PTE 已存在（帧 #${last.walkBefore.frameIndex ?? '?'}）`
              : `${last.walkBefore.failedAt ?? 'PT'} 处表项缺失（P=0）`}
            {last.walkAfter
              ? ' → 缺页处理已补齐页表与物理帧，但权限位仍不允许本次访问。'
              : ' → 权限位不允许本次访问，TLB 与页表不变。'}
          </p>
        )}
      </div>

      <div className="grid gap-4 border-t border-line/70 px-4 py-4 sm:px-5 xl:grid-cols-2">
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-paper">
            TLB 内容
            <span className="ml-2 font-mono text-[10px] font-normal text-muted">
              统一 {TLB_CAPACITY} 项 · 最近使用在末尾 · 教学模拟
            </span>
          </h3>
          <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
            <table
              className="w-full border-collapse text-left font-mono text-[10.5px]"
              data-testid="tlb-table"
            >
              <thead className="bg-surface-2/70 text-[9.5px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">页 VA（VPN）</th>
                  <th className="px-3 py-2 font-medium">→ 帧</th>
                  <th className="px-3 py-2 font-medium">权限</th>
                  <th className="px-3 py-2 font-medium">命中次数</th>
                </tr>
              </thead>
              <tbody>
                {state.tlb.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-3 text-muted">
                      TLB 为空
                    </td>
                  </tr>
                ) : (
                  [...state.tlb].reverse().map((entry) => (
                    <tr key={entry.pageVa.toString()} className="border-t border-line/40">
                      <td className="px-3 py-1.5 text-paper/90">
                        {hexPad(entry.pageVa, 12)}
                        <span className="ml-1.5 text-muted">({hexPad(entry.pageVa >> 12n)})</span>
                      </td>
                      <td className="px-3 py-1.5 text-code">#{entry.frameIndex}</td>
                      <td className="px-3 py-1.5 text-rodata">{ptePerm(entry.flags)}</td>
                      <td className="px-3 py-1.5 text-muted">{entry.uses}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-paper">
            物理帧
            <span className="ml-2 font-mono text-[10px] font-normal text-muted">
              教学物理地址从 {hexPad(state.frames[0]?.physBase ?? 0x100000n)} 起 · 非真实 PFN
            </span>
          </h3>
          <div className="mt-2 max-h-64 overflow-auto rounded-xl border border-line/70 bg-ink/45">
            <table
              className="w-full border-collapse text-left font-mono text-[10.5px]"
              data-testid="frames-table"
            >
              <thead className="sticky top-0 bg-surface-2/90 text-[9.5px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">帧</th>
                  <th className="px-3 py-2 font-medium">物理基址</th>
                  <th className="px-3 py-2 font-medium">映射页 VA</th>
                  <th className="px-3 py-2 font-medium">内容</th>
                  <th className="px-3 py-2 font-medium">权限</th>
                </tr>
              </thead>
              <tbody>
                {state.frames.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-3 text-muted">
                      尚无物理帧
                    </td>
                  </tr>
                ) : (
                  state.frames.map((frame) => (
                    <tr key={frame.index} className="border-t border-line/40">
                      <td className="px-3 py-1.5 text-data">#{frame.index}</td>
                      <td className="px-3 py-1.5 text-paper/90">{hexPad(frame.physBase, 12)}</td>
                      <td className="px-3 py-1.5 text-code">{hexPad(frame.pageVa, 12)}</td>
                      <td className="px-3 py-1.5 text-muted">{frame.label}</td>
                      <td className="px-3 py-1.5 text-rodata">{ptePerm(frame.flags)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p className="border-t border-line/70 px-4 py-3 text-[11px] leading-5 text-muted sm:px-5">
        边界说明：TLB 在这里被简化为一个 8 项统一缓存（真实 CPU 有分开的 iTLB /
        dTLB、多级结构与替换策略）；
        页表页与物理帧地址是教学编号，不对应真实机器物理内存；缺页处理一步完成，不逐行复刻内核源码。可用
        <span className="font-mono text-paper/80"> readelf -l</span> 与{' '}
        <span className="font-mono text-paper/80">/proc/&lt;pid&gt;/maps</span>{' '}
        观察真实系统的权限与偏移。
      </p>
    </section>
  );
}
