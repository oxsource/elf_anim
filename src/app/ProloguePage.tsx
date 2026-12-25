import { Link } from 'react-router-dom';
import clsx from 'clsx';
import {
  ArrowRight,
  BookOpen,
  CircleDot,
  Database,
  Download,
  Eye,
  FileText,
  Flag,
  FolderTree,
} from 'lucide-react';
import { ChapterHeader } from './ChapterHeader';
import { chapters } from './chapters';
import { RealBadge } from '../components/Feedback';
import {
  SAMPLE_PACKAGE,
  SPEC_DOWNLOADS,
  formatDownloadSize,
} from '../data/downloads';
import { isElfArtifact, type SamplesManifest } from '../data/samples';
import { useSamplesManifest } from '../data/useElf';

const JOURNEY_STAGES = [
  {
    id: 'source',
    phase: 'generate',
    step: '01',
    title: 'C 源码',
    sub: 'src/pipeline/pipeline.c',
    detail: '第 3 章流水线样本：宏、静态 banner 与 compute() 调用；src/hello/hello.c 的完整一生见第 10 章。',
    chapter: '03',
    link: '/ch/03',
    tone: 'text-code',
    border: 'border-code/30',
  },
  {
    id: 'compile',
    phase: 'generate',
    step: '02',
    title: '预处理 · 编译 · 汇编',
    sub: 'pipeline.i → .s → .o',
    detail: '同一份 src/pipeline/ 样本：宏展开、banner 进入 .rodata、compute 调用留下重定位占位。',
    chapter: '03',
    link: '/ch/03',
    tone: 'text-code',
    border: 'border-code/30',
  },
  {
    id: 'object',
    phase: 'generate',
    step: '03',
    title: '可重定位目标文件',
    sub: 'hello/hello.o · ET_REL',
    detail: 'hello 家族的 hello.o：有节、符号表与 .rela.*，但还没有程序头与最终地址。',
    chapter: '02',
    link: '/ch/02?artifact=hello%2Fhello.o',
    tone: 'text-rodata',
    border: 'border-rodata/35',
  },
  {
    id: 'layout',
    phase: 'link',
    step: '04',
    title: '链接脚本决定布局',
    sub: 'src/tiny/link_flat.ld',
    detail: '第 5 章用 src/tiny/link_*.ld 决定输出节地址；VMA 与 LMA 为什么分开？',
    chapter: '05',
    link: '/ch/05',
    tone: 'text-data',
    border: 'border-data/30',
  },
  {
    id: 'elf',
    phase: 'link',
    step: '05',
    title: 'ELF 成品',
    sub: 'hello/hello_pie · ET_DYN',
    detail: '64 字节 ELF 头 + 节 + 段 + 动态表，一个文件多种读法。',
    chapter: '01',
    link: '/ch/01?artifact=hello%2Fhello_pie',
    tone: 'text-code',
    border: 'border-code/45',
  },
  {
    id: 'load',
    phase: 'run',
    step: '06',
    title: '装载：从文件到进程',
    sub: 'execve → mmap',
    detail: '内核按 PT_LOAD 建立映射、设权限，跳到 e_entry。',
    chapter: '06',
    link: '/ch/06',
    tone: 'text-data',
    border: 'border-data/30',
  },
  {
    id: 'dynamic',
    phase: 'run',
    step: '07',
    title: '动态链接',
    sub: 'PT_DYNAMIC → ld.so',
    detail: 'SONAME / NEEDED 决定加载谁，PLT/GOT 接力找符号。',
    chapter: '07',
    link: '/ch/07',
    tone: 'text-dyn',
    border: 'border-dyn/30',
  },
  {
    id: 'runtime',
    phase: 'run',
    step: '08',
    title: '运行时与退出',
    sub: '_start → main → exit',
    detail: 'init_array、TLS、atexit 与 fini_array 接力。',
    chapter: '08',
    link: '/ch/08',
    tone: 'text-bss',
    border: 'border-bss/30',
  },
  {
    id: 'security',
    phase: 'observe',
    step: '09',
    title: '安全、调试与 ELF 家族',
    sub: '加固证据链 · strip · 家族图鉴',
    detail: '从字段、字节与符号读出加固；让调试信息外置，保留 .dynsym。',
    chapter: '09',
    link: '/ch/09',
    tone: 'text-data',
    border: 'border-data/30',
  },
  {
    id: 'capstone',
    phase: 'observe',
    step: '10',
    title: '综合实验室',
    sub: 'Hello 的一生 · 自由探索 · 挑战',
    detail: '把九章串成 15 站总时间线；上传本地 ELF 用视角透镜自由探索，再用 13+2 道挑战检验。',
    chapter: '10',
    link: '/ch/10',
    tone: 'text-code',
    border: 'border-code/45',
  },
] as const;

