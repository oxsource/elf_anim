import clsx from 'clsx';
import { Archive, BookOpen, Layers, ShieldCheck } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import {
  buildModulePuzzle,
  formatPuzzleAddr,
  type ModulePuzzle,
  type PuzzleModule,
  type PuzzlePiece,
  type PuzzleTone,
} from './modulePuzzle';
import type { ArchiveLinkResult, PatchResult, RealPatchCheck } from './linkerModel';
import type { CalcLinkData } from './useCalcLinkData';

const PIECE_TONE: Record<PuzzleTone, string> = {
  code: 'border-code/50 bg-code/10 text-code',
  rodata: 'border-rodata/45 bg-rodata/10 text-rodata',
  data: 'border-data/45 bg-data/10 text-data',
  bss: 'border-dashed border-bss/55 bg-bss/10 text-bss',
};

const SLOT_TONE: Record<PuzzleTone, string> = {
  code: 'border-l-code/70',
  rodata: 'border-l-rodata/70',
  data: 'border-l-data/70',
  bss: 'border-l-bss/70',
};

const TONE_TEXT: Record<PuzzleTone, string> = {
  code: 'text-code',
  rodata: 'text-rodata',
  data: 'text-data',
  bss: 'text-bss',
};

function OutputPiece({ piece }: { piece: PuzzlePiece }) {
  return (
    <div
      data-testid={`puzzle-piece-${piece.id}`}
      style={{ flexGrow: Number(piece.size), flexBasis: 0 }}
      title={`${piece.objectId} ${piece.section} · ${piece.label} · ${piece.size.toString()} B${
        piece.offset !== undefined ? ` · +0x${piece.offset.toString(16)}` : ''
      }`}
      className={clsx(
        'flex min-w-[52px] min-w-0 flex-col rounded-lg border px-1 py-1 font-mono',
        PIECE_TONE[piece.tone],
      )}
    >
      <span className="truncate text-[8px] font-semibold leading-3">{piece.label}</span>
      <span className="truncate text-[8px] leading-3 opacity-75">{piece.size.toString()} B</span>
    </div>
  );
}

function ModeBadge({ module }: { module: PuzzleModule }) {
  if (module.skipped)
    return (
      <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 font-mono text-[8.5px] text-muted">
        归档跳过
      </span>
    );
  if (module.extracted)
    return (
      <span className="rounded border border-rodata/40 bg-rodata/10 px-1.5 py-0.5 font-mono text-[8.5px] text-rodata">
        归档抽取
      </span>
    );
  return (
    <span className="rounded border border-code/35 bg-code/10 px-1.5 py-0.5 font-mono text-[8.5px] text-code">
      直接输入
    </span>
  );
}

