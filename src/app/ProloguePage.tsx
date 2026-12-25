import { Link } from 'react-router-dom';
import clsx from 'clsx';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Compass,
  Database,
  Eye,
  Route,
} from 'lucide-react';
import { ChapterHeader } from './ChapterHeader';
import { chapters, isChapterReady, milestoneLabels } from './chapters';
import { chapterIcons } from './chapterIcons';
import { useVisitedChapters } from './progress';
import { RealBadge } from '../components/Feedback';
import { isElfArtifact, type SamplesManifest } from '../data/samples';
import { useSamplesManifest } from '../data/useElf';

const JOURNEY_STAGES = [
  {
    id: 'source',
    step: '01',
    title: 'C 源码',
    sub: 'hello.c',
    detail: '一行 puts("hello, elf") 和一个返回值。',
    chapter: '03',
    link: '/ch/03',
    tone: 'text-code',
    border: 'border-code/30',
    ready: true,
  },
  {
    id: 'compile',
    step: '02',
    title: '预处理 · 编译 · 汇编',
    sub: '.i → .s → .o',
    detail: '宏消失、字符串进 .rodata、call 留下重定位占位。',
    chapter: '03',
    link: '/ch/03',
    tone: 'text-code',
    border: 'border-code/30',
    ready: true,
  },
  {
    id: 'object',
    step: '03',
    title: '可重定位目标文件',
    sub: 'hello.o · ET_REL',
    detail: '有节、符号表与 .rela.*，但还没有程序头与最终地址。',
    chapter: '02',
    link: '/ch/02?artifact=hello%2Fhello.o',
    tone: 'text-rodata',
    border: 'border-rodata/35',
    ready: true,
  },
  {
    id: 'layout',
    step: '04',
    title: '链接脚本决定布局',
    sub: 'SECTIONS / MEMORY / PHDRS',
    detail: '输出节放在哪个虚拟地址？VMA 与 LMA 为什么分开？',
    chapter: '05',
    link: '/ch/05',
    tone: 'text-data',
    border: 'border-data/30',
    ready: true,
  },
  {
    id: 'elf',
    step: '05',
    title: 'ELF 成品',
    sub: 'hello_pie · ET_DYN',
    detail: '64 字节 ELF 头 + 节 + 段 + 动态表，一个文件多种读法。',
    chapter: '01',
    link: '/ch/01?artifact=hello%2Fhello_pie',
    tone: 'text-code',
    border: 'border-code/45',
    ready: true,
  },
  {
    id: 'load',
    step: '06',
    title: '装载：从文件到进程',
    sub: 'execve → mmap',
    detail: '内核按 PT_LOAD 建立映射、设权限，跳到 e_entry。',
    chapter: '06',
    link: '/ch/06',
    tone: 'text-data',
    border: 'border-data/30',
    ready: true,
  },
  {
    id: 'dynamic',
    step: '07',
    title: '动态链接',
    sub: 'PT_DYNAMIC → ld.so',
    detail: 'SONAME / NEEDED 决定加载谁，PLT/GOT 接力找符号。',
    chapter: '07',
    link: '/ch/07',
    tone: 'text-dyn',
    border: 'border-dyn/30',
    ready: true,
  },
  {
    id: 'runtime',
    step: '08',
    title: '运行时与退出',
    sub: '_start → main → exit',
    detail: 'init_array、TLS、atexit 与 fini_array 接力。',
    chapter: '08',
    link: '/ch/08',
    tone: 'text-bss',
    border: 'border-bss/30',
    ready: true,
  },
  {
    id: 'security',
    step: '09',
    title: '安全、调试与 ELF 家族',
    sub: '加固证据链 · strip · 家族图鉴',
    detail: '从字段、字节与符号读出加固；让调试信息外置，保留 .dynsym。',
    chapter: '09',
    link: '/ch/09',
    tone: 'text-data',
    border: 'border-data/30',
    ready: true,
  },
  {
    id: 'capstone',
    step: '10',
    title: '综合实验室',
    sub: 'Hello 的一生 · 自由探索 · 挑战',
    detail: '把九章串成 15 站总时间线；上传本地 ELF 用视角透镜自由探索，再用 13+2 道挑战检验。',
    chapter: '10',
    link: '/ch/10',
    tone: 'text-code',
    border: 'border-code/45',
    ready: true,
  },
] as const;

