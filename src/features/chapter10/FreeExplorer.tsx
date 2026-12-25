import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ChangeEvent } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  FileUp,
  HardDriveUpload,
  LoaderCircle,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import {
  errorMessage,
  findArtifact,
  loadArtifactBytes,
  loadManifest,
} from '../../data/samples';
import { formatFileSize } from '../../lib/format';
import type { HardeningStatus } from '../chapter09/secModel';
import {
  MAX_UPLOAD_BYTES,
  WORKER_THRESHOLD_BYTES,
  preflightElfUpload,
  type UploadAnalysis,
} from './uploadModel';
import { analyzeElfOnMainThread, analyzeElfUpload } from './workerClient';

export type ExplorerLensId = 'file' | 'linker' | 'loader' | 'dynamic' | 'security';

const LENSES: Array<{ id: ExplorerLensId; label: string; role: string; description: string }> = [
  {
    id: 'file',
    label: '文件 / 头部',
    role: '文件 / 字节视角',
    description: 'e_ident、e_type、e_machine、e_entry 等头字段与前 64 字节。',
  },
  {
    id: 'linker',
    label: '节 / 符号 / 重定位',
    role: '链接器 / 调试器视角',
    description: '节头表、.symtab / .dynsym 符号、.rela.* 重定位与字符串表。',
  },
  {
    id: 'loader',
    label: '段 · 装载器',
    role: '装载器 / 内核视角',
    description: '程序头表：PT_LOAD、PT_INTERP、PT_DYNAMIC、PT_GNU_STACK / RELRO。',
  },
  {
    id: 'dynamic',
    label: '动态段 / 版本',
    role: '动态链接器视角',
    description: 'DT_NEEDED、DT_SONAME、RUNPATH / RPATH、BIND_NOW 与版本表。',
  },
  {
    id: 'security',
    label: '安全 / 加固',
    role: '安全 / 调试器视角',
    description: '8 项加固启发式（带原始证据）、notes、Build ID 与 CET 属性。',
  },
];

const BUILTIN_SAMPLES: Array<{ path: string; testId: string; label: string; blurb: string }> = [
  { path: 'greet/greet_hardened', testId: 'greet_hardened', label: 'greet_hardened', blurb: 'PIE · full RELRO · FORTIFY + canary' },
  { path: 'hello/hello_pie', testId: 'hello_pie', label: 'hello_pie', blurb: 'PIE · 4 PT_LOAD · _start' },
  { path: 'greet/greet_lazy', testId: 'greet_lazy', label: 'greet_lazy', blurb: 'partial RELRO · lazy' },
  { path: 'runtime/runtime', testId: 'runtime', label: 'runtime', blurb: 'PT_TLS · init_array · atexit' },
  { path: 'runtime/libtls.so.1', testId: 'libtls.so.1', label: 'libtls.so.1', blurb: '共享库 · global-dynamic TLS' },
  { path: 'runtime/runtime.debug', testId: 'runtime.debug', label: 'runtime.debug', blurb: '调试信息 ELF · 装入节 NOBITS' },
  { path: 'hello/hello.o', testId: 'hello.o', label: 'hello.o', blurb: 'ET_REL 目标文件 · 无程序头' },
  { path: 'tiny/tiny_flat', testId: 'tiny_flat', label: 'tiny_flat', blurb: '静态 ET_EXEC · link_flat.ld' },
];

const HARDENING_STATUS: Record<HardeningStatus, { label: string; badge: string; cell: string }> = {
  pass: { label: '通过', badge: 'border-rodata/40 bg-rodata/10 text-rodata', cell: 'border-rodata/30 bg-rodata/5' },
  warn: { label: '注意', badge: 'border-data/40 bg-data/10 text-data', cell: 'border-data/30 bg-data/5' },
  info: { label: '信息', badge: 'border-code/40 bg-code/10 text-code', cell: 'border-code/25 bg-code/5' },
};

type ExplorerError = {
  code: string;
  title: string;
  message: string;
  hint?: string;
  bytesHex?: string;
};

type ExplorerState =
  | { status: 'idle' }
  | { status: 'analyzing'; fileName: string; message: string }
  | {
      status: 'ready';
      analysis: UploadAnalysis;
      via: 'main' | 'worker';
      elapsedMs: number;
      isUpload: boolean;
    }
  | { status: 'error'; error: ExplorerError };

async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('无法读取本地文件'));
    reader.readAsArrayBuffer(file);
  });
}

function SummaryChip({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-line/75 bg-ink/45 px-3 py-2">
      <p className="font-mono text-[9.5px] uppercase tracking-wider text-muted">{label}</p>
      <p className={clsx('mt-0.5 break-words font-mono text-[12px] font-medium', tone ?? 'text-paper')}>
        {value}
      </p>
    </div>
  );
}

