import { hexPad } from '../../lib/format';
import type { TimelineResult } from './loaderModel';

export type LoaderAnnotationKind =
  | 'validate'
  | 'bias'
  | 'map-load'
  | 'map-interp'
  | 'stack'
  | 'registers'
  | 'handoff'
  | 'fetch-fault'
  | 'walk'
  | 'tlb-fill'
  | 'tlb-hit';

export type LoaderAnnotationTone = 'code' | 'rodata' | 'data' | 'bss' | 'dyn' | 'danger';

export type LoaderAnnotation = {
  /** 1-based sequence number shown on the diagram and in the legend. */
  index: number;
  stepId: string;
  kind: LoaderAnnotationKind;
  label: string;
  title: string;
  detail: string;
  tone: LoaderAnnotationTone;
  loadIndex?: number;
};

export const ANNOTATION_TONE_CLASS: Record<
  LoaderAnnotationTone,
  { text: string; border: string; bg: string; dot: string }
> = {
  code: {
    text: 'text-code',
    border: 'border-code/45',
    bg: 'bg-code/10',
    dot: '#45c6f0',
  },
  rodata: {
    text: 'text-rodata',
    border: 'border-rodata/45',
    bg: 'bg-rodata/10',
    dot: '#67d99a',
  },
  data: {
    text: 'text-data',
    border: 'border-data/45',
    bg: 'bg-data/10',
    dot: '#f2b45c',
  },
  bss: {
    text: 'text-bss',
    border: 'border-dashed border-bss/50',
    bg: 'bg-bss/10',
    dot: '#a48cf7',
  },
  dyn: {
    text: 'text-dyn',
    border: 'border-dyn/45',
    bg: 'bg-dyn/10',
    dot: '#e66fd0',
  },
  danger: {
    text: 'text-danger',
    border: 'border-danger/50',
    bg: 'bg-danger/10',
    dot: '#ff7a6b',
  },
};

function kindOfStep(stepId: string): LoaderAnnotationKind {
  if (stepId === 'validate') return 'validate';
  if (stepId === 'bias') return 'bias';
  if (stepId === 'map-interp') return 'map-interp';
  if (stepId.startsWith('map-')) return 'map-load';
  if (stepId === 'stack') return 'stack';
  if (stepId === 'registers') return 'registers';
  if (stepId === 'handoff') return 'handoff';
  if (stepId === 'fetch-fault') return 'fetch-fault';
  if (stepId === 'walk') return 'walk';
  if (stepId === 'tlb-fill') return 'tlb-fill';
  return 'tlb-hit';
}

/**
 * Turn the loader timeline into one annotation per step so the 2D and 3D
 * diagrams can show the whole execve → first fetch path at once.
 */
export function buildLoaderAnnotations(timeline: TimelineResult): LoaderAnnotation[] {
  const { layout } = timeline;
  return timeline.steps.map((step, stepIndex) => {
    const kind = kindOfStep(step.id);
    const index = stepIndex + 1;
    const loadIndex = kind === 'map-load' ? Number(step.id.slice(4)) : undefined;
    const load =
      loadIndex !== undefined
        ? layout.loads.find((candidate) => candidate.index === loadIndex)
        : undefined;

    let label: string;
    let tone: LoaderAnnotationTone;
    switch (kind) {
      case 'validate':
        label = `校验 ELF 头与 ${layout.realPhnum} 个程序头（e_phnum）`;
        tone = 'code';
        break;
      case 'bias':
        label = `决定 load_bias = ${hexPad(layout.loadBias, 12)}`;
        tone = 'data';
        break;
      case 'map-load':
        label = load
          ? `映射 LOAD[${load.index}] ${load.perms} @ ${hexPad(load.vaddr)}`
          : `映射 LOAD[${loadIndex ?? '?'}]`;
        tone = load
          ? (load.flags & 7) === 7
            ? 'danger'
            : load.flags & 1
              ? 'code'
              : load.flags & 2
                ? 'data'
                : 'rodata'
          : 'data';
        break;
      case 'map-interp':
        label = `映射解释器 ${layout.interp?.path.split('/').pop() ?? 'ld.so'} → AT_BASE`;
        tone = 'dyn';
        break;
      case 'stack':
        label = `建立初始栈与 auxv（rsp ${hexPad(layout.stack.rsp, 12)}）`;
        tone = 'bss';
        break;
      case 'registers':
        label =
          layout.isDynamic && step.title.includes('解释器入口')
            ? '设置寄存器 → 先跳到解释器入口'
            : `设置寄存器 → e_entry ${hexPad(layout.entry.va, 12)}`;
        tone = 'data';
        break;
      case 'handoff':
        label = `ld.so 交接 → 主程序 e_entry ${hexPad(layout.entry.va, 12)}`;
        tone = 'dyn';
        break;
      case 'fetch-fault':
        label = '第一次取指：TLB miss → 页表缺失 P=0';
        tone = 'danger';
        break;
      case 'walk':
        label = '缺页处理：补齐 4 级页表 + 分配物理帧';
        tone = 'data';
        break;
      case 'tlb-fill':
        label = '重试取指：回填 TLB';
        tone = 'rodata';
        break;
      default:
        label = '同页下一条指令：TLB 命中，不访问页表';
        tone = 'rodata';
    }

    return {
      index,
      stepId: step.id,
      kind,
      label,
      title: step.title,
      detail: step.caption,
      tone,
      ...(loadIndex !== undefined ? { loadIndex } : {}),
    };
  });
}