const LENS_ROWS = [
  {
    role: '文件 / 字节',
    tone: 'text-code',
    chip: 'border-code/35 bg-code/10 text-code',
    reads: 'e_ident、原始字节、节头表偏移',
    question: '这是什么文件？每个字段在哪几个字节里？',
    link: '/ch/01',
    linkLabel: '第 1 章 · 可交互',
    ready: true,
  },
  {
    role: '链接器',
    tone: 'text-rodata',
    chip: 'border-rodata/35 bg-rodata/10 text-rodata',
    reads: '节（section）、.symtab / .strtab、.rela.*、链接控制脚本',
    question: '多个 .o 与 .a 如何合并、决议符号、打重定位补丁？',
    link: '/ch/04',
    linkLabel: '第 2 章与第 3–5 章已可交互',
    ready: true,
  },
  {
    role: '装载器 / 内核',
    tone: 'text-data',
    chip: 'border-data/35 bg-data/10 text-data',
    reads: '程序头表：PT_LOAD、PT_INTERP、PT_DYNAMIC、PT_GNU_*',
    question: '哪些文件字节被映射到哪些虚拟地址？权限与 .bss 怎么定？',
    link: '/ch/02',
    linkLabel: '第 2 章（视角透镜）与第 6 章（内存剧场）已可交互',
    ready: true,
  },
  {
    role: '动态链接器 ld.so',
    tone: 'text-dyn',
    chip: 'border-dyn/35 bg-dyn/10 text-dyn',
    reads: 'PT_DYNAMIC / .dynamic、DT_NEEDED、DT_SONAME、版本表、.rela.plt',
    question: '运行时加载哪个 .so？符号由谁提供？lazy 与 NOW 差在哪？',
    link: '/ch/07',
    linkLabel: '第 7 章 · 可交互（PLT/GOT、SONAME 与版本）',
    ready: true,
  },
  {
    role: '运行时 / 调试 / 安全',
    tone: 'text-bss',
    chip: 'border-bss/35 bg-bss/10 text-bss',
    reads: 'TLS、栈、调试节、符号表、RELRO / NX / PIE 字段证据',
    question: 'main 前后发生什么？二进制有哪些加固？',
    link: '/ch/09',
    linkLabel: '第 8–9 章 · 可交互（运行时、TLS 与加固）',
    ready: true,
  },
] as const;