function TableShell({
  title,
  subtitle,
  count,
  children,
}: {
  title: string;
  subtitle?: string;
  count?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-ink/45 p-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[13px] font-semibold text-paper">{title}</h4>
        {count && <span className="font-mono text-[10px] text-muted">{count}</span>}
      </div>
      {subtitle && <p className="mt-0.5 text-[11px] leading-5 text-muted">{subtitle}</p>}
      <div className="mt-2 overflow-x-auto rounded-xl border border-line/75">{children}</div>
    </div>
  );
}

export function FreeExplorer({
  onSecurityViewed,
}: {
  /** Called once an ELF is analyzed and the security lens is viewed. */
  onSecurityViewed?: () => void;
}) {
  const [state, setState] = useState<ExplorerState>({ status: 'idle' });
  const [lensId, setLensId] = useState<ExplorerLensId>('file');
  const [symbolFilter, setSymbolFilter] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const requestSeq = useRef(0);
  const securityNotifiedFor = useRef<UploadAnalysis | null>(null);
  const rootRef = useRef<HTMLElement>(null);

  const runAnalysis = useCallback(async (fileName: string, bytes: Uint8Array, isUpload: boolean, seq: number) => {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    setState({
      status: 'analyzing',
      fileName,
      message: `正在${bytes.length > WORKER_THRESHOLD_BYTES ? ' Web Worker 中' : '本机'}解析 ${fileName}（${formatFileSize(bytes.length)}）…`,
    });
    const outcome = await analyzeElfUpload(fileName, bytes);
    if (requestSeq.current !== seq) return;
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (outcome.ok) {
      setLensId('file');
      setState({
        status: 'ready',
        analysis: outcome.analysis,
        via: outcome.via,
        elapsedMs: Math.max(1, Math.round(ended - started)),
        isUpload,
      });
    } else {
      setState({
        status: 'error',
        error: { code: outcome.stage, title: 'ELF 解析失败', message: outcome.message, hint: '解析器返回了结构化错误，页面仍可继续使用；可以换一个文件或选择内置样本。' },
      });
    }
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      const seq = requestSeq.current + 1;
      requestSeq.current = seq;
      setLensId('file');
      setSymbolFilter('');

      if (file.size > MAX_UPLOAD_BYTES) {
        const preflight = preflightElfUpload(new Uint8Array(0), file.size);
        if (!preflight.ok) {
          setState({
            status: 'error',
            error: { code: preflight.code, title: preflight.title, message: preflight.message, hint: preflight.hint },
          });
        }
        return;
      }

      setState({ status: 'analyzing', fileName: file.name, message: `正在读取本地文件 ${file.name}（${formatFileSize(file.size)}）…` });
      try {
        const bytes = await readFileBytes(file);
        if (requestSeq.current !== seq) return;
        const preflight = preflightElfUpload(bytes);
        if (!preflight.ok) {
          setState({
            status: 'error',
            error: {
              code: preflight.code,
              title: preflight.title,
              message: preflight.message,
              hint: preflight.hint,
              ...(preflight.bytesHex ? { bytesHex: preflight.bytesHex } : {}),
            },
          });
          return;
        }
        await runAnalysis(file.name, bytes, true, seq);
      } catch (error) {
        if (requestSeq.current !== seq) return;
        setState({
          status: 'error',
          error: { code: 'read', title: '无法读取本地文件', message: errorMessage(error), hint: '请确认浏览器允许读取该文件，然后重试。' },
        });
      }
    },
    [runAnalysis],
  );

  const loadBuiltin = useCallback(
    async (path: string) => {
      const seq = requestSeq.current + 1;
      requestSeq.current = seq;
      setLensId('file');
      setSymbolFilter('');
      setState({ status: 'analyzing', fileName: path, message: `正在读取内置真实样本 ${path}…` });
      try {
        const manifest = await loadManifest();
        const found = findArtifact(manifest, path);
        if (!found) throw new Error(`manifest 中缺少样本 ${path}`);
        const bytes = await loadArtifactBytes(path);
        if (requestSeq.current !== seq) return;
        const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const outcome = analyzeElfOnMainThread(path, bytes);
        const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (outcome.ok) {
          setState({
            status: 'ready',
            analysis: outcome.analysis,
            via: 'main',
            elapsedMs: Math.max(1, Math.round(ended - started)),
            isUpload: false,
          });
        } else {
          setState({ status: 'error', error: { code: outcome.stage, title: '内置样本解析失败', message: outcome.message } });
        }
      } catch (error) {
        setState({ status: 'error', error: { code: 'load', title: '无法加载内置样本', message: errorMessage(error) } });
      }
    },
    [],
  );

  useEffect(() => {
    if (state.status !== 'ready' || lensId !== 'security') return;
    if (securityNotifiedFor.current === state.analysis) return;
    securityNotifiedFor.current = state.analysis;
    onSecurityViewed?.();
  }, [state, lensId, onSecurityViewed]);

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void handleFile(file);
    // Allow selecting the same file again after an error.
    event.target.value = '';
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) void handleFile(file);
  };

  const analysis = state.status === 'ready' ? state.analysis : null;
  const activeLens = LENSES.find((candidate) => candidate.id === lensId) ?? LENSES[0];
  const filteredSymbols = useMemo(() => {
    if (!analysis) return [];
    const query = symbolFilter.trim().toLowerCase();
    const rows = analysis.symbols.filter((symbol) =>
      query.length === 0 ? true : symbol.name.toLowerCase().includes(query),
    );
    return rows.slice(0, 100);
  }, [analysis, symbolFilter]);

  return (
    <section
      id="free-explorer"
      ref={rootRef}
      className="panel scroll-mt-24 overflow-hidden p-5 sm:p-6"
      data-testid="free-explorer"
      aria-label="自由探索：本地 ELF 上传与视角透镜"
    >
      <SectionHeading
        eyebrow="Free explorer · local only"
        title="自由探索：打开任意 x86-64 ELF，用视角透镜逐层读它"
        description="上传本地 ELF（或点一个内置真实样本）：浏览器内用同一个 parseElf() 解析头部、节、段、符号、重定位、动态段、版本表、notes 与加固启发式。文件不会发送到服务器；≤64 MB，超过 1 MB 自动放进 Web Worker。"
        right={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rodata/35 bg-rodata/10 px-2.5 py-1 font-mono text-[10px] text-rodata">
              <Lock className="h-3 w-3" aria-hidden="true" />
              仅浏览器本地解析 · 不上传
            </span>
            <span className="rounded-full border border-code/35 bg-code/10 px-2.5 py-1 font-mono text-[10px] text-code">
              上限 64 MB · &gt;1 MB 用 Web Worker
            </span>
            <span className="rounded-full border border-data/35 bg-data/10 px-2.5 py-1 font-mono text-[10px] text-data">
              支持范围：ELF64 · 小端 · x86-64
            </span>
          </>
        }
      />

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div
          data-testid="explorer-dropzone"
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={clsx(
            'rounded-2xl border-2 border-dashed p-4 transition-colors',
            dragOver ? 'border-code/70 bg-code/10' : 'border-line-strong/80 bg-ink/45',
          )}
        >
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-code/35 bg-code/10 text-code">
              <HardDriveUpload className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-[14px] font-semibold text-paper">上传本地 ELF 文件</h3>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                拖拽文件到这里，或点击选择文件。仅支持 Linux x86-64 的 ELF64 小端；ELF32 / 大端 / 其它架构会给出明确提示，不会上传或执行任何内容。
              </p>
              <input
                type="file"
                data-testid="explorer-file-input"
                aria-label="选择本地 ELF 文件"
                accept=".elf,.o,.so,.so.*,.bin,.out,.debug,application/octet-stream"
                onChange={onInputChange}
                className="mt-3 block w-full cursor-pointer rounded-xl border border-line bg-ink/65 px-3 py-2 text-[12px] text-paper file:mr-3 file:rounded-lg file:border-0 file:bg-code/15 file:px-3 file:py-1.5 file:font-mono file:text-[11px] file:text-code"
              />
              <p className="mt-2 text-[11px] leading-5 text-muted" data-testid="explorer-privacy">
                <Lock className="mr-1 inline h-3 w-3 text-rodata" aria-hidden="true" />
                文件只通过 <span className="font-mono">File.arrayBuffer()</span> 在本页内存中解析；不发起网络请求、不上传服务器、不执行 ELF 中的任何机器码。
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-line/80 bg-ink/45 p-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-data" aria-hidden="true" />
            <h3 className="text-[13.5px] font-semibold text-paper">没有手边的 ELF？试试内置真实样本</h3>
          </div>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2" role="group" aria-label="内置真实样本">
            {BUILTIN_SAMPLES.map((sample) => (
              <button
                key={sample.path}
                type="button"
                data-testid={`explorer-sample-${sample.testId}`}
                onClick={() => void loadBuiltin(sample.path)}
                className="rounded-xl border border-line bg-surface/55 px-3 py-2 text-left transition-colors hover:border-code/40 hover:bg-surface-2/60"
              >
                <span className="block font-mono text-[11.5px] font-semibold text-paper">{sample.label}</span>
                <span className="mt-0.5 block font-mono text-[9.5px] leading-4 text-muted">{sample.blurb}</span>
              </button>
            ))}
          </div>
          <p className="mt-2.5 font-mono text-[10px] leading-5 text-muted">
            内置样本来自 public/samples（真实构建产物）；上传分析完全在本地完成。
          </p>
        </div>
      </div>

      <div className="mt-4" data-testid="explorer-status" data-status={state.status}>
        {state.status === 'analyzing' && (
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-ink/50 p-4" role="status">
            <LoaderCircle className="h-5 w-5 animate-spin text-code" aria-hidden="true" />
            <div>
              <p className="text-[13px] font-medium text-paper">正在解析 {state.fileName}</p>
              <p className="mt-0.5 text-[11.5px] leading-5 text-muted">{state.message}</p>
            </div>
          </div>
        )}

        {state.status === 'idle' && (
          <div className="rounded-2xl border border-line/75 bg-ink/40 p-4 text-[12.5px] leading-6 text-muted">
            还没有选择文件。上传一个本地 x86-64 ELF，或从右侧点一个内置真实样本开始：解析完成后会出现“文件 / 头部、节 / 符号 / 重定位、段 · 装载器、动态段 / 版本、安全 / 加固”五个视角透镜。
          </div>
        )}

        {state.status === 'error' && (
          <div
            role="alert"
            data-testid="explorer-error"
            data-code={state.error.code}
            className="rounded-2xl border border-danger/35 bg-danger/5 p-4"
          >
            <div className="flex items-center gap-2 text-danger">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-[14px] font-semibold">{state.error.title}</h3>
              <span className="ml-auto rounded-full border border-danger/35 bg-danger/10 px-2 py-0.5 font-mono text-[9.5px]">
                {state.error.code}
              </span>
            </div>
            <p className="mt-2 text-[12.5px] leading-6 text-paper/90">{state.error.message}</p>
            {state.error.bytesHex && (
              <p className="mt-2 rounded-lg border border-line/70 bg-ink/70 px-2.5 py-1.5 font-mono text-[10.5px] text-muted">
                文件前 16 字节：{state.error.bytesHex}
              </p>
            )}
            {state.error.hint && (
              <p className="mt-2 rounded-xl border border-data/25 bg-data/5 px-3 py-2 text-[11.5px] leading-5 text-paper/80">
                <span className="font-mono text-data">提示 · </span>
                {state.error.hint}
              </p>
            )}
            <p className="mt-2 text-[11.5px] leading-5 text-muted">
              错误不会影响页面：可以直接改选另一个文件，或点上方内置样本继续探索。
            </p>
          </div>
        )}

        {state.status === 'ready' && analysis && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-line bg-ink/45 p-4" data-testid="explorer-overview">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-rodata/35 bg-rodata/10 px-2.5 py-0.5 font-mono text-[10px] text-rodata">
                  {state.isUpload ? '本地上传 · 未上传服务器' : '内置真实样本'}
                </span>
                <span className="rounded-full border border-code/35 bg-code/10 px-2.5 py-0.5 font-mono text-[10px] text-code">
                  {analysis.family.label}
                </span>
                <span className="mono-chip">{formatFileSize(analysis.size)}</span>
                <span className="mono-chip">{state.via === 'worker' ? 'Web Worker 解析' : '主线程解析'} · {state.elapsedMs} ms</span>
                <span className="mono-chip">只读 · 不执行</span>
              </div>
              <h3 className="mt-2.5 break-all font-mono text-[15px] font-semibold text-paper" data-testid="explorer-file-name">
                {analysis.fileName}
              </h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <SummaryChip label="格式" value={`${analysis.summary.classLabel} · ${analysis.summary.byteOrder}`} tone="text-code" />
                <SummaryChip label="e_type" value={analysis.summary.typeName} tone="text-data" />
                <SummaryChip label="e_machine" value={analysis.summary.machineName} />
                <SummaryChip label="e_entry" value={analysis.summary.entry} tone="text-code" />
                <SummaryChip label="程序头" value={`${analysis.summary.phnum} 项 @ ${analysis.summary.phoff}`} />
                <SummaryChip label="节头" value={`${analysis.summary.sectionCount} 项 @ ${analysis.summary.shoff}`} />
                <SummaryChip
                  label="符号 / 重定位 / 调试节"
                  value={`symtab ${analysis.summary.symtabCount} · dynsym ${analysis.summary.dynsymCount} · rela ${analysis.summary.relocCount} · debug ${analysis.summary.debugCount}`}
                />
                <SummaryChip
                  label="动态链接"
                  value={
                    analysis.dynamic
                      ? `NEEDED ${analysis.dynamic.needed.length} 项${analysis.dynamic.soname ? ` · SONAME ${analysis.dynamic.soname}` : ''}`
                      : '没有 .dynamic（静态或 ET_REL）'
                  }
                  tone="text-dyn"
                />
              </div>
              {analysis.summary.interp && (
                <p className="mt-2.5 break-all rounded-lg border border-line/70 bg-ink/60 px-2.5 py-1.5 font-mono text-[10.5px] text-paper/85">
                  PT_INTERP · {analysis.summary.interp}
                </p>
              )}
              {analysis.warnings.length > 0 && (
                <ul className="mt-3 space-y-1.5" data-testid="explorer-warnings">
                  {analysis.warnings.map((warning) => (
                    <li key={warning} className="rounded-lg border border-data/30 bg-data/5 px-2.5 py-2 text-[11.5px] leading-5 text-paper/85">
                      <span className="font-mono text-data">注意 · </span>
                      {warning}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-line bg-ink/45 p-3.5" data-testid="explorer-lens-bar">
              <div className="flex flex-wrap items-center gap-2">
                <span className="eyebrow">Perspective lens</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="自由探索视角透镜">
                  {LENSES.map((candidate) => {
                    const active = candidate.id === lensId;
                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        data-testid={`explorer-lens-${candidate.id}`}
                        aria-pressed={active}
                        onClick={() => setLensId(candidate.id)}
                        className={clsx(
                          'rounded-lg border px-2.5 py-1 font-mono text-[10.5px] transition-colors',
                          active
                            ? 'border-code/55 bg-code/10 text-code'
                            : 'border-line bg-surface/60 text-muted hover:border-line-strong hover:text-paper',
                        )}
                      >
                        {candidate.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <p className="mt-2 text-[12px] leading-5 text-paper/85" data-testid="explorer-lens-note">
                <span className="font-mono font-semibold text-code">{activeLens.role}：</span>
                {activeLens.description}
              </p>
            </div>

            <div data-testid={`explorer-view-${lensId}`} className="space-y-3.5">
              {lensId === 'file' && (
                <>
                  <div className="rounded-2xl border border-line bg-ink/45 p-3.5">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted">前 64 字节 · ELF 头原始字节</p>
                    <div className="mt-2 space-y-1 overflow-x-auto font-mono text-[11px] leading-6 text-paper/90">
                      {analysis.headerBytesHex.map((row, index) => (
                        <p key={index} className="whitespace-pre">
                          <span className="mr-3 text-muted">0x{(index * 16).toString(16).padStart(2, '0')}</span>
                          {row}
                        </p>
                      ))}
                    </div>
                  </div>
                  <TableShell title="ELF 头字段" subtitle="每个值都来自真实字节；右侧为对应原始字节（小端）" count={`${analysis.headerFacts.length} 项`}>
                    <table className="w-full min-w-[620px] border-collapse text-left text-[11.5px]">
                      <thead className="bg-surface-2/70 font-mono text-[9.5px] uppercase tracking-wider text-muted">
                        <tr>
                          <th className="px-3 py-2 font-medium">字段</th>
                          <th className="px-3 py-2 font-medium">值</th>
                          <th className="px-3 py-2 font-medium">原始字节</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.headerFacts.map((fact) => (
                          <tr key={fact.label} className="border-t border-line/50 align-top">
                            <td className="whitespace-nowrap px-3 py-2 font-mono text-[10.5px] text-muted">{fact.label}</td>
                            <td className="px-3 py-2 text-paper/90">
                              {fact.value}
                              {fact.note && <span className="mt-0.5 block text-[10.5px] text-muted">{fact.note}</span>}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 font-mono text-[10px] text-code">{fact.bytes ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableShell>
                </>
              )}

              {lensId === 'linker' && (
                <>
                  <TableShell
                    title="节头表"
                    subtitle="链接器与调试器读的结构；SHT_NOBITS 的节不占文件空间"
                    count={`显示 ${analysis.sections.length} / 共 ${analysis.sectionsTotal} 个`}
                  >
                    <table className="w-full min-w-[820px] border-collapse text-left text-[11px]">
                      <thead className="bg-surface-2/70 font-mono text-[9.5px] uppercase tracking-wider text-muted">
                        <tr>
                          <th className="px-2.5 py-2 font-medium">#</th>
                          <th className="px-2.5 py-2 font-medium">名称</th>
                          <th className="px-2.5 py-2 font-medium">类型</th>
                          <th className="px-2.5 py-2 font-medium">flags</th>
                          <th className="px-2.5 py-2 font-medium">addr</th>
                          <th className="px-2.5 py-2 font-medium">offset</th>
                          <th className="px-2.5 py-2 font-medium">size</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.sections.map((item) => (
                          <tr key={item.index} className="border-t border-line/45 align-top">
                            <td className="px-2.5 py-1.5 font-mono text-[10px] text-muted">{item.index}</td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10.5px] text-code">{item.name}</td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/85">
                              {item.typeName}
                              {item.note && <span className="mt-0.5 block text-[9.5px] text-data">{item.note}</span>}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono text-[9.5px] text-muted">{item.flags}</td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/85">{item.addr}</td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/85">{item.offset}</td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/85">{item.size}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableShell>

                  <TableShell
                    title="符号表 · .dynsym 与 .symtab"
                    subtitle="动态链接器只看 .dynsym；.symtab 供链接器 / 调试器使用（可能被 strip）"
                    count={`显示 ${filteredSymbols.length} / 共 ${analysis.symbolsTotal} 项${analysis.symbolsTotal > analysis.symbols.length ? `（解析视图截取前 ${analysis.symbols.length} 项）` : ''}`}
                  >
                    <div className="flex flex-wrap items-center gap-2 border-b border-line/50 bg-surface/40 px-2.5 py-2">
                      <label className="font-mono text-[10px] text-muted" htmlFor="explorer-symbol-filter">
                        过滤符号名
                      </label>
                      <input
                        id="explorer-symbol-filter"
                        data-testid="explorer-symbol-filter"
                        value={symbolFilter}
                        onChange={(event) => setSymbolFilter(event.target.value)}
                        placeholder="例如 puts / main / GLIBC"
                        className="w-56 rounded-lg border border-line bg-ink/70 px-2 py-1 font-mono text-[10.5px] text-paper placeholder:text-muted/70"
                      />
                      <span className="font-mono text-[9.5px] text-muted">最多显示 100 项</span>
                    </div>
                    <table className="w-full min-w-[780px] border-collapse text-left text-[11px]">
                      <thead className="bg-surface-2/70 font-mono text-[9.5px] uppercase tracking-wider text-muted">
                        <tr>
                          <th className="px-2.5 py-2 font-medium">表</th>
                          <th className="px-2.5 py-2 font-medium">符号</th>
                          <th className="px-2.5 py-2 font-medium">value</th>
                          <th className="px-2.5 py-2 font-medium">size</th>
                          <th className="px-2.5 py-2 font-medium">bind / type</th>
                          <th className="px-2.5 py-2 font-medium">节</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredSymbols.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-3 py-3 text-[11.5px] text-muted">
                              没有匹配“{symbolFilter}”的符号。
                            </td>
                          </tr>
                        ) : (
                          filteredSymbols.map((symbol) => (
                            <tr key={`${symbol.table}-${symbol.index}`} className="border-t border-line/45">
                              <td className="px-2.5 py-1.5 font-mono text-[9.5px] text-dyn">{symbol.table}</td>
                              <td className="px-2.5 py-1.5 break-all font-mono text-[10.5px] text-paper/90">{symbol.name}</td>
                              <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-code">{symbol.value}</td>
                              <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/80">{symbol.size}</td>
                              <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[9.5px] text-muted">{symbol.bind} / {symbol.type}</td>
                              <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/80">{symbol.section}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </TableShell>

                  <TableShell
                    title="重定位表 · .rela.* / .rel.*"
                    subtitle="链接期与装载期要“打补丁”的位置；R_X86_64_RELATIVE / GLOB_DAT / JUMP_SLOT / TPOFF64 等"
                    count={`显示 ${Math.min(analysis.relocations.length, 80)} / 共 ${analysis.relocationsTotal} 项`}
                  >
                    <table className="w-full min-w-[700px] border-collapse text-left text-[11px]">
                      <thead className="bg-surface-2/70 font-mono text-[9.5px] uppercase tracking-wider text-muted">
                        <tr>
                          <th className="px-2.5 py-2 font-medium">节</th>
                          <th className="px-2.5 py-2 font-medium">offset</th>
                          <th className="px-2.5 py-2 font-medium">类型</th>
                          <th className="px-2.5 py-2 font-medium">符号</th>
                          <th className="px-2.5 py-2 font-medium">addend</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.relocations.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-3 py-3 text-[11.5px] text-muted">没有重定位节。</td>
                          </tr>
                        ) : (
                          analysis.relocations.slice(0, 80).map((rel, index) => (
                            <tr key={`${rel.section}-${rel.offset}-${index}`} className="border-t border-line/45">
                              <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-dyn">{rel.section}</td>
                              <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-code">{rel.offset}</td>
                              <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/85">{rel.typeName}</td>
                              <td className="px-2.5 py-1.5 break-all font-mono text-[10px] text-paper/85">{rel.symbol}</td>
                              <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/80">{rel.addend}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </TableShell>
                </>
              )}

              {lensId === 'loader' && (
                <TableShell
                  title="程序头表 · 内核装载器读的结构"
                  subtitle="PT_LOAD 的 offset 与 vaddr 必须模页对齐同余；PT_INTERP 指定解释器；PT_GNU_STACK 决定栈是否可执行"
                  count={`${analysis.programs.length} 个程序头`}
                >
                  <table className="w-full min-w-[920px] border-collapse text-left text-[11px]">
                    <thead className="bg-surface-2/70 font-mono text-[9.5px] uppercase tracking-wider text-muted">
                      <tr>
                        <th className="px-2.5 py-2 font-medium">#</th>
                        <th className="px-2.5 py-2 font-medium">p_type</th>
                        <th className="px-2.5 py-2 font-medium">权限</th>
                        <th className="px-2.5 py-2 font-medium">offset</th>
                        <th className="px-2.5 py-2 font-medium">vaddr</th>
                        <th className="px-2.5 py-2 font-medium">filesz</th>
                        <th className="px-2.5 py-2 font-medium">memsz</th>
                        <th className="px-2.5 py-2 font-medium">align</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.programs.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-3 py-3 text-[11.5px] text-muted">
                            没有程序头（e_phnum = {analysis.summary.phnum}）：这是 ET_REL 目标文件或去除程序头的文件，不能直接交给内核装载。
                          </td>
                        </tr>
                      ) : (
                        analysis.programs.map((program) => (
                          <tr key={program.index} className="border-t border-line/45 align-top">
                            <td className="px-2.5 py-1.5 font-mono text-[10px] text-muted">{program.index}</td>
                            <td className="px-2.5 py-1.5 font-mono text-[10.5px] text-data">
                              {program.typeName}
                              {program.note && <span className="mt-0.5 block text-[9.5px] text-muted">{program.note}</span>}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/90">
                              {program.perms} <span className="text-muted">({program.rawFlags})</span>
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/85">{program.offset}</td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-code">{program.vaddr}</td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/85">{program.filesz}</td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-paper/85">{program.memsz}</td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] text-muted">{program.align}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </TableShell>
              )}

              {lensId === 'dynamic' && (
                <>
                  {analysis.dynamic ? (
                    <>
                      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" data-testid="explorer-dynamic-summary">
                        <SummaryChip label="DT_SONAME" value={analysis.dynamic.soname ?? '（无）'} tone="text-dyn" />
                        <SummaryChip label="DT_NEEDED" value={analysis.dynamic.needed.length > 0 ? analysis.dynamic.needed.join(', ') : '（无）'} tone="text-dyn" />
                        <SummaryChip label="DT_RUNPATH / DT_RPATH" value={`${analysis.dynamic.runpath ?? '（无）'}${analysis.dynamic.rpath ? ` / ${analysis.dynamic.rpath}` : ''}`} />
                        <SummaryChip
                          label="BIND_NOW / RELRO"
                          value={analysis.dynamic.bindNow ? `是 · ${analysis.dynamic.bindNowReasons.join('、')}` : '未设置（可能 lazy）'}
                          tone={analysis.dynamic.bindNow ? 'text-rodata' : 'text-data'}
                        />
                      </div>
                      <TableShell title="动态段 .dynamic" subtitle="ld.so 读取的标签：NEEDED / SONAME / RUNPATH / PLTGOT / JMPREL / FLAGS / FLAGS_1…" count={`${analysis.dynamic.entries.length} 项`}>
                        <table className="w-full min-w-[520px] border-collapse text-left text-[11px]">
                          <thead className="bg-surface-2/70 font-mono text-[9.5px] uppercase tracking-wider text-muted">
                            <tr>
                              <th className="px-3 py-2 font-medium">tag</th>
                              <th className="px-3 py-2 font-medium">值</th>
                            </tr>
                          </thead>
                          <tbody>
                            {analysis.dynamic.entries.map((entry, index) => (
                              <tr key={`${entry.tag}-${index}`} className="border-t border-line/45">
                                <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[10.5px] text-dyn">{entry.tag}</td>
                                <td className="px-3 py-1.5 break-all font-mono text-[10.5px] text-paper/85">{entry.value}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </TableShell>
                    </>
                  ) : (
                    <div className="rounded-2xl border border-line/75 bg-ink/45 p-4 text-[12.5px] leading-6 text-muted" data-testid="explorer-dynamic-summary">
                      没有 <span className="font-mono">.dynamic</span>：这是一个静态链接的可执行文件，或 ET_REL 目标文件。ld.so 不会参与它的装载。
                    </div>
                  )}

                  <TableShell
                    title="GNU 符号版本表"
                    subtitle="VERNEED 要求其它库提供的版本节点；VERDEF 导出本库的版本节点"
                    count={`${analysis.versions.rowCount} 条 .gnu.version 项`}
                  >
                    <div className="grid gap-3 p-3 sm:grid-cols-2" data-testid="explorer-versions">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-wider text-muted">VERNEED（需要）</p>
                        {analysis.versions.needs.length === 0 ? (
                          <p className="mt-1.5 text-[11.5px] text-muted">（无）</p>
                        ) : (
                          analysis.versions.needs.map((record) => (
                            <div key={record.file} className="mt-1.5 rounded-lg border border-line/70 bg-surface/45 px-2.5 py-2">
                              <p className="font-mono text-[10.5px] text-dyn">{record.file}</p>
                              <p className="mt-0.5 break-words font-mono text-[10px] text-paper/85">{record.versions.join(' · ')}</p>
                            </div>
                          ))
                        )}
                      </div>
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-wider text-muted">VERDEF（导出）</p>
                        {analysis.versions.defs.length === 0 ? (
                          <p className="mt-1.5 text-[11.5px] text-muted">（无）</p>
                        ) : (
                          analysis.versions.defs.map((record) => (
                            <div key={record.index} className="mt-1.5 rounded-lg border border-line/70 bg-surface/45 px-2.5 py-2">
                              <p className="font-mono text-[10.5px] text-dyn">index {record.index} · flags {record.flags} {record.base ? '· base' : ''}</p>
                              <p className="mt-0.5 break-words font-mono text-[10px] text-paper/85">{record.names.join(' · ') || '（无命名节点）'}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </TableShell>
                </>
              )}

              {lensId === 'security' && (
                <>
                  <div className="rounded-2xl border border-line bg-ink/45 p-3.5" data-testid="explorer-hardening">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="flex items-center gap-1.5 text-[13px] font-semibold text-paper">
                        <ShieldCheck className="h-4 w-4 text-rodata" aria-hidden="true" />
                        加固启发式 · {analysis.fileName}
                      </h4>
                      <span className="font-mono text-[10px] text-muted">
                        通过 {analysis.hardening.counts.pass} / 注意 {analysis.hardening.counts.warn} / 信息 {analysis.hardening.counts.info}
                      </span>
                    </div>
                    <p className="mt-1.5 rounded-xl border border-data/30 bg-data/5 px-3 py-2 text-[11.5px] leading-5 text-paper/80" data-testid="explorer-hardening-disclaimer">
                      <span className="font-mono text-data">边界 · </span>
                      启发式检查：只说明文件中存在或缺少哪些字段 / 符号 / 标记，不是完整安全评估，也不判断运行时内核 / CPU / 加载器是否真正启用（例如 CET）。
                    </p>
                    <div className="mt-3 grid gap-2.5 lg:grid-cols-2">
                      {analysis.hardening.checks.map((check) => {
                        const meta = HARDENING_STATUS[check.status];
                        return (
                          <div
                            key={check.id}
                            data-testid={`explorer-check-${check.id}`}
                            data-status={check.status}
                            className={clsx('rounded-xl border p-3', meta.cell)}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[12.5px] font-medium text-paper">{check.label}</p>
                              <span className={clsx('rounded-full border px-2 py-0.5 font-mono text-[9.5px]', meta.badge)}>
                                {meta.label}
                              </span>
                            </div>
                            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/90">{check.summary}</p>
                            <p className="mt-1 text-[11.5px] leading-5 text-muted">{check.detail}</p>
                            {check.evidence.length > 0 && (
                              <div className="mt-2 space-y-1.5">
                                {check.evidence.slice(0, 3).map((item, index) => (
                                  <div key={`${item.label}-${index}`} className="rounded-lg border border-line/65 bg-ink/55 px-2.5 py-1.5">
                                    <p className="font-mono text-[9.5px] text-data">{item.label}</p>
                                    <p className="mt-0.5 break-words text-[11px] leading-5 text-paper/85">{item.value}</p>
                                    {item.bytes && (
                                      <p className="mt-1 break-all rounded border border-line/65 bg-ink/75 px-2 py-1 font-mono text-[9.5px] leading-4 text-paper/75">
                                        {item.bytes.length > 220 ? `${item.bytes.slice(0, 220)}…` : item.bytes}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <TableShell
                    title="Notes · Build ID / ABI / GNU property"
                    subtitle="构建标识、ABI 标签与 CET 声明；调试器 / debuginfod 也靠 Build ID 匹配独立调试文件"
                    count={`${analysis.notes.length} 条 note`}
                  >
                    {analysis.notes.length === 0 ? (
                      <p className="px-3 py-3 text-[11.5px] text-muted">没有 note 节。</p>
                    ) : (
                      <div className="divide-y divide-line/50">
                        {analysis.notes.map((note, index) => (
                          <div key={`${note.section}-${index}`} className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[10.5px] text-code">{note.section}</span>
                              <span className="font-mono text-[10px] text-muted">{note.owner} · {note.typeName} · {note.descSize} B</span>
                            </div>
                            {note.buildId && (
                              <p className="mt-1 break-all font-mono text-[10.5px] text-rodata">Build ID · {note.buildId}</p>
                            )}
                            {note.abi && <p className="mt-1 font-mono text-[10.5px] text-paper/85">ABI · {note.abi}</p>}
                            {note.properties && note.properties.length > 0 && (
                              <p className="mt-1 break-words font-mono text-[10.5px] text-data">{note.properties.join(' / ')}</p>
                            )}
                            <p className="mt-1 break-all font-mono text-[9.5px] leading-5 text-muted">
                              desc: {note.descHex.length > 180 ? `${note.descHex.slice(0, 180)}…` : note.descHex}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </TableShell>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <p className="mt-4 flex items-start gap-2 text-[11.5px] leading-5 text-muted">
        <FileUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-code" aria-hidden="true" />
        <span>
          范围与边界：支持 Linux x86-64 的 ELF64 小端（EI_CLASS=2、EI_DATA=1、e_machine=62）。ELF32、大端、其它架构会显示明确的不支持提示；文件上限 64 MB，超过 1 MB 时交给 Web Worker（不可用则回退主线程）。
        </span>
      </p>
    </section>
  );
}
