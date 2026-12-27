import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Compass,
  FileCode2,
  FlaskConical,
  Layers,
  Link2,
  ShieldCheck,
  TerminalSquare,
} from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { formatFileSize } from '../../lib/format';
import { buildCapstoneOverviewSummary, type CapstoneOverviewSummary } from './overviewModel';
import type { CapstoneData } from './useCapstoneData';

function FlowArrow({ title, detail, tone }: { title: string; detail: string; tone: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-1 text-center xl:flex-col xl:py-0">
      <ArrowRight className={`hidden h-4 w-4 shrink-0 xl:block ${tone}`} aria-hidden="true" />
      <ArrowDown className={`h-4 w-4 shrink-0 xl:hidden ${tone}`} aria-hidden="true" />
      <div className="min-w-0">
        <p className={`font-mono text-[10px] font-semibold ${tone}`}>{title}</p>
        <p className="mt-0.5 break-words font-mono text-[9px] leading-4 text-muted">{detail}</p>
      </div>
    </div>
  );
}

function Tag({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span className={`rounded border px-1.5 py-0.5 font-mono text-[9px] ${tone}`}>{children}</span>
  );
}

export function OverviewSection({ data }: { data: CapstoneData }) {
  const summary: CapstoneOverviewSummary = buildCapstoneOverviewSummary(data);
  const { timeline, samples, challenge, explorer } = summary;

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：从 Hello 的一生、自由探索到挑战与速查"
      data-testid="capstone-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌"
        description={`前九章各自对着一份 ELF 的一个切面。这一章把它们接起来：先沿真实构建的 hello 样本走完 ${summary.timeline.stationCount} 站，再用同样的透镜解析任意本地 ELF，最后用挑战模式与速查表检验和收束。`}
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            {samples.familyCount} 个样本家族 · {samples.artifactCount} 个真实产物
          </span>
        }
      />

      <div
        className="mt-4 rounded-xl border border-code/25 bg-code/5 p-3.5"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[10px] text-code">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 9 章
          </span>
          <RealBadge>
            真实产物 · {samples.elfCount} 个 ELF / {samples.familyCount} 个样本家族
          </RealBadge>
          <DemoBadge>参考 / 模拟 · 固定演示基址、内核与 glibc 内部流程</DemoBadge>
          <Link
            to="/ch/09"
            data-testid="overview-ch09-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-code hover:underline"
          >
            回看第 9 章 · 安全、调试与 ELF 家族
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 9 章回到 ELF 文件本身，用加固徽章、strip 变体与家族图鉴看清字段与文件类型。这一章不再新增样本，而是把前九章的真实产物与运行记录接成{' '}
          <span className="font-mono text-paper/85">“Hello 的一生”</span>：从{' '}
          <span className="font-mono text-paper/85">src/hello/hello.c</span> 到{' '}
          <span className="font-mono text-paper/85">{samples.helloPie.path}</span>，共 {timeline.stationCount} 站、
          {timeline.lensCount} 个视角透镜；再把同样的透镜交给本地 ELF 自由探索，最后用 {challenge.questionCount}{' '}
          道选择题 + {challenge.taskCount} 个操作任务检验自己是否真的读懂。
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link
            to="/ch/08"
            data-testid="overview-ch08-link"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-code hover:underline"
          >
            第 8 章 · 运行时接力
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
          <span className="text-[11px] leading-5 text-muted">
            第 8 章停在 <span className="font-mono text-paper/85">_start → _exit</span>{' '}
            的调用栈与 TLS；本章把这套控制流放回整个文件的生命周期里。
          </span>
        </div>
      </div>

      <div
        className="mt-4 rounded-2xl border border-line/75 bg-ink/40 p-3.5"
        data-testid="overview-global-flow"
        aria-label="全局概念：源码与产物、时间线、自由探索、挑战与速查"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">从源码到自由探索的整条链路</h3>
          <span className="font-mono text-[10px] text-muted">谁串起前九章 · 谁检验 · 谁速查</span>
        </div>

        <div className="mt-3 grid items-stretch gap-2 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_96px_minmax(0,1fr)_96px_minmax(0,1fr)]">
          <article data-testid="flow-source" className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-code">
                <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                源码与产物
              </p>
              <Tag tone="border-code/35 bg-code/10 text-code">真实产物</Tag>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              src/hello/hello.c → {samples.helloO.path}（{samples.helloO.size.toLocaleString('en-US')} B）→{' '}
              {samples.helloPie.path}（{formatFileSize(samples.helloPie.size)}）
            </p>
            <p className="mt-1 break-words font-mono text-[9.5px] leading-4 text-muted">
              {samples.helloPie.typeName} · {samples.helloPie.machineName} · e_entry {samples.helloPie.entry} ·
              tiny_flat {samples.tinyFlat.size.toLocaleString('en-US')} B
            </p>
            <div className="mt-2 space-y-1 font-mono text-[9px] leading-4">
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                {samples.familyCount} 个家族 · {samples.artifactCount} 个产物 · {samples.elfCount} 个 ELF
              </p>
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                运行记录 {samples.runnableCount} 条{` · 情景 ${samples.scenarioCount} · 实验 ${samples.experimentCount}`}
              </p>
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                stdout: {samples.helloPie.stdout} · exit {samples.helloPie.exitCode}
              </p>
            </div>
            <p className="mt-1.5 break-words font-mono text-[9px] leading-4 text-muted">
              证据：真实 ELF 字段 / 字节 / 符号 / 重定位 / 运行输出
            </p>
          </article>

          <FlowArrow
            title="① 一生时间线"
            detail={`${timeline.stationCount} 站 · ${timeline.lensCount} 个透镜 · ${timeline.layerLabel}`}
            tone="text-code"
          />

          <article data-testid="flow-timeline" className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-data">
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                Hello 的一生
              </p>
              <Tag tone="border-data/35 bg-data/10 text-data">
                {timeline.stationCount} 站 · {timeline.lensCount} 透镜
              </Tag>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              {timeline.phaseChain}
            </p>
            <ul className="mt-2 space-y-1.5 text-[10px] leading-4 text-paper/80">
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                第 {timeline.intro.index} 站：{timeline.intro.title}
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                第 {timeline.load.index} 站：{timeline.load.title}
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                第 {timeline.review.index} 站：{timeline.review.title}
              </li>
            </ul>
            <p className="mt-1.5 break-words font-mono text-[9px] leading-4 text-muted">
              {timeline.chapterLinks} 个章节回链 · {timeline.linkedChapterCount} 个章节
            </p>
          </article>

          <FlowArrow
            title="② 换成你的 ELF"
            detail={`本地解析 · ${explorer.lensCount} 个透镜 · 不执行、不上传`}
            tone="text-data"
          />

          <article data-testid="flow-explorer" className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-rodata">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                自由探索 / 挑战 / 速查
              </p>
              <Tag tone="border-rodata/35 bg-rodata/10 text-rodata">本地解析</Tag>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              {challenge.questionCount} 道选择题 + {challenge.taskCount} 个操作任务 · {explorer.cheatGroupCount}{' '}
              组命令 · {explorer.specLinkCount} 条规范
            </p>
            <ul className="mt-2 space-y-1.5 text-[10px] leading-4 text-paper/80">
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                任务 1：{challenge.timelineTaskLabel}
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                任务 2：{challenge.explorerTaskLabel}
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                命令速查：{explorer.cheatCommandCount} 条命令（{explorer.cheatGroupCount} 组）
              </li>
            </ul>
            <p className="mt-1.5 break-words font-mono text-[9px] leading-4 text-muted">
              最多 {explorer.maxUploadLabel} · 超过 {explorer.workerThresholdLabel} 交给 Web Worker · {explorer.cautionCommandCount} 条安全提醒
            </p>
          </article>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <article className="rounded-xl border border-line/80 bg-ink/50 p-3.5" data-testid="overview-read">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            读：四个面板各做什么
          </p>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="text-paper/85">Hello 的一生：</span>
              {timeline.stationCount} 站总览与播放：每一步同时更新文件、地址空间、调用栈三个面板，{timeline.lensCount}{' '}
              个视角透镜切换聚焦。
            </li>
            <li>
              <span className="text-paper/85">自由探索：</span>上传本地 ELF 或点内置真实样本，用同一套解析器看头部、节、段、符号、重定位、动态段、版本与加固启发式；只在浏览器内解析。
            </li>
            <li>
              <span className="text-paper/85">挑战模式：</span>{challenge.questionCount} 道选择题 + {challenge.taskCount}{' '}
              个操作任务，答错可回跳对应章节或时间线步骤；进度只写入本机 localStorage。
            </li>
            <li>
              <span className="text-paper/85">命令速查：</span>{explorer.cheatGroupCount} 组命令（readelf / objdump / nm / ldd / strace / strip-objcopy）与{' '}
              {explorer.specLinkCount} 条规范 / 手册链接，供复验与延伸阅读。
            </li>
          </ul>
        </article>

        <article className="rounded-xl border border-line/80 bg-ink/50 p-3.5" data-testid="overview-samples">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            样本分工与边界
          </p>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="font-mono text-paper/85">hello / pipeline / tiny</span> ·
              时间线的主角：hello.c 编译成 hello.o 再链接成 PIE 可执行文件 hello_pie；pipeline 提供预处理与汇编对照；tiny_flat 用 link_flat.ld 的静态布局做反例。
            </li>
            <li>
              <span className="font-mono text-paper/85">greet / runtime / calc</span> ·
              自由探索的内置样本与挑战题来源：共享库 SONAME 链、TLS 与 atexit 顺序、归档和多种链接选项。
            </li>
            <li>
              <span className="text-paper/85">边界：</span>固定演示基址（PIE）、内核装载与 glibc 内部流程、双线程 TLS 副本都是教学模拟 / 参考实现，在页面上逐项标注；浏览器不编译、不运行任何 ELF。
            </li>
            <li>
              <span className="text-paper/85">隐私：</span>自由探索只在本机内存读取文件字节，不上传、不发网络请求、不执行其中的机器码。
            </li>
          </ul>
        </article>
      </div>

      <div
        className="mt-3 flex flex-wrap gap-1.5 font-mono text-[10px] leading-5"
        data-testid="overview-facts"
      >
        <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 text-code">
          {timeline.stationCount} 站 · {timeline.lensCount} 透镜
        </span>
        <span className="rounded-md border border-data/35 bg-data/10 px-2 py-0.5 text-data">
          {samples.familyCount} 个样本家族 · {samples.artifactCount} 个产物 · {samples.elfCount} 个 ELF
        </span>
        <span className="rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 text-rodata">
          挑战 {challenge.questionCount} 题 + {challenge.taskCount} 任务 = {challenge.total} 项
        </span>
        <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
          速查 {explorer.cheatGroupCount} 组 · {explorer.cheatCommandCount} 条命令 · {explorer.specLinkCount} 条规范
        </span>
      </div>

      <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-5 text-muted">
        <TerminalSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-code" aria-hidden="true" />
        建议路线：先走完总时间线（可播放，或用键盘 ← / → 单步）→ 自由探索一个内置样本 → 挑战模式 → 卡住时查速查表或回跳对应章节。
      </p>
    </section>
  );
}
