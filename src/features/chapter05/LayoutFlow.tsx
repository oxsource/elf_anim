import clsx from 'clsx';
import { hexPad } from '../../lib/format';
import type { LaneBlock, SandboxLane, SimulationResult } from './sandboxModel';

const SECTION_TONE: Record<string, string> = {
  '.text': 'border-code/35 bg-code/10 text-code',
  '.rodata': 'border-rodata/35 bg-rodata/10 text-rodata',
  '.data': 'border-data/35 bg-data/10 text-data',
  '.bss': 'border-dashed border-bss/45 bg-bss/10 text-bss',
  headers: 'border-line-strong bg-surface-2 text-paper/85',
};

function blockTone(block: LaneBlock): string {
  if (block.kind === 'lma') return 'border-dashed border-data/50 bg-data/5 text-data';
  if (block.kind === 'headers') return SECTION_TONE.headers;
  return SECTION_TONE[block.name] ?? 'border-line bg-ink/50 text-paper';
}

function LaneBlockChip({
  lane,
  laneEnd,
  block,
  previous,
  revealed,
  active,
  overflow,
}: {
  lane: SandboxLane;
  laneEnd: bigint;
  block: LaneBlock;
  previous?: LaneBlock;
  revealed: boolean;
  active: boolean;
  overflow: boolean;
}) {
  const gap = previous ? block.addr - (previous.addr + previous.size) : block.addr - lane.origin;
  const beyond = block.addr < lane.origin || block.addr + block.size > laneEnd;
  return (
    <span className="contents">
      <span
        data-lane-block={block.name}
        data-lane-id={lane.id}
        data-revealed={revealed ? 'true' : 'false'}
        className={clsx(
          'inline-flex min-w-0 flex-col rounded-lg border px-2 py-1.5 font-mono text-[10px] leading-4 transition-colors duration-500 motion-reduce:transition-none',
          revealed ? blockTone(block) : 'border-dashed border-line/50 bg-ink/30 text-muted/55',
          revealed && active && 'ring-2 ring-code/50 ring-offset-1 ring-offset-ink',
          beyond && overflow && 'border-danger/60 ring-1 ring-danger/30',
        )}
      >
        <span className="flex items-center gap-1.5 font-semibold">
          {block.name}
          {block.kind === 'lma' && (
            <span className="rounded border border-data/40 px-1 text-[8.5px]">AT&gt; LMA</span>
          )}
          {block.kind === 'headers' && (
            <span className="rounded border border-line px-1 text-[8.5px] text-muted">
              file only
            </span>
          )}
        </span>
        <span className="text-[9.5px] opacity-80">
          {hexPad(block.addr, 8)} · {hexPad(block.size)}
        </span>
        {block.detail && (
          <span className="max-w-[210px] whitespace-normal break-words text-[9px] text-muted">
            {block.detail}
          </span>
        )}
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
}

/** Static/animated lane diagram for a teaching simulation snapshot. */
export function LayoutFlowDiagram({
  simulation,
  reveal,
  activeNames,
  testIdPrefix = '',
}: {
  simulation: SimulationResult;
  /** Block names revealed so far; omit to show every block. */
  reveal?: readonly string[];
  activeNames?: readonly string[];
  testIdPrefix?: string;
}) {
  const revealSet = reveal ? new Set(reveal) : null;
  const activeSet = new Set(activeNames ?? []);
  return (
    <div className="space-y-3" data-testid={`${testIdPrefix}layout-flow-lanes`}>
      {simulation.lanes.map((lane) => {
        const laneEnd = lane.origin + lane.length;
        const overflow = simulation.errors.some((error) => error.region === lane.id);
        return (
          <div
            key={lane.id}
            className="rounded-xl border border-line/75 bg-ink/45 p-3"
            data-testid={`${testIdPrefix}lane-${lane.id}`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="min-w-0 break-words font-mono text-[10.5px] text-paper/85">
                {lane.title}
              </p>
              <span
                className={clsx('font-mono text-[9.5px]', overflow ? 'text-danger' : 'text-muted')}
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
              {lane.blocks.map((block, index) => (
                <LaneBlockChip
                  key={`${block.kind}-${block.name}-${block.addr}`}
                  lane={lane}
                  laneEnd={laneEnd}
                  block={block}
                  previous={index > 0 ? lane.blocks[index - 1] : undefined}
                  revealed={revealSet ? revealSet.has(block.name) : true}
                  active={activeSet.has(block.name)}
                  overflow={overflow}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