const JOURNEY_PHASES = [
  {
    id: 'generate',
    numeral: 'I',
    label: '生成',
    range: '01 → 03',
    caption: 'C 源码经预处理、编译、汇编，成为可重定位目标文件。',
    accent: 'text-code',
    waypoint: 'border-code bg-code text-ink',
    rail: 'from-code/60 via-code/25 to-transparent',
  },
  {
    id: 'link',
    numeral: 'II',
    label: '链接与成品',
    range: '04 → 05',
    caption: '链接脚本安排节与段地址，链接器合并出 ELF。',
    accent: 'text-rodata',
    waypoint: 'border-rodata bg-rodata text-ink',
    rail: 'from-rodata/60 via-rodata/25 to-transparent',
  },
  {
    id: 'run',
    numeral: 'III',
    label: '装载与运行',
    range: '06 → 08',
    caption: '内核映射段，ld.so 绑定符号，运行时接力到退出。',
    accent: 'text-data',
    waypoint: 'border-data bg-data text-ink',
    rail: 'from-data/60 via-data/25 to-transparent',
  },
  {
    id: 'observe',
    numeral: 'IV',
    label: '安全与综合',
    range: '09 → 10',
    caption: '从加固证据、strip 与家族图鉴，到读懂任意 ELF。',
    accent: 'text-bss',
    waypoint: 'border-bss bg-bss text-ink',
    rail: 'from-bss/60 via-bss/25 to-transparent',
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
    linkLabel: '第 1 章 · ELF 头与字节',
  },
  {
    role: '链接器',
    tone: 'text-rodata',
    chip: 'border-rodata/35 bg-rodata/10 text-rodata',
    reads: '节（section）、.symtab / .strtab、.rela.*、链接控制脚本',
    question: '多个 .o 与 .a 如何合并、决议符号、打重定位补丁？',
    link: '/ch/04',
    linkLabel: '第 2、4 章 · 符号与静态链接',
  },
  {
    role: '装载器 / 内核',
    tone: 'text-data',
    chip: 'border-data/35 bg-data/10 text-data',
    reads: '程序头表：PT_LOAD、PT_INTERP、PT_DYNAMIC、PT_GNU_*',
    question: '哪些文件字节被映射到哪些虚拟地址？权限与 .bss 怎么定？',
    link: '/ch/02',
    linkLabel: '第 2、6 章 · 视角透镜与内存剧场',
  },
  {
    role: '动态链接器 ld.so',
    tone: 'text-dyn',
    chip: 'border-dyn/35 bg-dyn/10 text-dyn',
    reads: 'PT_DYNAMIC / .dynamic、DT_NEEDED、DT_SONAME、版本表、.rela.plt',
    question: '运行时加载哪个 .so？符号由谁提供？lazy 与 NOW 差在哪？',
    link: '/ch/07',
    linkLabel: '第 7 章 · PLT/GOT、SONAME 与版本',
  },
  {
    role: '运行时 / 调试 / 安全',
    tone: 'text-bss',
    chip: 'border-bss/35 bg-bss/10 text-bss',
    reads: 'TLS、栈、调试节、符号表、RELRO / NX / PIE 字段证据',
    question: 'main 前后发生什么？二进制有哪些加固？',
    link: '/ch/09',
    linkLabel: '第 8–9 章 · 运行时、TLS 与加固',
  },
] as const;

