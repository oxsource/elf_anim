import type { ReactNode } from 'react';
import { AlertTriangle, LoaderCircle, ShieldCheck, Sparkles } from 'lucide-react';
import clsx from 'clsx';

export function RealBadge({ children = '真实产物' }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-rodata/35 bg-rodata/10 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-rodata">
      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
      {children}
    </span>
  );
}

export function DemoBadge({ children = '教学模拟' }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-dyn/35 bg-dyn/10 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-dyn">
      <Sparkles className="h-3 w-3" aria-hidden="true" />
      {children}
    </span>
  );
}

export function LoadingPanel({ message = '正在读取真实 ELF 字节…' }: { message?: string }) {
  return (
    <div className="panel flex min-h-[220px] flex-col items-center justify-center gap-3 p-8 text-center">
      <LoaderCircle className="h-6 w-6 animate-spin text-code" aria-hidden="true" />
      <p className="text-sm text-paper" role="status">
        {message}
      </p>
      <p className="font-mono text-[11px] text-muted">public/samples/manifest.json + 原始字节</p>
    </div>
  );
}

export function ErrorPanel({
  message,
  title = '样本加载或解析失败',
  action,
}: {
  message: string;
  title?: string;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="panel flex flex-col items-start gap-3 border-danger/35 bg-danger/5 p-6"
    >
      <div className="flex items-center gap-2 text-danger">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        <h2 className="text-base font-semibold">{title}</h2>
      </div>
      <p className="text-[13px] leading-6 text-paper/90">{message}</p>
      <p className="text-[12px] leading-5 text-muted">
        解析器对截断、非 ELF 魔数和越界表项返回结构化错误，不会让页面崩溃。可以切换其他真实样本继续探索。
      </p>
      {action}
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  right,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2 className="mt-1.5 text-lg font-semibold leading-snug text-paper">{title}</h2>
        {description && (
          <p className="mt-1.5 max-w-3xl text-[13px] leading-6 text-muted">{description}</p>
        )}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}
