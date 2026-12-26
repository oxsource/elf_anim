import { useState } from 'react';
import clsx from 'clsx';
import { FileCode2 } from 'lucide-react';

export type SourceMapTone = 'code' | 'rodata' | 'data' | 'bss' | 'dyn' | 'symbols' | 'debug';

const TONE_CHIP: Record<SourceMapTone, string> = {
  code: 'border-code/35 bg-code/10 text-code',
  rodata: 'border-rodata/35 bg-rodata/10 text-rodata',
  data: 'border-data/35 bg-data/10 text-data',
  bss: 'border-dashed border-bss/45 bg-bss/10 text-bss',
  dyn: 'border-dyn/35 bg-dyn/10 text-dyn',
  symbols: 'border-line-strong bg-surface-2 text-paper/85',
  debug: 'border-line bg-ink/60 text-muted',
};

const TONE_ACTIVE: Record<SourceMapTone, string> = {
  code: 'bg-code/10',
  rodata: 'bg-rodata/10',
  data: 'bg-data/10',
  bss: 'bg-bss/10',
  dyn: 'bg-dyn/10',
  symbols: 'bg-surface-2',
  debug: 'bg-surface-2/70',
};

export type SourceMapItem = {
  id: string;
  title: string;
  lineStart: number;
  lineEnd: number;
  tone: SourceMapTone;
  /** Where the bytes land in ELF, e.g. `.rodata 0x401000 · 16 B`. */
  place: string;
  /** Segment / header relationship, e.g. `PT_LOAD[1] R-- · 文件偏移 0x2000`. */
  segment: string;
  note: string;
};

export type SourceMapFile = {
  id: string;
  path: string;
  language: string;
  source: string;
  items: SourceMapItem[];
};

/**
 * Shared chapter source panel: shows real sample source code and keeps every
 * mapped line tied to its ELF section, segment and address. Lines and mapping
 * cards stay in sync when either side is clicked.
 */