export function ProloguePage() {
  const visited = useVisitedChapters('00');
  const manifestState = useSamplesManifest();

  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="00"
        note="先拿一张地图：后面每一章都会回到同一份真实 ELF，只是换一个角色、换一张表来读它。"
      />

      <section className="panel relative mt-8 overflow-hidden p-5 sm:p-6" aria-labelledby="journey-title">
        <div className="grid-mask pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="eyebrow">One journey · ten stations</p>
            <h2 id="journey-title" className="mt-2 text-xl font-semibold text-paper">
              一行 C 代码的一生：从源码到退出
            </h2>
            <p className="mt-2 text-[13px] leading-6 text-muted">
              点击任意站点跳到对应章节。标着“现在可交互”的站点已接入真实产物（M0–M6：序章与第 1–10 章全部上线）；第 10 章综合实验室把这条线串成“Hello 的一生”总时间线，并提供本地 ELF 自由探索与挑战模式。
            </p>
          </div>
          <div className="min-w-[220px] rounded-xl border border-line/80 bg-ink/60 p-3.5">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-muted">
              <span>已探索章节</span>
              <span className="text-code">
                {visited.length} / {chapters.length}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-gradient-to-r from-code to-rodata transition-all"
                style={{ width: `${(visited.length / chapters.length) * 100}%` }}
              />
            </div>
            <p className="mt-2 text-[10.5px] leading-4 text-muted">
              进度保存在本机 <span className="font-mono">localStorage</span>，不会上传。
            </p>
          </div>
        </div>

        <ol className="relative mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {JOURNEY_STAGES.map((stage) => {
            const ready = 'ready' in stage && stage.ready;
            return (
              <li key={stage.id}>
                <Link
                  to={stage.link}
                  className={clsx(
                    'group flex h-full flex-col rounded-2xl border bg-ink/55 p-3.5 transition-all hover:-translate-y-0.5 hover:bg-surface-2/70',
                    stage.border,
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={clsx('font-mono text-[10px] font-semibold', stage.tone)}>
                      {stage.step}
                    </span>
                    {ready ? (
                      <span className="rounded-full border border-rodata/35 bg-rodata/10 px-2 py-0.5 font-mono text-[9px] text-rodata">
                        现在可交互
                      </span>
                    ) : (
                      <span className="rounded-full border border-line bg-surface/60 px-2 py-0.5 font-mono text-[9px] text-muted">
                        CH {stage.chapter} · 规划中
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2.5 text-[14px] font-semibold leading-snug text-paper group-hover:text-code">
                    {stage.title}
                  </h3>
                  <p className={clsx('mt-1 font-mono text-[10.5px]', stage.tone)}>{stage.sub}</p>
                  <p className="mt-2 text-[12px] leading-5 text-muted">{stage.detail}</p>
                  <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[11px] font-medium text-muted group-hover:text-code">
                    去第 {stage.chapter} 章
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="panel mt-5 p-5 sm:p-6" aria-labelledby="lens-matrix-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Lens matrix · who reads what</p>
            <h2 id="lens-matrix-title" className="mt-1.5 text-lg font-semibold text-paper">
              同一个 ELF，五种读者各看哪张表？
            </h2>
            <p className="mt-1.5 max-w-3xl text-[13px] leading-6 text-muted">
              文件没有“唯一正确的结构图”。换一个读者，就换一套坐标：文件偏移、section、segment、dynamic，还是运行中的内存与寄存器。
            </p>
          </div>
          <span className="mono-chip">
            <Eye className="h-3 w-3" aria-hidden="true" />
            视角矩阵
          </span>
        </div>
        <div className="mt-4 overflow-x-auto rounded-xl border border-line/70">
          <table className="w-full min-w-[760px] border-collapse text-left text-[12.5px]">
            <thead className="bg-surface-2/70 font-mono text-[10px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">读者</th>
                <th className="px-3.5 py-2.5 font-medium">主要读哪些表 / 字段</th>
                <th className="px-3.5 py-2.5 font-medium">想回答的问题</th>
                <th className="px-3.5 py-2.5 font-medium">入口</th>
              </tr>
            </thead>
            <tbody>
              {LENS_ROWS.map((row) => (
                <tr key={row.role} className="border-t border-line/50 align-top">
                  <td className="px-3.5 py-3">
                    <span className={clsx('inline-flex rounded-md border px-2 py-1 font-mono text-[11px]', row.chip)}>
                      {row.role}
                    </span>
                  </td>
                  <td className="px-3.5 py-3 font-mono text-[11px] leading-5 text-paper/90">{row.reads}</td>
                  <td className="px-3.5 py-3 leading-6 text-muted">{row.question}</td>
                  <td className="px-3.5 py-3">
                    <Link
                      to={row.link}
                      className={clsx(
                        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors',
                        row.ready
                          ? 'border-code/35 bg-code/10 text-code hover:bg-code/15'
                          : 'border-line bg-ink/50 text-muted hover:border-line-strong hover:text-paper',
                      )}
                    >
                      {row.linkLabel}
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel mt-5 p-5 sm:p-6" aria-labelledby="samples-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Real artifacts · sample families</p>
            <h2 id="samples-title" className="mt-1.5 text-lg font-semibold text-paper">
              六组真实示例：每一章都从真实字节出发
            </h2>
            <p className="mt-1.5 max-w-3xl text-[13px] leading-6 text-muted">
              所有样本都由固定 Ubuntu 24.04 容器中的真实 GCC / GNU ld / glibc 编译运行，并写入{' '}
              <span className="font-mono text-paper/80">public/samples/manifest.json</span>。点击任意 ELF 产物可直接在第 2 章文件地图里打开它。
            </p>
          </div>
          {manifestState.status === 'ready' && (
            <RealBadge>
              {manifestState.manifest.samples.length} 家族 ·{' '}
              {manifestState.manifest.samples.reduce(
                (sum, sample) => sum + sample.artifacts.filter(isElfArtifact).length,
                0,
              )}{' '}
              个 ELF
            </RealBadge>
          )}
        </div>

        {manifestState.status === 'loading' && (
          <p className="mt-4 rounded-xl border border-line/70 bg-ink/45 p-4 text-[12px] text-muted">
            正在读取 manifest.json…
          </p>
        )}
        {manifestState.status === 'error' && (
          <p className="mt-4 rounded-xl border border-danger/30 bg-danger/5 p-4 text-[12px] text-danger">
            无法加载样本清单：{manifestState.message}
          </p>
        )}
        {manifestState.status === 'ready' && <SampleFamilies manifest={manifestState.manifest} />}
      </section>

      <section className="panel mt-5 p-5 sm:p-6" aria-labelledby="progress-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Your route</p>
            <h2 id="progress-title" className="mt-1.5 text-lg font-semibold text-paper">
              课程地图与本地进度
            </h2>
            <p className="mt-1.5 text-[13px] leading-6 text-muted">
              打开任意章节就会记录一次探索；可以从下面直接进入 M0–M6 已全部可交互的序章与第 1–10 章。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/ch/01"
              className="inline-flex items-center gap-2 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
            >
              从第 1 章开始
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/02"
              className="inline-flex items-center gap-2 rounded-xl border border-line-strong bg-surface/80 px-3.5 py-2 text-[12.5px] font-medium text-paper transition-colors hover:border-code/40"
            >
              直接看第 2 章
              <Route className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/05"
              className="inline-flex items-center gap-2 rounded-xl border border-line-strong bg-surface/80 px-3.5 py-2 text-[12.5px] font-medium text-paper transition-colors hover:border-code/40"
            >
              第 5 章布局沙盘
              <Route className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/06"
              className="inline-flex items-center gap-2 rounded-xl border border-line-strong bg-surface/80 px-3.5 py-2 text-[12.5px] font-medium text-paper transition-colors hover:border-code/40"
            >
              第 6 章内存剧场
              <Route className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/07"
              className="inline-flex items-center gap-2 rounded-xl border border-dyn/40 bg-dyn/10 px-3.5 py-2 text-[12.5px] font-medium text-dyn transition-colors hover:bg-dyn/15"
            >
              第 7 章动态链接
              <Route className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/08"
              className="inline-flex items-center gap-2 rounded-xl border border-bss/40 bg-bss/10 px-3.5 py-2 text-[12.5px] font-medium text-bss transition-colors hover:bg-bss/15"
            >
              第 8 章运行时接力
              <Route className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/09"
              className="inline-flex items-center gap-2 rounded-xl border border-data/40 bg-data/10 px-3.5 py-2 text-[12.5px] font-medium text-data transition-colors hover:bg-data/15"
            >
              第 9 章安全与调试
              <Route className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/ch/10"
              className="inline-flex items-center gap-2 rounded-xl border border-code/40 bg-code/10 px-3.5 py-2 text-[12.5px] font-medium text-code transition-colors hover:bg-code/15"
            >
              第 10 章综合实验室
              <Route className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {chapters.map((chapter) => {
            const Icon = chapterIcons[chapter.id] ?? Compass;
            const isVisited = visited.includes(chapter.id);
            const ready = isChapterReady(chapter.id);
            return (
              <Link
                key={chapter.id}
                to={`/ch/${chapter.id}`}
                className={clsx(
                  'group flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors',
                  isVisited
                    ? 'border-rodata/25 bg-rodata/5 hover:border-rodata/45'
                    : 'border-line/80 bg-ink/45 hover:border-code/35 hover:bg-surface-2/60',
                )}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-ink/60 text-code">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-muted">{chapter.id}</span>
                    <span className="truncate text-[12.5px] font-medium text-paper group-hover:text-code">
                      {chapter.shortTitle}
                    </span>
                    {ready && (
                      <span className="rounded border border-rodata/30 bg-rodata/10 px-1 py-0.5 font-mono text-[8.5px] text-rodata">
                        可交互
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[9.5px] text-muted">
                    {milestoneLabels[chapter.milestone]}
                  </span>
                </span>
                {isVisited ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-rodata" aria-label="已探索" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-line-strong" aria-label="未探索" />
                )}
              </Link>
            );
          })}
        </div>
      </section>
    </article>
  );
}

function SampleFamilies({ manifest }: { manifest: SamplesManifest }) {
  return (
    <div className="mt-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {manifest.samples.map((sample) => {
          const elfArtifacts = sample.artifacts.filter(isElfArtifact);
          return (
            <div key={sample.id} className="flex h-full flex-col rounded-2xl border border-line/80 bg-ink/50 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-code">{sample.id}</p>
                  <h3 className="mt-1 text-[14px] font-semibold text-paper">{sample.title}</h3>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface/60 px-2 py-0.5 font-mono text-[9.5px] text-muted">
                  <Database className="h-3 w-3" aria-hidden="true" />
                  {elfArtifacts.length} ELF
                </span>
              </div>
              <p className="mt-2 text-[12px] leading-5 text-muted">{sample.summary}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {elfArtifacts.slice(0, 4).map((artifact) => (
                  <Link
                    key={artifact.path}
                    to={`/ch/02?artifact=${encodeURIComponent(artifact.path)}`}
                    className="rounded-md border border-line bg-surface/50 px-2 py-1 font-mono text-[9.5px] text-paper/85 transition-colors hover:border-code/40 hover:text-code"
                    title={`在第 2 章打开 ${artifact.path}`}
                  >
                    {artifact.id}
                  </Link>
                ))}
                {elfArtifacts.length > 4 && (
                  <span className="px-1 py-1 font-mono text-[9.5px] text-muted">
                    +{elfArtifacts.length - 4}
                  </span>
                )}
              </div>
              {sample.id === 'hello' && (
                <div className="mt-3 flex items-center gap-3 border-t border-line/50 pt-3">
                  <Link
                    to="/ch/01?artifact=hello%2Fhello_pie"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-code hover:underline"
                  >
                    用第 1 章字节显微镜看 hello_pie
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted">
        <BookOpen className="h-3.5 w-3.5 text-data" aria-hidden="true" />
        <span>构建基线：{manifest.baseline.distro}</span>
        <span>· {manifest.baseline.tools.gcc?.split(' ').slice(0, 3).join(' ')}</span>
        <span>· {manifest.baseline.tools.ld?.split(' ').slice(0, 3).join(' ')}</span>
        <span>· 全部产物可复现、可校验</span>
      </p>
    </div>
  );
}