export function ProloguePage() {
  const manifestState = useSamplesManifest();

  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="00"
        note="先拿一张地图：后面每一章都会回到同一份真实 ELF，只是换一个角色、换一张表来读它。"
      />

      <section className="panel relative mt-8 overflow-hidden p-5 sm:p-7" aria-labelledby="journey-title">
        <div className="grid-mask pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="eyebrow">One journey · ten stations</p>
            <h2 id="journey-title" className="mt-2 text-xl font-semibold text-paper">
              一行 C 代码的一生：从源码到退出
            </h2>
            <p className="mt-2 text-[13px] leading-6 text-muted">
              点击任意站点跳到对应章节。每个站点都由真实产物驱动；第 10 章综合实验室把这条线串成“Hello 的一生”总时间线，并提供本地 ELF 自由探索与挑战模式。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-muted">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-code/30 bg-code/10 px-2.5 py-1 text-code">
              <CircleDot className="h-3 w-3" aria-hidden="true" />
              START · C 源码
            </span>
            <ArrowRight className="h-3 w-3 text-line-strong" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-bss/30 bg-bss/10 px-2.5 py-1 text-bss">
              <Flag className="h-3 w-3" aria-hidden="true" />
              END · 读懂 ELF
            </span>
          </div>
        </div>

        <div className="relative mt-8" data-testid="journey-roadmap">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-4 hidden h-px bg-gradient-to-r from-code/70 via-data/45 to-bss/60 min-[1360px]:block"
          />
          <ol className="relative grid gap-x-6 gap-y-10 md:grid-cols-2 min-[1360px]:grid-cols-4">
            {JOURNEY_PHASES.map((phase, phaseIndex) => {
              const phaseStages = JOURNEY_STAGES.filter((stage) => stage.phase === phase.id);
              return (
                <li
                  key={phase.id}
                  className="relative self-start"
                  data-testid={`journey-phase-${phase.id}`}
                >
                  {phaseIndex < JOURNEY_PHASES.length - 1 && (
                    <ArrowRight
                      aria-hidden="true"
                      className="absolute -right-[18px] top-4 hidden h-3 w-3 -translate-y-1/2 text-muted/80 min-[1360px]:block"
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={clsx(
                      'pointer-events-none absolute bottom-0 left-[15px] top-4 w-0.5 bg-gradient-to-b',
                      phase.rail,
                    )}
                  />
                  <div className="relative">
                    <span
                      className={clsx(
                        'relative z-10 flex h-8 w-8 items-center justify-center rounded-full border font-mono text-[11px] font-semibold',
                        phase.waypoint,
                      )}
                    >
                      {phase.numeral}
                    </span>
                    <div className="mt-3 pl-11">
                      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                        Phase {phase.numeral} · {phase.range}
                      </p>
                      <h3 className={clsx('mt-0.5 text-[14px] font-semibold leading-5', phase.accent)}>
                        {phase.label}
                      </h3>
                    </div>
                  </div>
                  <p className="relative mt-2 pl-11 text-[12px] leading-6 text-muted">
                    {phase.caption}
                  </p>
                  <ol className="relative mt-3 space-y-1">
                    {phaseStages.map((stage) => (
                      <li key={stage.id}>
                        <Link
                          to={stage.link}
                          data-testid={`journey-stop-${stage.id}`}
                          className="group -mx-2 flex gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface-2/55"
                        >
                          <span
                            className={clsx(
                              'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-ink font-mono text-[10px] font-semibold transition-colors group-hover:border-code/60',
                              stage.tone,
                              stage.border,
                            )}
                          >
                            {stage.step}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="text-[13.5px] font-semibold leading-5 text-paper transition-colors group-hover:text-code">
                                {stage.title}
                              </h4>
                              <span className="mt-1 shrink-0 font-mono text-[9.5px] tracking-wider text-muted">
                                CH {stage.chapter}
                              </span>
                            </div>
                            <p className={clsx('mt-1 break-all font-mono text-[10.5px] leading-4', stage.tone)}>
                              {stage.sub}
                            </p>
                            <p className="mt-1.5 text-[12px] leading-[1.65] text-muted">{stage.detail}</p>
                            <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-muted transition-colors group-hover:text-code">
                              去第 {stage.chapter} 章
                              <ArrowRight
                                className="h-3 w-3 transition-transform group-hover:translate-x-0.5"
                                aria-hidden="true"
                              />
                            </span>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </li>
              );
            })}
          </ol>
        </div>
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
          <table
            className="w-full min-w-[900px] table-fixed border-collapse text-left text-[12.5px]"
            data-testid="lens-matrix"
          >
            <colgroup>
              <col className="w-[176px]" />
              <col />
              <col />
              <col className="w-[272px]" />
            </colgroup>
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
                <tr key={row.role} className="border-t border-line/50">
                  <td className="px-3.5 py-3 align-middle">
                    <span
                      className={clsx(
                        'flex h-9 w-full items-center justify-center whitespace-nowrap rounded-lg border px-2 font-mono text-[11px]',
                        row.chip,
                      )}
                    >
                      {row.role}
                    </span>
                  </td>
                  <td className="px-3.5 py-3 align-top font-mono text-[11px] leading-5 text-paper/90">
                    {row.reads}
                  </td>
                  <td className="px-3.5 py-3 align-top leading-6 text-muted">{row.question}</td>
                  <td className="px-3.5 py-3 align-middle">
                    <Link
                      to={row.link}
                      className="flex h-10 w-full items-center justify-between gap-2 whitespace-nowrap rounded-lg border border-code/35 bg-code/10 px-3 text-[11px] font-medium text-code transition-colors hover:bg-code/15"
                    >
                      <span>{row.linkLabel}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
              所有样本都由固定 Ubuntu 24.04 容器中的真实 GCC / GNU ld / glibc 编译运行，并写入
              <span className="font-mono text-paper/80"> manifest.json</span>；根目录与下载包{' '}
              <span className="font-mono text-paper/80">elf-anim-samples/</span> 一致：源码在{' '}
              <span className="font-mono text-paper/80">src/&lt;family&gt;/</span>，产物在{' '}
              <span className="font-mono text-paper/80">&lt;family&gt;/</span>。点击任意 ELF 产物可在第 2 章文件地图里打开它；
              <span className="font-mono text-paper/80">关联章节</span>直接跳到使用该家族的主要章节。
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

      <DownloadsSection />
    </article>
  );
}

function DownloadsSection() {
  return (
    <section
      className="panel mt-5 p-5 sm:p-6"
      aria-labelledby="downloads-title"
      data-testid="downloads-section"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Sample project & specs</p>
          <h2 id="downloads-title" className="mt-1.5 text-lg font-semibold text-paper">
            示例工程目录、下载包与 ELF 规范附件
          </h2>
          <p className="mt-1.5 max-w-3xl text-[13px] leading-6 text-muted">
            站点与下载包使用同一套固定目录：解压 <span className="font-mono text-paper/85">elf-anim-samples.zip</span> 后根目录为{' '}
            <span className="font-mono text-paper/85">elf-anim-samples/</span>，与站内{' '}
            <span className="font-mono text-paper/85">/samples/</span> 同构。源码一律写{' '}
            <span className="font-mono text-paper/85">src/&lt;family&gt;/…</span>，产物写{' '}
            <span className="font-mono text-paper/85">&lt;family&gt;/…</span>，<span className="font-mono text-paper/85">manifest.json</span>{' '}
            中的相对路径可直接从包根目录解析。第 3 章流水线使用独立的{' '}
            <span className="font-mono text-code">src/pipeline/pipeline.c</span>，第 10 章“Hello 的一生”主源码是{' '}
            <span className="font-mono text-code">src/hello/hello.c</span>。
          </p>
        </div>
        <span className="mono-chip">
          <FolderTree className="h-3 w-3" aria-hidden="true" />
          固定目录 · {SAMPLE_PACKAGE.families} 家族
        </span>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="rounded-2xl border border-line/80 bg-ink/50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-code">Sample package</p>
              <h3 className="mt-1 text-[14px] font-semibold text-paper">下载示例工程包</h3>
              <p className="mt-1 max-w-xl text-[12px] leading-5 text-muted">
                {SAMPLE_PACKAGE.sourceCount} 个源文件 / 脚本 + {SAMPLE_PACKAGE.artifactCount} 个真实产物（
                {SAMPLE_PACKAGE.elfCount} 个 ELF）+ manifest.json + README.md，共 {SAMPLE_PACKAGE.entries} 个文件；解压后目录与站内描述一致。
              </p>
            </div>
            <a
              href={SAMPLE_PACKAGE.href}
              download={SAMPLE_PACKAGE.fileName}
              data-testid="download-samples-package"
              className="inline-flex items-center gap-2 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              下载示例包（{formatDownloadSize(SAMPLE_PACKAGE.size)}）
            </a>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-xl border border-line/70 bg-ink/70 p-3.5 font-mono text-[10.5px] leading-5 text-paper/85">
            {SAMPLE_PACKAGE.tree.join('\n')}
          </pre>
          <p className="mt-2 break-all font-mono text-[9.5px] leading-4 text-muted">
            {SAMPLE_PACKAGE.fileName} · {SAMPLE_PACKAGE.size.toLocaleString('en-US')} B · SHA-256 {SAMPLE_PACKAGE.sha256}
          </p>
        </div>

        <div className="rounded-2xl border border-line/80 bg-ink/50 p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-data">Source map</p>
          <h3 className="mt-1 text-[14px] font-semibold text-paper">源文件放在哪</h3>
          <ul className="mt-2.5 space-y-2">
            {SAMPLE_PACKAGE.familiesList.map((family) => (
              <li key={family.id} className="border-b border-line/40 pb-2 last:border-b-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <span className="font-mono text-[11px] font-semibold text-code">{family.dir}</span>
                  <span className="font-mono text-[9.5px] text-muted">
                    {family.chapters} · {family.sourceCount} 个文件
                  </span>
                </div>
                <p className="mt-0.5 break-words font-mono text-[9.5px] leading-4 text-muted">{family.focus}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-5 rounded-2xl border border-line/80 bg-ink/45 p-4" data-testid="spec-downloads">
        <div className="flex flex-wrap items-center gap-2">
          <BookOpen className="h-4 w-4 text-data" aria-hidden="true" />
          <h3 className="text-[13.5px] font-semibold text-paper">ELF 规范文档附件</h3>
          <span className="ml-auto font-mono text-[10px] text-muted">官方 PDF / 官方构建快照 · 离线参考</span>
        </div>
        <div className="mt-3 grid gap-2.5 lg:grid-cols-3">
          {SPEC_DOWNLOADS.map((spec) => (
            <div
              key={spec.id}
              className="flex h-full flex-col rounded-xl border border-line/75 bg-surface/45 p-3.5"
              data-testid={`spec-card-${spec.id}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[9.5px] uppercase tracking-wider text-data">
                    {spec.org} · {spec.version}
                  </p>
                  <h4 className="mt-1 text-[12.5px] font-semibold leading-5 text-paper">{spec.title}</h4>
                </div>
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              </div>
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted">{spec.detail}</p>
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                <a
                  href={spec.href}
                  download={spec.fileName}
                  data-testid={`download-spec-${spec.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-code/35 bg-code/10 px-2.5 py-1.5 text-[11.5px] font-medium text-code transition-colors hover:bg-code/15"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  下载 PDF（{formatDownloadSize(spec.size)}）
                </a>
                <a
                  href={spec.sourceUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-[11px] text-muted underline decoration-line-strong underline-offset-2 transition-colors hover:text-paper"
                >
                  {spec.sourceLabel} ↗
                </a>
              </div>
              <p className="mt-2 break-all font-mono text-[9px] leading-4 text-muted/80">SHA-256 {spec.sha256}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-5 text-muted">
          PDF 为官方发布文件或官方仓库 master 构建快照，仅作离线参考；若与官方在线版本有出入，以官方原文为准。示例包里的 ELF 是真实构建产物，请只在可信环境执行。
        </p>
      </div>
    </section>
  );
}

function SampleFamilies({ manifest }: { manifest: SamplesManifest }) {
  return (
    <div className="mt-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {manifest.samples.map((sample) => {
          const elfArtifacts = sample.artifacts.filter(isElfArtifact);
          const relatedChapters = chapters.filter(
            (chapter) => chapter.id !== '00' && sample.chapters.includes(chapter.id),
          );
          return (
            <div
              key={sample.id}
              data-testid={`sample-family-${sample.id}`}
              className="flex h-full flex-col rounded-2xl border border-line/80 bg-ink/50 p-4"
            >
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
              <p className="mt-1.5 font-mono text-[9.5px] text-muted">
                源码目录 <span className="text-code">src/{sample.id}/</span> · {sample.sources.length} 个文件
              </p>
              <div className="mt-3">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                  ELF 产物 · 点击在第 2 章文件地图打开
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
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
              </div>
              <div className="mt-auto pt-3">
                <div
                  className="flex flex-wrap items-center gap-1.5 border-t border-line/50 pt-3"
                  data-testid={`sample-related-${sample.id}`}
                >
                  <span className="mr-0.5 text-[10px] text-muted">关联章节</span>
                  {relatedChapters.map((chapter) => (
                    <Link
                      key={chapter.id}
                      to={`/ch/${chapter.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-line bg-surface/50 px-2 py-1 text-[10.5px] text-paper/85 transition-colors hover:border-code/40 hover:text-code"
                    >
                      {chapter.id} {chapter.shortTitle}
                      <ArrowRight className="h-2.5 w-2.5" aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              </div>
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
