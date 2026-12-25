import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CircleDot, Clock3, Compass } from 'lucide-react';
import { chapterIcons } from './chapterIcons';
import { getAdjacentChapters, getChapter, milestoneLabels } from './chapters';

export function ChapterPage() {
  const { chapterId } = useParams();
  const chapter = getChapter(chapterId);

  if (!chapter) {
    return <Navigate to="/" replace />;
  }

  const { previous, next } = getAdjacentChapters(chapter.id);
  const Icon = chapterIcons[chapter.id] ?? Compass;

  return (
    <article className="mx-auto max-w-5xl">
      <nav aria-label="面包屑" className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted">
        <Link to="/" className="rounded px-1 py-0.5 transition-colors hover:text-code">
          首页
        </Link>
        <span aria-hidden="true">/</span>
        <span>CH {chapter.id}</span>
        <span aria-hidden="true">/</span>
        <span className="text-paper">{chapter.shortTitle}</span>
      </nav>

      <header className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-code/30 bg-code/10 px-3 py-1 font-mono text-[11px] text-code">
            CH {chapter.id}
          </span>
          <span className="rounded-full border border-data/30 bg-data/10 px-3 py-1 font-mono text-[11px] text-data">
            {milestoneLabels[chapter.milestone]}
          </span>
          <span className="mono-chip">
            <Compass className="h-3 w-3" aria-hidden="true" />
            {chapter.lens ?? '全视角'}
          </span>
          <span className="rounded-full border border-line bg-surface/70 px-3 py-1 font-mono text-[11px] text-muted">
            规划中 · 内容将在 {chapter.milestone} 接入（M0–M5 已上线序章与第 1–9 章）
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
            <p className="mt-3 text-pretty text-[15px] leading-7 text-muted">{chapter.question}</p>
          </div>
        </div>
      </header>

      <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.65fr)]">
        <section className="panel p-6" aria-labelledby="chapter-summary-title">
          <p className="eyebrow">What you will uncover</p>
          <h2 id="chapter-summary-title" className="mt-2 text-lg font-semibold text-paper">
            本章要解决的问题
          </h2>
          <p className="mt-3 text-[14px] leading-7 text-muted">{chapter.summary}</p>

          <h3 className="mt-6 text-[12px] font-semibold uppercase tracking-[0.16em] text-muted">
            计划中的交互与效果
          </h3>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {chapter.highlights.map((highlight) => (
              <li
                key={highlight}
                className="flex items-start gap-2.5 rounded-xl border border-line/80 bg-ink/45 px-3 py-2.5 text-[13px] text-paper"
              >
                <CircleDot className="mt-0.5 h-3.5 w-3.5 shrink-0 text-code" aria-hidden="true" />
                {highlight}
              </li>
            ))}
          </ul>
        </section>

        <aside className="panel flex flex-col p-6">
          <Clock3 className="h-5 w-5 text-data" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-paper">当前进度</h2>
          <p className="mt-2 text-[13px] leading-6 text-muted">
            M0–M5 已上线：序章、第 1 章（ELF 头字节显微镜）、第 2 章（节/段/符号/重定位与视角透镜）、第 3 章（编译流水线）、第 4 章（静态链接工作台）、第 5 章（链接脚本布局沙盘）、第 6 章（装载时间线、内存剧场与页表 TLB 实验室）、第 7 章（PLT/GOT 电话交换台、SONAME 档案链、搜索路径实验与符号版本）、第 8 章（运行时接力、TLS 实验室与 vDSO）与第 9 章（加固仪表盘、strip 实验室与 ELF 家族图鉴）现在都能用真实产物交互。本章的解析结果、动画与交互会在 {chapter.milestone} 接入。
          </p>

          <div className="mt-5 rounded-xl border border-line/80 bg-ink/50 p-3.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">交付状态</p>
            <p className="mt-1.5 text-[13px] font-medium text-paper">
              <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-data align-middle" aria-hidden="true" />
              {chapter.milestone} · 计划中
            </p>
          </div>

          <div className="mt-5 space-y-2">
            <Link
              to="/ch/01"
              className="flex items-center justify-between rounded-xl border border-code/30 bg-code/10 px-3.5 py-2.5 text-[13px] font-medium text-code transition-colors hover:bg-code/15"
            >
              去第 1 章：ELF 头字节显微镜
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/02"
              className="flex items-center justify-between rounded-xl border border-data/30 bg-data/10 px-3.5 py-2.5 text-[13px] font-medium text-data transition-colors hover:bg-data/15"
            >
              去第 2 章：文件地图与视角透镜
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/05"
              className="flex items-center justify-between rounded-xl border border-rodata/30 bg-rodata/10 px-3.5 py-2.5 text-[13px] font-medium text-rodata transition-colors hover:bg-rodata/15"
            >
              去第 5 章：链接脚本布局沙盘
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/06"
              className="flex items-center justify-between rounded-xl border border-dyn/30 bg-dyn/10 px-3.5 py-2.5 text-[13px] font-medium text-dyn transition-colors hover:bg-dyn/15"
            >
              去第 6 章：装载与内存剧场
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/07"
              className="flex items-center justify-between rounded-xl border border-code/30 bg-code/10 px-3.5 py-2.5 text-[13px] font-medium text-code transition-colors hover:bg-code/15"
            >
              去第 7 章：动态链接与 SONAME 链
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/08"
              className="flex items-center justify-between rounded-xl border border-bss/30 bg-bss/10 px-3.5 py-2.5 text-[13px] font-medium text-bss transition-colors hover:bg-bss/15"
            >
              去第 8 章：运行时接力与 TLS
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/09"
              className="flex items-center justify-between rounded-xl border border-data/30 bg-data/10 px-3.5 py-2.5 text-[13px] font-medium text-data transition-colors hover:bg-data/15"
            >
              去第 9 章：安全、调试与 ELF 家族
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/"
              className="flex items-center justify-between rounded-xl border border-line px-3.5 py-2.5 text-[13px] text-muted transition-colors hover:border-line-strong hover:text-paper"
            >
              返回课程地图
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </aside>
      </div>

      <nav aria-label="相邻章节" className="mt-8 grid gap-3 sm:grid-cols-2">
        {previous ? (
          <Link
            to={`/ch/${previous.id}`}
            className="panel group flex items-center gap-3 p-4 transition-colors hover:border-code/35"
          >
            <ArrowLeft
              className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
            <span className="min-w-0">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-muted">
                上一章 · {previous.id}
              </span>
              <span className="mt-0.5 block truncate text-[13px] font-medium text-paper">
                {previous.shortTitle}
              </span>
            </span>
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}

        {next ? (
          <Link
            to={`/ch/${next.id}`}
            className="panel group flex items-center justify-end gap-3 p-4 text-right transition-colors hover:border-code/35"
          >
            <span className="min-w-0">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-muted">
                下一章 · {next.id}
              </span>
              <span className="mt-0.5 block truncate text-[13px] font-medium text-paper">
                {next.shortTitle}
              </span>
            </span>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
      </nav>
    </article>
  );
}
