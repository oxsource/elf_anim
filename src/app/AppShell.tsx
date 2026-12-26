import { FocusEvent, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { BookOpen, GitBranch, PanelLeftClose, PanelLeftOpen, TerminalSquare } from 'lucide-react';
import clsx from 'clsx';
import { SPEC_DOWNLOADS, formatDownloadSize } from '../data/downloads';
import { chapters } from './chapters';

function skipToMain() {
  const main = document.getElementById('main');
  if (main) {
    main.focus();
    main.scrollIntoView({ block: 'start' });
  }
}

export function AppShell() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const activeId = location.pathname.match(/\/ch\/(\d+)/)?.[1];
  const activeChapter = chapters.find((chapter) => chapter.id === activeId);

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
        <aside
          className={clsx(
            'sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 flex-col border-r border-line/70 transition-[width] duration-200 lg:flex',
            sidebarCollapsed ? 'w-[72px]' : 'w-[276px]',
          )}
          aria-label="课程侧栏"
        >
          {sidebarCollapsed ? (
            <div className="flex justify-center px-2 pb-3 pt-6">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="展开侧栏"
                aria-expanded={false}
                aria-controls="course-sidebar-nav"
                title="展开侧栏"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/80 bg-ink/60 text-muted transition-colors hover:border-code/40 hover:text-code"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 px-5 pb-3 pt-6">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-code" aria-hidden="true" />
                <span className="eyebrow">Course map</span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="折叠侧栏"
                aria-expanded={true}
                aria-controls="course-sidebar-nav"
                title="折叠侧栏"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/80 bg-ink/60 text-muted transition-colors hover:border-code/40 hover:text-code"
              >
                <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          <nav
            id="course-sidebar-nav"
            ref={navRef}
            aria-label="章节目录"
            className={clsx('flex-1 overflow-y-auto pb-5', sidebarCollapsed ? 'px-2' : 'px-3')}
          >
            <ol className="space-y-1">
              {chapters.map((chapter) => (
                <li key={chapter.id}>
                  <NavLink
                    to={`/ch/${chapter.id}`}
                    data-chapter-chip
                    aria-label={sidebarCollapsed ? `第 ${chapter.id} 章 ${chapter.title}` : undefined}
                    title={
                      sidebarCollapsed
                        ? [chapter.id, chapter.shortTitle, chapter.topic?.trim()]
                            .filter(Boolean)
                            .join(' · ')
                        : undefined
                    }
                    className={({ isActive }) =>
                      clsx(
                        sidebarCollapsed
                          ? 'group flex items-center justify-center rounded-xl border px-2 py-2 transition-colors'
                          : 'group flex items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors',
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
                            'rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold',
                            !sidebarCollapsed && 'mt-0.5',
                            isActive
                              ? 'bg-code text-ink'
                              : 'bg-surface-2 text-muted group-hover:text-code',
                          )}
                        >
                          {chapter.id}
                        </span>
                        {!sidebarCollapsed && (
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
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ol>
          </nav>
          {sidebarCollapsed ? (
            <div
              className="flex justify-center border-t border-line/70 px-2 py-4"
              title="真实 Linux ELF 产物驱动 · 教学模拟部分会明确标注"
            >
              <TerminalSquare className="h-3.5 w-3.5 text-data" aria-hidden="true" />
              <span className="sr-only">真实 Linux ELF 产物驱动；教学模拟部分会明确标注</span>
            </div>
          ) : (
            <div className="space-y-3 border-t border-line/70 px-5 py-4">
              <p className="flex items-start gap-2 text-[11px] leading-5 text-muted">
                <TerminalSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-data" aria-hidden="true" />
                <span>
                  真实 Linux ELF 产物驱动
                  <br />
                  教学模拟部分会明确标注
                </span>
              </p>
            </div>
          )}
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
            <div
              className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line/50 pt-3"
              data-testid="footer-spec-downloads"
            >
              <span className="text-muted">
                教程用于帮助理解入门；完整字段与规则以标准规范为准：
              </span>
              {SPEC_DOWNLOADS.map((spec) => (
                <a
                  key={spec.id}
                  href={spec.href}
                  download={spec.fileName}
                  data-testid={`footer-spec-${spec.id}`}
                  className="inline-flex items-center gap-1 rounded-md border border-line/80 bg-ink/60 px-2 py-0.5 font-mono text-[10px] text-paper/85 transition-colors hover:border-code/40 hover:text-code"
                >
                  {spec.title}
                  <span className="text-muted">· PDF {formatDownloadSize(spec.size)}</span>
                </a>
              ))}
              <a
                href="https://refspecs.linuxfoundation.org/elf/gabi41.pdf"
                target="_blank"
                rel="noreferrer"
                className="text-[10.5px] text-muted underline-offset-2 hover:text-paper hover:underline"
              >
                官方规范链接 ↗
              </a>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