function InputModuleCard({ module }: { module: PuzzleModule }) {
  const moduleKey = module.id.replace(/\./g, '-');
  return (
    <article
      data-testid={`puzzle-module-${moduleKey}`}
      data-extracted={module.extracted ? 'true' : undefined}
      data-skipped={module.skipped ? 'true' : undefined}
      className={clsx(
        'min-w-0 rounded-xl border bg-ink/45 p-2.5',
        module.skipped
          ? 'border-dashed border-line/50 opacity-60'
          : module.extracted
            ? 'border-rodata/45 bg-rodata/5'
            : 'border-line/75',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p
          className="min-w-0 truncate font-mono text-[11px] font-semibold text-paper"
          title={module.path}
        >
          {module.id}
        </p>
        <ModeBadge module={module} />
      </div>
      <p
        className="mt-1 truncate font-mono text-[9.5px] text-muted"
        title={module.defined.join(' / ')}
      >
        定义：{module.defined.join(' / ') || '—'}
      </p>
      <p
        className="mt-0.5 truncate font-mono text-[9.5px] text-muted"
        title={module.references.join(' / ')}
      >
        引用：{module.references.join(' / ') || '—'}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        {module.skipped ? (
          <span className="rounded-md border border-dashed border-line/60 px-2 py-1 font-mono text-[9px] text-muted">
            未进入输出 calc
          </span>
        ) : (
          module.pieces.map((piece) => (
            <span
              key={piece.id}
              data-testid={`module-piece-${piece.id}`}
              className={clsx(
                'rounded-md border px-1.5 py-0.5 font-mono text-[9px]',
                PIECE_TONE[piece.tone],
              )}
            >
              {piece.label} · {piece.size.toString()} B
            </span>
          ))
        )}
      </div>
    </article>
  );
}

function ProcessRow({
  label,
  children,
  testId,
}: {
  label: string;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <div data-testid={testId} className="rounded-xl border border-line/70 bg-ink/45 p-3">
      <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider text-paper/85">
        {label}
      </p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function OutputSections({ puzzle }: { puzzle: ModulePuzzle }) {
  return (
    <div className="mt-2 space-y-2">
      {puzzle.sections.map((section) => (
        <div
          key={section.name}
          data-testid={`puzzle-slot-${section.name.slice(1)}`}
          className={clsx(
            'rounded-xl border border-line/65 border-l-2 bg-ink/40 p-2',
            SLOT_TONE[section.tone],
          )}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <p className="font-mono text-[10px] font-semibold text-paper/90">
              <span className={TONE_TEXT[section.tone]}>{section.name}</span>
            </p>
            <p className="font-mono text-[9px] text-muted">
              {formatPuzzleAddr(section.addr)} · {hexPad(section.size ?? 0n)}（
              {(section.size ?? 0n).toString()} B）· {section.typeName ?? '—'}
            </p>
          </div>
          <div
            className={clsx(
              'mt-1.5 flex flex-wrap gap-1.5',
              section.tone === 'code' && 'sm:flex-nowrap',
            )}
          >
            {section.pieces.map((piece) => (
              <OutputPiece key={piece.id} piece={piece} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ModuleFlow({
  data,
  okLink,
  patches,
  realChecks,
}: {
  data: CalcLinkData;
  okLink: ArchiveLinkResult;
  patches: PatchResult[];
  realChecks: RealPatchCheck[];
}) {
  const puzzle = buildModulePuzzle({ data, okLink, patches, realChecks });
  const mergedSummary = (tone: PuzzleTone, sectionName: string) => {
    const section = puzzle.sections.find((candidate) => candidate.name === sectionName);
    if (!section) return null;
    return (
      <div
        key={section.name}
        data-testid={`puzzle-merge-${section.name.slice(1)}`}
        className="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-line/60 bg-surface/50 px-2 py-1.5"
      >
        <div className="min-w-0">
          <span className={clsx('font-mono text-[10px] font-semibold', TONE_TEXT[tone])}>
            {section.name}
          </span>{' '}
          <span className="font-mono text-[9.5px] text-muted">
            {formatPuzzleAddr(section.addr)} · {hexPad(section.size ?? 0n)}（
            {(section.size ?? 0n).toString()} B）
          </span>
          <p className="mt-0.5 font-mono text-[9px] leading-4 text-muted">
            来自：{section.pieces.map((piece) => `${piece.objectId} · ${piece.label}`).join(' + ')}
          </p>
        </div>
      </div>
    );
  };

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="模块拼图：多个 .o / .a 怎样拼成可执行 calc"
      data-testid="module-puzzle"
    >
      <SectionHeading
        eyebrow="02 · Module puzzle"
        title="一张拼接流程：多个 .o / .a 怎样变成可执行 calc"
        description="三栏分别是真实输入模块及其贡献给输出节的拼图片段、链接器据此完成的符号决议 / 同名节合并 / 重定位、最终 calc 的输出节。所有关系同时展开，不分步播放；每个源码 / 符号 / 字节的细节在 03 源码到 ELF中展开。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU ld {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42'} · calc{' '}
            {puzzle.summary.artifactSize} B
          </span>
        }
      />

      <div
        className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,0.78fr)_minmax(0,1.18fr)]"
        data-testid="module-puzzle-flow"
      >
        <div
          className="min-w-0 rounded-xl border border-line/70 bg-ink/35 p-3"
          data-testid="puzzle-modules"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              输入 · 真实 .o / .a
            </p>
            <span className="font-mono text-[9.5px] text-muted">ET_REL</span>
          </div>
          <div className="mt-2 grid gap-2">
            {puzzle.directModules.map((module) => (
              <InputModuleCard key={module.id} module={module} />
            ))}
            <div
              className="rounded-xl border border-rodata/35 bg-rodata/5 p-2.5"
              data-testid="puzzle-module-libcalc-a"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-rodata">
                  <Archive className="h-3 w-3" aria-hidden="true" />
                  libcalc.a
                </p>
                <span className="rounded border border-rodata/40 bg-rodata/10 px-1.5 py-0.5 font-mono text-[8.5px] text-rodata">
                  归档 · 抽取 mul.o · 跳过 log.o
                </span>
              </div>
              <div className="mt-2 grid gap-2">
                {puzzle.archive.members.map((member) => (
                  <InputModuleCard key={member.id} module={member} />
                ))}
              </div>
            </div>
          </div>
        </div>

        <div
          className="min-w-0 rounded-xl border border-line/70 bg-ink/35 p-3"
          data-testid="puzzle-process"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              链接器 ld · 处理
            </p>
            <span className="font-mono text-[9.5px] text-muted">同一张图</span>
          </div>
          <div className="mt-2 space-y-2">
            <ProcessRow label="符号决议 · 每个名字的唯一提供者" testId="puzzle-resolution">
              <div className="flex flex-wrap gap-1">
                {puzzle.resolution.map((entry) => (
                  <span
                    key={entry.symbol}
                    className="rounded-md border border-code/30 bg-code/5 px-1.5 py-0.5 font-mono text-[9.5px] text-paper/85"
                  >
                    {entry.symbol} <span className="text-muted">← {entry.provider}</span>
                  </span>
                ))}
              </div>
            </ProcessRow>

            <ProcessRow label="合并同名输入节 · 地址与大小" testId="puzzle-merge">
              <div className="space-y-1.5">
                {(['code', 'rodata', 'data', 'bss'] as PuzzleTone[]).map((tone) =>
                  mergedSummary(
                    tone,
                    tone === 'code'
                      ? '.text'
                      : tone === 'rodata'
                        ? '.rodata'
                        : tone === 'data'
                          ? '.data'
                          : '.bss',
                  ),
                )}
              </div>
            </ProcessRow>

            <ProcessRow label="应用重定位 · 占位字节回填" testId="puzzle-relocations">
              <p className="font-mono text-[10px] leading-5 text-muted">
                <span className="text-paper/85">{puzzle.summary.patchCount}</span> 条可写重定位；
                真实字节 <span className="text-rodata">{puzzle.summary.realVerified}</span> /{' '}
                {puzzle.summary.totalChecks} 一致；教学布局{' '}
                <span className="text-code">{puzzle.summary.teachingMatches}</span> /{' '}
                {puzzle.summary.totalChecks} 一致。
              </p>
              <p className="mt-1 font-mono text-[9.5px] leading-5 text-muted">
                call main → {puzzle.summary.startMainHex ?? '—'} · calc_accumulator →{' '}
                {puzzle.summary.accumulatorRealHex ?? '—'}
              </p>
            </ProcessRow>
          </div>
        </div>

        <div
          className="min-w-0 rounded-xl border border-line/70 bg-ink/35 p-3"
          data-testid="puzzle-output"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              <ShieldCheck className="h-3 w-3 text-rodata" aria-hidden="true" />
              输出 · 拼好的节
            </p>
            <span className="font-mono text-[9.5px] text-muted">
              calc · {puzzle.summary.isEtExec ? 'ET_EXEC' : '—'} · {puzzle.summary.loadCount} 个
              PT_LOAD
            </span>
          </div>
          <OutputSections puzzle={puzzle} />
          <div
            className="mt-2 rounded-lg border border-dyn/35 bg-dyn/5 px-2.5 py-2 font-mono text-[9.5px] leading-4 text-paper/85"
            data-testid="puzzle-output-final"
          >
            <p>
              calc {puzzle.summary.artifactSize} B · e_entry{' '}
              {formatPuzzleAddr(puzzle.summary.entry)}（{puzzle.summary.entrySymbol}）·{' '}
              {puzzle.summary.programHeaderCount} 程序头 · 退出码 {puzzle.summary.exitCode ?? '—'}
            </p>
            <p className="mt-0.5 text-muted">
              符号决议 + 同名节合并 + 重定位写入全部完成后，得到可执行 ELF calc。
            </p>
          </div>
        </div>
      </div>

      <div
        className="mt-3 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted"
        data-testid="module-puzzle-note"
      >
        <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-rodata">
          <Layers className="h-3 w-3" aria-hidden="true" />
          从整体到细节：
        </span>{' '}
        这张图只说明多个模块如何合成输出节；下一节{' '}
        <span className="font-mono text-paper/85">03 · Source to ELF</span>{' '}
        会把每个源码项对应的输入对象、归档成员、输出符号、节头 / 程序头与重定位字节逐项展开；后面的{' '}
        <span className="font-mono text-paper/85">04–06</span>{' '}
        实验区可自由切换强弱符号、布局与补丁。
      </div>
    </section>
  );
}
