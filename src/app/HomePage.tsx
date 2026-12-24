import { Link } from 'react-router-dom';
import { ArrowRight, Compass, ScanLine } from 'lucide-react';
import { chapterIcons } from './chapterIcons';
import { chapters, milestoneLabels, pipelineStages, type ChapterDefinition } from './chapters';

const lenses = [
  {
    name: '文件 / 字节',
    detail: 'ELF 头、偏移、原始字节',
    tone: 'text-code',
    border: 'border-code/25',
    bg: 'bg-code/10',
  },
  {
    name: '链接器',
    detail: 'section、符号、重定位、链接脚本',
    tone: 'text-rodata',
    border: 'border-rodata/25',
    bg: 'bg-rodata/10',
  },
  {
    name: '装载器',
    detail: 'program header、PT_LOAD、权限与入口',
    tone: 'text-data',
    border: 'border-data/25',
    bg: 'bg-data/10',
  },
  {
    name: '动态链接器',
    detail: 'SONAME、NEEDED、GOT / PLT、版本表',
    tone: 'text-dyn',
    border: 'border-dyn/25',
    bg: 'bg-dyn/10',
  },
  {
    name: '运行时 / 调试',
    detail: '页表、栈、TLS、调用栈、调试信息',
    tone: 'text-bss',
    border: 'border-bss/25',
    bg: 'bg-bss/10',
  },
];

function scrollToChapters() {
  document.getElementById('chapters')?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  });
}

function ChapterCard({ chapter }: { chapter: ChapterDefinition }) {
  const Icon = chapterIcons[chapter.id] ?? Compass;
  return (
    <Link
      to={`/ch/${chapter.id}`}
      className="group panel flex h-full flex-col p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-code/40 focus-visible:-translate-y-0.5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-ink/70 text-code transition-colors group-hover:border-code/40 group-hover:bg-code/10">
            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted">CH {chapter.id}</p>
            <p className="mt-0.5 text-[11px] font-medium text-data">
              {milestoneLabels[chapter.milestone]}
            </p>
          </div>
        </div>
        <span className="mono-chip hidden sm:inline-flex">{chapter.lens ?? '视角'}</span>
      </div>

      <h3 className="mt-4 text-[17px] font-semibold leading-snug text-paper transition-colors group-hover:text-code">
        {chapter.title}
      </h3>
      <p className="mt-2 text-[13px] leading-6 text-muted">{chapter.question}</p>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {chapter.highlights.slice(0, 3).map((highlight) => (
          <span
            key={highlight}
            className="rounded-md border border-line/80 bg-ink/50 px-2 py-0.5 text-[11px] text-muted"
          >
            {highlight}
          </span>
        ))}
      </div>

      <span className="mt-auto flex items-center gap-1.5 pt-5 text-[12px] font-medium text-code/90">
        查看章节
        <ArrowRight
          className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </span>
    </Link>
  );
}

