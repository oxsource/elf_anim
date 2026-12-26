import { Link } from 'react-router-dom';
import { CheckCircle2, Compass } from 'lucide-react';
import { chapterIcons } from './chapterIcons';
import { getChapter } from './chapters';

type ChapterHeaderProps = {
  chapterId: string;
  note?: string;
  badgeLabel?: string;
};

export function ChapterHeader({ chapterId, note, badgeLabel = '真实 ELF 驱动' }: ChapterHeaderProps) {
  const chapter = getChapter(chapterId);
  if (!chapter) return null;
  const Icon = chapterIcons[chapter.id] ?? Compass;
  const topic = chapter.topic?.trim() ?? '';
  const lens = chapter.lens?.trim() || '全视角';

  return (
    <header>
      <nav
        aria-label="面包屑"
        className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted"
      >
        <Link to="/" className="rounded px-1 py-0.5 transition-colors hover:text-code">
          首页
        </Link>
        <span aria-hidden="true">/</span>
        <span>CH {chapter.id}</span>
        <span aria-hidden="true">/</span>
        <span className="text-paper">{chapter.shortTitle}</span>
      </nav>

      <div className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-code/30 bg-code/10 px-3 py-1 font-mono text-[11px] text-code">
            CH {chapter.id}
          </span>
          {topic && (
            <span className="rounded-full border border-data/30 bg-data/10 px-3 py-1 font-mono text-[11px] text-data">
              {topic}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rodata/35 bg-rodata/10 px-3 py-1 font-mono text-[11px] text-rodata">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {badgeLabel}
          </span>
          <span className="mono-chip">
            <Compass className="h-3 w-3" aria-hidden="true" />
            {lens}
          </span>
        </div>

        <div className="mt-6 flex items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-code/30 bg-code/10 text-code">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-balance text-3xl font-semibold leading-tight tracking-tight text-paper sm:text-4xl">
              {chapter.title}
            </h1>
            <p className="mt-3 max-w-3xl text-pretty text-[15px] leading-7 text-muted">
              {chapter.question}
            </p>
            {note && <p className="mt-2 text-[12px] leading-6 text-muted/90">{note}</p>}
          </div>
        </div>
      </div>
    </header>
  );
}
