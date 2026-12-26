import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { Box, MonitorPlay } from 'lucide-react';
import type { LoaderAnnotation } from './loaderAnnotations';
import type { LoaderSnapshot } from './loaderModel';
import { MemoryTheater2D } from './MemoryTheater2D';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

const MemoryTheater3D = lazy(() => import('./MemoryTheater3D'));

type TheaterMode = '2d' | '3d';

type BoundaryProps = {
  resetKey: string;
  onError: (message: string) => void;
  children: ReactNode;
};

class TheaterErrorBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error instanceof Error ? error.message : '3D 场景加载失败');
  }

  componentDidUpdate(previous: BoundaryProps) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false });
    }
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function detectWebGL(): boolean {
  if (typeof window === 'undefined' || typeof window.WebGLRenderingContext === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export type MemoryTheaterProps = {
  snapshot: LoaderSnapshot;
  selectedMappingId: string | null;
  onSelectMapping: (id: string) => void;
  annotations: LoaderAnnotation[];
};

export function MemoryTheater({
  snapshot,
  selectedMappingId,
  onSelectMapping,
  annotations,
}: MemoryTheaterProps) {
  const [mode, setMode] = useState<TheaterMode>('2d');
  const [webglChecked, setWebglChecked] = useState(false);
  const [webglAvailable, setWebglAvailable] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    setWebglAvailable(detectWebGL());
    setWebglChecked(true);
  }, []);

  useEffect(() => {
    if (reducedMotion && mode === '3d') {
      setMode('2d');
      setFallbackReason('检测到“减少动效”偏好，已自动切回 2D SVG 视图');
    }
  }, [reducedMotion, mode]);

  const handle3DFail = (message: string) => {
    setMode('2d');
    setFallbackReason(
      `3D 场景不可用（${message}），已自动切回 2D 视图；2D 与 3D 共享同一份 snapshot。`,
    );
  };

  const note = !webglChecked
    ? '正在检测 WebGL…'
    : reducedMotion
      ? '系统开启了“减少动效”：保持 2D SVG 视图并禁用 3D 场景。2D 与 3D 共享同一份 snapshot，所有地址与数值完全一致。'
      : webglAvailable
        ? '2D SVG 是默认视图，所有装载步骤同时以连线和编号标注在一张图上；点击“3D 内存剧场”才会懒加载 Three.js 独立 chunk，3D 同样同时展示全部连线与编号，并支持鼠标左键拖动旋转、滚轮缩放、右键 / Shift 拖动平移与复位视角。'
        : '当前环境没有可用的 WebGL：自动使用 2D SVG 视图，分段映射、页表 / TLB 与地址数值与 3D 完全等价。';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mono-chip">
            <MonitorPlay className="h-3 w-3 text-code" aria-hidden="true" />
            2D SVG · 默认视图
          </span>
          <span className="mono-chip">
            <Box className="h-3 w-3 text-dyn" aria-hidden="true" />
            3D Three.js · 懒加载
          </span>
        </div>
        <div
          role="group"
          aria-label="剧场视图"
          className="inline-flex rounded-xl border border-line bg-ink/60 p-1"
        >
          <button
            type="button"
            data-testid="theater-mode-2d"
            aria-pressed={mode === '2d'}
            onClick={() => setMode('2d')}
            className={clsx(
              'rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors',
              mode === '2d' ? 'bg-code/15 text-code' : 'text-muted hover:text-paper',
            )}
          >
            2D 视图
          </button>
          <button
            type="button"
            data-testid="theater-mode-3d"
            aria-pressed={mode === '3d'}
            disabled={!webglAvailable || reducedMotion}
            title={
              reducedMotion
                ? '系统开启“减少动效”，已禁用 3D 场景'
                : webglAvailable
                  ? '懒加载 Three.js 场景'
                  : '当前环境没有 WebGL'
            }
            onClick={() => {
              if (!webglAvailable || reducedMotion) return;
              setFallbackReason(null);
              setMode('3d');
            }}
            className={clsx(
              'rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors',
              mode === '3d' ? 'bg-dyn/15 text-dyn' : 'text-muted hover:text-paper',
              (!webglAvailable || reducedMotion) &&
                'cursor-not-allowed opacity-45 hover:text-muted',
            )}
          >
            3D 内存剧场
          </button>
        </div>
      </div>

      <p className="text-[11.5px] leading-5 text-muted" data-testid="theater-mode-note">
        {note}
        {webglAvailable && !reducedMotion && mode === '3d'
          ? ' 全部步骤已同时标注；左键拖动旋转 · 滚轮缩放 · 右键 / Shift 拖动平移；2D 与 3D 共享同一份 snapshot。'
          : ''}
      </p>

      <div data-testid="memory-theater" data-mode={mode}>
        {mode === '2d' ? (
          <MemoryTheater2D
            snapshot={snapshot}
            selectedMappingId={selectedMappingId}
            onSelectMapping={onSelectMapping}
            annotations={annotations}
          />
        ) : (
          <TheaterErrorBoundary
            resetKey={`${snapshot.layout.artifactId}-${snapshot.seed}-${snapshot.aslr ? 1 : 0}`}
            onError={handle3DFail}
          >
            <Suspense
              fallback={
                <div className="flex h-[520px] items-center justify-center rounded-2xl border border-line/80 bg-ink text-[13px] text-muted">
                  正在懒加载 Three.js 场景（独立 chunk）…
                </div>
              }
            >
              <MemoryTheater3D
                snapshot={snapshot}
                selectedMappingId={selectedMappingId}
                onSelectMapping={onSelectMapping}
                annotations={annotations}
                onFail={handle3DFail}
              />
            </Suspense>
          </TheaterErrorBoundary>
        )}
      </div>

      {fallbackReason && mode === '2d' && (
        <p
          role="status"
          data-testid="theater-fallback-note"
          className="rounded-lg border border-data/35 bg-data/10 px-3 py-2 text-[11.5px] leading-5 text-data"
        >
          {fallbackReason}
        </p>
      )}
    </div>
  );
}