function HeroPreview() {
  return (
    <div className="panel relative overflow-hidden p-4 sm:p-5">
      <div className="grid-mask pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
      <div className="relative">
        <div className="flex items-center justify-between gap-2">
          <span className="eyebrow">Lens preview</span>
          <span className="rounded-full border border-line bg-ink/70 px-2 py-0.5 font-mono text-[10px] text-muted">
            教学示意 · M1 接入真实 ELF
          </span>
        </div>

        <div className="mt-4 grid gap-3">
          <div className="rounded-xl border border-code/25 bg-ink/70 p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold text-code">文件视角</span>
              <span className="font-mono text-[10px] text-muted">offset · byte</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-[11px]">
              {['7f', '45', '4c', '46', '02', '01', '01', '00'].map((byte, index) => (
                <span
                  key={`${byte}-${index}`}
                  className="rounded border border-code/20 bg-code/10 px-1.5 py-1 text-code"
                >
                  {byte}
                </span>
              ))}
              <span className="px-1 py-1 text-muted">…</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="rounded-md border border-code/25 bg-code/10 px-2 py-1 font-mono text-[10px] text-code">
                .text
              </span>
              <span className="rounded-md border border-rodata/25 bg-rodata/10 px-2 py-1 font-mono text-[10px] text-rodata">
                .rodata
              </span>
              <span className="rounded-md border border-data/25 bg-data/10 px-2 py-1 font-mono text-[10px] text-data">
                .data
              </span>
              <span className="rounded-md border border-dashed border-bss/40 bg-bss/10 px-2 py-1 font-mono text-[10px] text-bss">
                .bss
              </span>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 py-0.5" aria-hidden="true">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent via-line-strong to-transparent" />
            <span className="rounded-full border border-line bg-surface-2 px-2.5 py-1 font-mono text-[10px] text-muted">
              视角透镜：section ↔ segment ↔ runtime
            </span>
            <span className="h-px flex-1 bg-gradient-to-r from-transparent via-line-strong to-transparent" />
          </div>

          <div className="rounded-xl border border-data/25 bg-ink/70 p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold text-data">运行时视角</span>
              <span className="font-mono text-[10px] text-muted">vaddr · perms</span>
            </div>
            <div className="mt-2.5 space-y-1.5 font-mono text-[11px]">
              {[
                { label: 'PT_LOAD[0]', perms: 'r-xp', detail: '代码与 PLT', tone: 'text-code' },
                { label: 'PT_LOAD[1]', perms: 'r--p', detail: '只读数据与动态表', tone: 'text-rodata' },
                { label: 'PT_LOAD[2]', perms: 'rw-p', detail: '数据、GOT、.bss', tone: 'text-data' },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center gap-2 rounded-lg border border-line/70 bg-surface/70 px-2.5 py-1.5"
                >
                  <span className={`w-[86px] shrink-0 ${row.tone}`}>{row.label}</span>
                  <span className="w-[42px] shrink-0 text-paper">{row.perms}</span>
                  <span className="truncate text-[10px] text-muted">{row.detail}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HomePage() {
  return (
    <div className="mx-auto max-w-6xl">
      <section className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)] lg:gap-10">
        <div>
          <p className="eyebrow">Interactive ELF field guide · 0x7F &apos;E&apos; &apos;L&apos; &apos;F&apos;</p>
          <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.15] tracking-tight text-paper sm:text-5xl">
            从一个 ELF 文件，
            <br />
            走进一个 <span className="text-code">Linux 进程</span>
          </h1>
          <p className="mt-5 max-w-xl text-pretty text-[15px] leading-7 text-muted">
            沿着一行 C 代码的旅程，逐层拆开编译、静态链接、链接控制脚本、装载与动态链接。
            同一个 ELF，用链接器、内核与动态链接器的不同视角反复阅读。
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              to="/ch/01"
              className="inline-flex items-center gap-2 rounded-xl bg-code px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
            >
              从第 1 章开始
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={scrollToChapters}
              className="inline-flex items-center gap-2 rounded-xl border border-line-strong bg-surface/80 px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:border-code/40 hover:bg-surface-2"
            >
              浏览全部章节
              <ScanLine className="h-4 w-4 text-muted" aria-hidden="true" />
            </button>
          </div>

          <dl className="mt-8 grid max-w-xl grid-cols-3 gap-3">
            {[
              { value: '11', label: '章节单元' },
              { value: '6', label: '核心交互模式' },
              { value: '7', label: '读者视角' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-line/80 bg-surface/60 px-3 py-3">
                <dt className="text-[11px] text-muted">{item.label}</dt>
                <dd className="mt-1 font-mono text-xl font-semibold text-paper">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <HeroPreview />
      </section>

      <section aria-labelledby="pipeline-title" className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">One journey</p>
            <h2 id="pipeline-title" className="mt-2 text-xl font-semibold text-paper">
              一条主线：从源码到退出
            </h2>
          </div>
          <p className="max-w-md text-[12px] leading-5 text-muted">
            每章是这条线上的一个站点；顶部与章节内都可以随时切回“谁在看这份 ELF”。
          </p>
        </div>

        <div className="panel mt-5 overflow-x-auto p-4">
          <ol className="flex min-w-[900px] items-center gap-1.5">
            {pipelineStages.map((stage, index) => {
              const isKey = stage === 'ELF' || stage === '链接脚本布局';
              return (
                <li key={stage} className="flex flex-1 items-center gap-1.5">
                  <div
                    className={`flex min-w-0 flex-1 flex-col rounded-xl border px-2.5 py-2.5 ${
                      isKey
                        ? 'border-code/35 bg-code/10'
                        : 'border-line/80 bg-ink/45'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-muted">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`mt-1 whitespace-nowrap text-[12px] font-medium ${
                        isKey ? 'text-code' : 'text-paper'
                      }`}
                    >
                      {stage}
                    </span>
                  </div>
                  {index < pipelineStages.length - 1 && (
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-line-strong" aria-hidden="true" />
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <section aria-labelledby="lenses-title" className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Multiple lenses</p>
            <h2 id="lenses-title" className="mt-2 text-xl font-semibold text-paper">
              同一个 ELF，不同角色看到不同结构
            </h2>
          </div>
          <p className="max-w-md text-[12px] leading-5 text-muted">
            section 给链接器与调试器看，segment 给内核装载器看；动态链接器、运行时与安全分析又各有读法。
          </p>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {lenses.map((lens) => (
            <div key={lens.name} className={`rounded-2xl border ${lens.border} ${lens.bg} p-4`}>
              <p className={`font-mono text-[12px] font-semibold ${lens.tone}`}>{lens.name}</p>
              <p className="mt-2 text-[12px] leading-5 text-muted">{lens.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="chapters" aria-labelledby="chapters-title" className="mt-14 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Course map</p>
            <h2 id="chapters-title" className="mt-2 text-xl font-semibold text-paper">
              十一个单元，逐层拆开
            </h2>
          </div>
          <p className="max-w-md text-[12px] leading-5 text-muted">
            当前为 M0 工程底座；第 1–2 章及视角透镜将在 M1 接入真实 ELF 解析与交互。
          </p>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {chapters.map((chapter) => (
            <ChapterCard key={chapter.id} chapter={chapter} />
          ))}
        </div>
      </section>

      <section className="mt-12">
        <div className="panel flex flex-col gap-4 border-data/25 bg-gradient-to-br from-data/10 via-surface/90 to-surface/90 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <p className="eyebrow text-data">Build in the open</p>
            <h2 className="mt-2 text-lg font-semibold text-paper">
              真实产物保证“讲的是真的”，确定性快照保证“动画讲得准”
            </h2>
            <p className="mt-2 text-[13px] leading-6 text-muted">
              所有示例由 Linux / Ubuntu 24.04 工具链真实生成；内核与 glibc 内部流程、物理页帧等教学模拟会明确标注。
            </p>
          </div>
          <Link
            to="/ch/00"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-data/35 bg-data/10 px-4 py-2.5 text-sm font-medium text-data transition-colors hover:bg-data/15"
          >
            从序章看路线
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
