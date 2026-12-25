import { FocusEvent, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { BookOpen, GitBranch, TerminalSquare } from 'lucide-react';
import clsx from 'clsx';
import { chapters } from './chapters';
import { useVisitedChapters } from './progress';

function skipToMain() {
  const main = document.getElementById('main');
  if (main) {
    main.focus();
    main.scrollIntoView({ block: 'start' });
  }
}

export function AppShell() {
  const location = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const activeId = location.pathname.match(/\/ch\/(\d+)/)?.[1];
  const activeChapter = chapters.find((chapter) => chapter.id === activeId);
  const visited = useVisitedChapters(activeId);

  // When the active chapter changes (including via Home links), keep its mobile chip visible.
  const scrollActiveChipIntoView = (event: FocusEvent<HTMLElement>) => {
    if (event.target instanceof HTMLElement && event.target.dataset.chapterChip) {
      event.target.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <button
        type="button"
        onClick={skipToMain}
        className="sr-only z-50 rounded-md bg-code px-4 py-2 font-medium text-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        跳到主要内容
      </button>

      <header className="sticky top-0 z-40 border-b border-line/80 bg-ink/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
          <NavLink to="/" className="group flex min-w-0 items-center gap-3 rounded-lg">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-code/35 bg-code/10 font-mono text-[11px] font-bold tracking-tight text-code transition-colors group-hover:border-code/60"
            >
              7F
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold tracking-wide text-paper">
                ELF 漫游指南
              </span>
              <span className="hidden font-mono text-[10px] uppercase tracking-[0.2em] text-muted sm:block">
                elf_anim · interactive field guide
              </span>
            </span>
          </NavLink>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-line bg-surface/70 px-3 py-1 font-mono text-[11px] text-muted md:inline-flex">
              <GitBranch className="h-3.5 w-3.5 text-code" aria-hidden="true" />
              Linux x86-64 · ELF64
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rodata/35 bg-rodata/10 px-3 py-1 font-mono text-[11px] text-rodata">
              <span className="h-1.5 w-1.5 rounded-full bg-rodata" aria-hidden="true" />
              v1.0
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1440px]">
        <aside className="sticky top-16 hidden h-[calc(100vh-4rem)] w-[276px] shrink-0 flex-col border-r border-line/70 lg:flex">
          <div className="flex items-center gap-2 px-5 pb-3 pt-6">
            <BookOpen className="h-4 w-4 text-code" aria-hidden="true" />
            <span className="eyebrow">Course map</span>
          </div>
          <nav ref={navRef} aria-label="章节目录" className="flex-1 overflow-y-auto px-3 pb-5">
            <ol className="space-y-1">
              {chapters.map((chapter) => (
                <li key={chapter.id}>
                  <NavLink
                    to={`/ch/${chapter.id}`}
                    data-chapter-chip
                    className={({ isActive }) =>
                      clsx(
                        'group flex items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors',
                        isActive
                          ? 'border-code/35 bg-code/10 text-paper'
                          : 'border-transparent text-muted hover:border-line hover:bg-surface/70 hover:text-paper',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={clsx(
                            'mt-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold',
                            isActive
                              ? 'bg-code text-ink'
                              : 'bg-surface-2 text-muted group-hover:text-code',
                          )}
                        >
                          {chapter.id}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium leading-5">
                            {chapter.shortTitle}
                          </span>
                          {chapter.topic?.trim() && (
                            <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-wider text-muted/75">
                              {chapter.topic.trim()}
                            </span>
                          )}
                        </span>
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ol>
          </nav>
          <div className="space-y-3 border-t border-line/70 px-5 py-4">
            <div>
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted">
                <span>探索进度</span>
                <span className="text-code">
                  {visited.length} / {chapters.length}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-code to-rodata transition-all"
                  style={{ width: `${(visited.length / chapters.length) * 100}%` }}
                />
              </div>
            </div>
            <p className="flex items-start gap-2 text-[11px] leading-5 text-muted">
              <TerminalSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-data" aria-hidden="true" />
              <span>
                真实 Linux ELF 产物驱动
                <br />
                教学模拟部分会明确标注
              </span>
            </p>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <nav
            aria-label="章节快捷导航"
            className="flex gap-1.5 overflow-x-auto border-b border-line/60 px-4 py-3 lg:hidden"
            onFocus={scrollActiveChipIntoView}
          >
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                clsx(
                  'shrink-0 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-colors',
                  isActive
                    ? 'border-code/40 bg-code/10 text-code'
                    : 'border-line text-muted hover:text-paper',
                )
              }
            >
              首页
            </NavLink>
            {chapters.map((chapter) => (
              <NavLink
                key={chapter.id}
                to={`/ch/${chapter.id}`}
                data-chapter-chip
                aria-label={`第 ${chapter.id} 章 ${chapter.title}`}
                className={({ isActive }) =>
                  clsx(
                    'shrink-0 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-colors',
                    isActive
                      ? 'border-code/40 bg-code/10 text-code'
                      : 'border-line text-muted hover:text-paper',
                  )
                }
              >
                {chapter.id}
              </NavLink>
            ))}
          </nav>

          <main id="main" tabIndex={-1} className="px-4 pb-20 pt-8 outline-none sm:px-6 lg:px-10">
            {activeChapter && (
              <p className="mb-4 font-mono text-[11px] text-muted lg:hidden" aria-live="polite">
                当前：{activeChapter.id} · {activeChapter.shortTitle}
              </p>
            )}
            <Outlet />
          </main>

          <footer className="border-t border-line/60 px-4 py-6 text-[11px] leading-5 text-muted sm:px-6 lg:px-10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>ELF 漫游指南 · v1.0</span>
              <span className="font-mono">System V ELF gABI 4.1 · x86-64 psABI · Linux / glibc</span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