export function SourceMap({
  eyebrow = 'Source map',
  title,
  description,
  files,
  testId = 'source-map',
  defaultFileId,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  files: SourceMapFile[];
  testId?: string;
  defaultFileId?: string;
}) {
  const [activeFileId, setActiveFileId] = useState(
    () => files.find((file) => file.id === defaultFileId)?.id ?? files[0]?.id ?? '',
  );
  const [selectedId, setSelectedId] = useState(
    () =>
      files.find((file) => file.id === defaultFileId)?.items[0]?.id ?? files[0]?.items[0]?.id ?? '',
  );
  const activeFile = files.find((file) => file.id === activeFileId) ?? files[0];
  if (!activeFile) return null;
  const activeItem = activeFile.items.find((item) => item.id === selectedId) ?? activeFile.items[0];

  const chooseFile = (file: SourceMapFile) => {
    setActiveFileId(file.id);
    setSelectedId(file.items[0]?.id ?? '');
  };

  const lineOwner = (lineNumber: number) =>
    activeFile.items
      .filter((item) => lineNumber >= item.lineStart && lineNumber <= item.lineEnd)
      .sort(
        (a, b) => a.lineEnd - a.lineStart - (b.lineEnd - b.lineStart) || a.lineStart - b.lineStart,
      )[0];

  const body = activeFile.source.replace(/\n$/, '').split('\n');

  return (
    <section
      className="rounded-2xl border border-line/80 bg-ink/50 p-4 sm:p-5"
      aria-label={`${title}：源码到节与段的对应`}
      data-testid={testId}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">{eyebrow}</p>
          <h3 className="mt-0.5 text-[14.5px] font-semibold text-paper">{title}</h3>
          {description && (
            <p className="mt-1 max-w-4xl text-[12px] leading-5 text-muted">{description}</p>
          )}
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rodata/35 bg-rodata/10 px-2.5 py-1 font-mono text-[10px] text-rodata">
          <FileCode2 className="h-3 w-3" aria-hidden="true" />
          真实源码 · {activeFile.path}
        </span>
      </div>

      {files.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="案例源码文件">
          {files.map((file) => (
            <button
              key={file.id}
              type="button"
              role="tab"
              aria-selected={file.id === activeFile.id}
              data-testid={`${testId}-file-${file.id}`}
              onClick={() => chooseFile(file)}
              className={clsx(
                'rounded-lg border px-2.5 py-1 font-mono text-[10.5px] transition-colors',
                file.id === activeFile.id
                  ? 'border-code/45 bg-code/10 text-code'
                  : 'border-line bg-ink/45 text-muted hover:border-line-strong hover:text-paper',
              )}
            >
              {file.path.split('/').pop() ?? file.path}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div className="min-w-0 overflow-hidden rounded-xl border border-line/75 bg-ink/60">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 bg-surface-2/50 px-3 py-2">
            <span className="font-mono text-[10.5px] text-paper/85">{activeFile.path}</span>
            <span className="font-mono text-[9.5px] text-muted">
              {body.length} 行 · 点击彩色行查看落点
            </span>
          </div>
          <div
            className="max-h-[340px] overflow-auto py-1.5 font-mono text-[10.5px] leading-[1.65]"
            data-testid={`${testId}-code`}
          >
            {body.map((line, index) => {
              const lineNumber = index + 1;
              const owner = lineOwner(lineNumber);
              if (!owner) {
                return (
                  <div key={lineNumber} className="flex items-start gap-2 px-2">
                    <span className="w-6 shrink-0 select-none text-right text-[9.5px] text-muted/60">
                      {lineNumber}
                    </span>
                    <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-muted/80">
                      {line.length > 0 ? line : ' '}
                    </span>
                  </div>
                );
              }
              const active = owner.id === activeItem?.id;
              return (
                <button
                  key={lineNumber}
                  type="button"
                  data-source-line={lineNumber}
                  data-source-item={owner.id}
                  aria-pressed={active}
                  onClick={() => setSelectedId(owner.id)}
                  className={clsx(
                    'flex w-full items-start gap-2 px-2 text-left transition-colors',
                    active
                      ? `${TONE_ACTIVE[owner.tone]} border-l-2 border-l-current`
                      : 'border-l-2 border-l-transparent hover:bg-surface-2/60',
                  )}
                >
                  <span className="w-6 shrink-0 select-none text-right text-[9.5px] text-muted/60">
                    {lineNumber}
                  </span>
                  <span
                    className={clsx(
                      'min-w-0 flex-1 whitespace-pre-wrap break-words',
                      active
                        ? TONE_CHIP[owner.tone].split(' ').slice(2).join(' ')
                        : 'text-paper/85',
                    )}
                  >
                    {line.length > 0 ? line : ' '}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-w-0 space-y-2" data-testid={`${testId}-items`}>
          {activeFile.items.map((item) => {
            const selected = item.id === activeItem?.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`${testId}-item-${item.id}`}
                aria-pressed={selected}
                onClick={() => setSelectedId(item.id)}
                className={clsx(
                  'block w-full min-w-0 rounded-xl border px-3 py-2 text-left transition-colors',
                  selected
                    ? 'border-code/45 bg-code/5'
                    : 'border-line/70 bg-ink/45 hover:border-line-strong hover:bg-surface-2/50',
                )}
              >
                <span className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={clsx(
                      'rounded border px-1.5 py-0.5 font-mono text-[9px]',
                      TONE_CHIP[item.tone],
                    )}
                  >
                    {item.tone === 'code'
                      ? '.text'
                      : item.tone === 'symbols'
                        ? '符号'
                        : item.tone === 'dyn'
                          ? '重定位'
                          : item.tone === 'debug'
                            ? '调试'
                            : `.${item.tone}`}
                  </span>
                  <span className="min-w-0 font-mono text-[11px] font-semibold text-paper">
                    {item.title}
                  </span>
                  <span className="ml-auto font-mono text-[9.5px] text-muted">
                    L{item.lineStart}
                    {item.lineEnd !== item.lineStart ? `–L${item.lineEnd}` : ''}
                  </span>
                </span>
                <span className="mt-1 block break-words font-mono text-[10px] leading-4 text-paper/85">
                  → {item.place}
                </span>
                <span className="mt-0.5 block break-words font-mono text-[9.5px] leading-4 text-muted">
                  {item.segment}
                </span>
              </button>
            );
          })}
          {activeItem && (
            <div
              className="rounded-xl border border-line/70 bg-ink/45 px-3 py-2 text-[11.5px] leading-5 text-muted"
              data-testid={`${testId}-detail`}
            >
              <span className="font-mono text-[10px] text-code">
                L{activeItem.lineStart}–L{activeItem.lineEnd}
              </span>{' '}
              {activeItem.note}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
