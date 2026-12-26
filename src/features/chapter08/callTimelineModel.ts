import type { RuntimePhase, RuntimeStackFrame, RuntimeStep } from './runtimeModel';

export type CallTimelineBar = {
  row: number;
  start: number;
  span: number;
  fn: string;
  kind: RuntimeStackFrame['kind'];
  addr?: string;
  note?: string;
};

export type CallTimelinePhase = {
  phase: RuntimePhase;
  start: number;
  span: number;
};

export type CallTimelineData = {
  total: number;
  rows: number;
  bars: CallTimelineBar[];
  phases: CallTimelinePhase[];
};

export function buildCallTimeline(steps: RuntimeStep[]): CallTimelineData {
  const total = steps.length;
  const rows = Math.max(1, ...steps.map((step) => step.frames.length));
  const bars: CallTimelineBar[] = [];
  const active: Array<CallTimelineBar | undefined> = new Array(rows);

  steps.forEach((step, stepIndex) => {
    for (let row = 0; row < rows; row += 1) {
      const frameIndex = step.frames.length - 1 - row;
      const frame = frameIndex >= 0 ? step.frames[frameIndex] : undefined;
      if (!frame) {
        active[row] = undefined;
        continue;
      }
      const previous = active[row];
      if (
        previous &&
        previous.fn === frame.fn &&
        previous.kind === frame.kind &&
        previous.start + previous.span === stepIndex
      ) {
        previous.span += 1;
      } else {
        const bar: CallTimelineBar = {
          row,
          start: stepIndex,
          span: 1,
          fn: frame.fn,
          kind: frame.kind,
          ...(frame.addr !== undefined ? { addr: frame.addr } : {}),
          ...(frame.note !== undefined ? { note: frame.note } : {}),
        };
        bars.push(bar);
        active[row] = bar;
      }
    }
  });

  const phases: CallTimelinePhase[] = [];
  steps.forEach((step, index) => {
    const previous = phases.at(-1);
    if (previous && previous.phase === step.phase) previous.span += 1;
    else phases.push({ phase: step.phase, start: index, span: 1 });
  });

  return { total, rows, bars, phases };
}
