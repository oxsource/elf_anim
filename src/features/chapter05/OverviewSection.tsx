import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CircleDot,
  FileCode2,
  Link2,
} from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import {
  RAM_BASE,
  RAM_LENGTH,
  ROM_NORMAL_LENGTH,
  ROM_ORIGIN,
  ROM_SMALL_LENGTH,
  parseLdOverflow,
  type RealTinyFacts,
} from './sandboxModel';
import {
  buildDefaultScriptSnippet,
  findRealSection,
  findTinyTextRelocation,
  packedFootprintBytes,
  realLoadForSection,
  realLoadSegments,
  tinyRelocationExpression,
  tinyTextPatchHex,
} from './tinyFacts';
import type { TinyRealArtifact, TinyScriptData } from './useTinyScriptData';

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

type Tone = 'code' | 'rodata' | 'data' | 'bss' | 'dyn' | 'symbols';

const TONE_CHIPS: Record<Tone, string> = {
  code: 'border-code/35 bg-code/10 text-code',
  rodata: 'border-rodata/35 bg-rodata/10 text-rodata',
  data: 'border-data/35 bg-data/10 text-data',
  bss: 'border-dashed border-bss/45 bg-bss/10 text-bss',
  dyn: 'border-dyn/35 bg-dyn/10 text-dyn',
  symbols: 'border-line-strong bg-surface-2 text-paper/85',
};

const TONE_TEXT: Record<Tone, string> = {
  code: 'text-code',
  rodata: 'text-rodata',
  data: 'text-data',
  bss: 'text-bss',
  dyn: 'text-dyn',
  symbols: 'text-paper/90',
};

function sectionLine(facts: RealTinyFacts): string {
  return ['.text', '.rodata', '.data', '.bss']
    .map((name) => {
      const section = findRealSection(facts, name);
      return section ? `${name} ${fmtAddr(section.addr)}` : `${name} —`;
    })
    .join(' / ');
}

function runLabel(real: TinyRealArtifact): string {
  return real.artifact.run ? `运行退出码 ${real.artifact.run.exitCode}` : '不在 Linux 上运行';
}

export function OverviewSection({ data }: { data: TinyScriptData }) {
  const flat = data.reals.flat;
  const defaultReal = data.reals.default;
  const lma = data.reals.lma;
  const merge = data.reals.merge;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatTextLoad = realLoadForSection(flat.facts, '.text');
  const flatRodataLoad = realLoadForSection(flat.facts, '.rodata');
  const flatDataLoad = realLoadForSection(flat.facts, '.data');
  const flatBssLoad = realLoadForSection(flat.facts, '.bss');
  const defaultLoads = realLoadSegments(defaultReal.facts);
  const lmaLoads = realLoadSegments(lma.facts);
  const lmaData = findRealSection(lma.facts, '.data');
  const lmaBss = findRealSection(lma.facts, '.bss');
  const lmaDataLoad = realLoadForSection(lma.facts, '.data');
  const lmaBssLoad = realLoadForSection(lma.facts, '.bss');
  const mergeLoads = realLoadSegments(merge.facts);
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const mergePatch = inputReloc ? tinyTextPatchHex(merge, Number(inputReloc.offset)) : '—';
  const overflow = data.overflowScenario
    ? parseLdOverflow(data.overflowScenario.stderr)
    : null;
  const mergeFootprint = packedFootprintBytes(merge.facts);
  const ldVersion = data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42';
  const inputChip = data.input.map((section) => `${section.name} ${hexPad(section.size)}`).join(' · ');
  const defaultSnippet = buildDefaultScriptSnippet(defaultReal.facts);

  const controls: Array<{
    badge: string;
    tone: Tone;
    name: string;
    script: string;
    elf: string;
    evidence: string;
  }> = [
    {
      badge: 'MEMORY',
      tone: 'code',
      name: '区域：ORIGIN / LENGTH 与归属',
      script: 'ROM (rx) : ORIGIN = 0x400000, LENGTH = 0x2000',
      elf: '用 > ROM / > RAM 把输出节放进区域；布局阶段检查每个区域的容量。',
      evidence: `link_flat.ld：ROM ${fmtAddr(ROM_ORIGIN)}–${fmtAddr(ROM_ORIGIN + ROM_NORMAL_LENGTH)}，RAM ${fmtAddr(RAM_BASE)}–${fmtAddr(RAM_BASE + RAM_LENGTH)}。`,
    },
    {
      badge: 'SECTIONS',
      tone: 'rodata',
      name: '输出节：输入节通配、地址与对齐',
      script: '.rodata ALIGN(0x1000) : { *(.rodata .rodata.*) } > ROM',
      elf: '决定输出节的 sh_addr / sh_offset / sh_size；. 与 ALIGN 推动位置计数器。',
      evidence: `tiny_flat：${sectionLine(flat.facts)}。`,
    },
    {
      badge: 'PHDRS',
      tone: 'data',
      name: '段：PT_LOAD 数量、权限与节归属',
      script: 'text PT_LOAD FLAGS(5);  .text ... :text',
      elf: '决定 p_flags / p_offset / p_filesz / p_memsz；同页混合 X 与 W 会被合并成 RWX。',
      evidence: `tiny_flat ${flatLoads.length} 个 PT_LOAD（R-E / R-- / RW-）；tiny_merge ${mergeLoads.length} 个 RWE LOAD + GNU_STACK。`,
    },
    {
      badge: 'AT>',
      tone: 'dyn',
      name: 'VMA / LMA：运行地址与加载镜像分离',
      script: '.data : { *(.data .data.*) } > RAM AT> ROM :data',
      elf: 'p_vaddr 与 p_paddr 不再相等；NOLOAD 的 .bss 可获得独立 bss PHDR。',
      evidence: lmaData && lmaDataLoad && lmaBss && lmaBssLoad
        ? `tiny_lma：.data VMA ${fmtAddr(lmaData.addr)} / LMA ${fmtAddr(lmaDataLoad.paddr)}；.bss VMA ${fmtAddr(lmaBss.addr)} / LMA ${fmtAddr(lmaBssLoad.paddr)}。`
        : 'tiny_lma：VMA 与 LMA 分离。',
    },
  ];

  const presetCards: Array<{
    id: string;
    title: string;
    artifact: string;
    tone: Tone;
    detail: string;
    note: string;
    testId: string;
  }> = [
    {
      id: 'default',
      title: 'GNU ld 默认脚本',
      artifact: `${defaultReal.artifact.path.split('/').pop() ?? 'tiny_default'} · ${defaultReal.artifact.size} B`,
      tone: 'symbols',
      detail: sectionLine(defaultReal.facts),
      note: `${defaultLoads.length} 个 PT_LOAD + GNU_STACK · e_entry ${fmtAddr(defaultReal.facts.sections.find((s) => s.name === '.text')?.addr ?? 0)}（_start）· ${runLabel(defaultReal)} · 内置脚本（-z separate-code）`,
      testId: 'overview-preset-default',
    },
    {
      id: 'flat',
      title: 'link_flat.ld',
      artifact: `${flat.artifact.path.split('/').pop() ?? 'tiny_flat'} · ${flat.artifact.size} B`,
      tone: 'code',
      detail: sectionLine(flat.facts),
      note: `${flatLoads.length} 个 PT_LOAD（R-E / R-- / RW-）· e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start）· ${runLabel(flat)} · 显式 PHDRS`,
      testId: 'overview-preset-flat',
    },
    {
      id: 'lma',
      title: 'link_lma.ld',
      artifact: `${lma.artifact.path.split('/').pop() ?? 'tiny_lma'} · ${lma.artifact.size} B`,
      tone: 'dyn',
      detail: lmaData && lmaDataLoad && lmaBss && lmaBssLoad
        ? `.data VMA ${fmtAddr(lmaData.addr)} / LMA ${fmtAddr(lmaDataLoad.paddr)} · .bss VMA ${fmtAddr(lmaBss.addr)} / LMA ${fmtAddr(lmaBssLoad.paddr)}`
        : 'VMA / LMA 分离',
      note: `${lmaLoads.length} 个 PT_LOAD · .bss 独立 bss PHDR · 不在 Linux 上运行（只用于观察布局）`,
      testId: 'overview-preset-lma',
    },
    {
      id: 'merge',
      title: 'link_merge.ld',
      artifact: `${merge.artifact.path.split('/').pop() ?? 'tiny_merge'} · ${merge.artifact.size} B`,
      tone: 'data',
      detail: sectionLine(merge.facts),
      note: `${mergeLoads.length} 个 RWE LOAD + GNU_STACK · 真实 ld 警告 LOAD segment with RWX permissions · ${runLabel(merge)}`,
      testId: 'overview-preset-merge',
    },
    {
      id: 'overflow',
      title: 'link_overflow.ld',
      artifact: '无输出文件 · 退出码 ' + (data.overflowScenario?.exitCode ?? 1),
      tone: 'dyn',
      detail: `需要 ${hexPad(mergeFootprint)} B，ROM 容量 ${hexPad(ROM_SMALL_LENGTH)} B`,
      note: overflow
        ? `真实 ld：section \`${overflow.section ?? '.text'}' will not fit in region \`${overflow.region}'，region \`${overflow.region}' overflowed by ${overflow.overflowBytes} bytes`
        : '真实 ld 在布局阶段报区域溢出，不生成输出文件',
      testId: 'overview-preset-overflow',
    },
  ];

  const outputCards: Array<{
    tone: Tone;
    section: string;
    size: string;
    detail: string;
    note: string;
    testId: string;
  }> = [
    {
      tone: 'code',
      section: '.text',
      size: flatText ? `${fmtAddr(flatText.addr)} · ${hexPad(flatText.size)}（${flatText.size} B）` : '—',
      detail: flatText && flatTextLoad
        ? `sh_offset ${hexPad(flatText.offset)} · LOAD[${flatTextLoad.index}] R-E · flags ${flatTextLoad.flags}`
        : '—',
      note: '*(.text .text.*) 收进输出 .text，> ROM :text 指定区域与段；_start 入口在 0x400000。',
      testId: 'overview-output-text',
    },
    {
      tone: 'rodata',
      section: '.rodata',
      size: flatRodata
        ? `${fmtAddr(flatRodata.addr)} · ${hexPad(flatRodata.size)}（${flatRodata.size} B）`
        : '—',
      detail: flatRodata && flatRodataLoad
        ? `sh_offset ${hexPad(flatRodata.offset)} · LOAD[${flatRodataLoad.index}] R-- · ALIGN(0x1000)`
        : '—',
      note: '字符串 "hello from tiny\\n" 与符号 message 在这里；ALIGN(0x1000) 把它推到下一页。',
      testId: 'overview-output-rodata',
    },
    {
      tone: 'data',
      section: '.data',
      size: flatData ? `${fmtAddr(flatData.addr)} · ${hexPad(flatData.size)}（${flatData.size} B）` : '—',
      detail: flatData && flatDataLoad
        ? `sh_offset ${hexPad(flatData.offset)} · LOAD[${flatDataLoad.index}] RW- · magic = 0x1122334455667788`
        : '—',
      note: '先 . = 0x402000; 之后 .data > RAM :data；这是脚本直接指定的 VMA。',
      testId: 'overview-output-data',
    },
    {
      tone: 'bss',
      section: '.bss',
      size: flatBss ? `${fmtAddr(flatBss.addr)} · ${hexPad(flatBss.size)}（${flatBss.size} B，NOBITS）` : '—',
      detail: flatBss && flatBssLoad
        ? `并入 LOAD[${flatBssLoad.index}] 的 memsz ${hexPad(flatBssLoad.memsz)}（filesz ${hexPad(flatBssLoad.filesz)}）· 不占文件字节`
        : '—',
      note: '.bss (NOLOAD) 的 scratch[64] 只记录大小，装载时清零（第 6 章）。',
      testId: 'overview-output-bss',
    },
    {
      tone: 'symbols',
      section: '程序头表',
      size: `${flatLoads.length} 个 PT_LOAD`,
      detail: flatLoads
        .map((load) => `#${load.index} flags ${load.flags} · offset ${hexPad(load.offset)} · vaddr ${fmtAddr(load.vaddr)}`)
        .join(' · '),
      note: '显式 PHDRS 只输出声明的 3 个 LOAD，没有 GNU_STACK；默认脚本是 4 个 LOAD + GNU_STACK。',
      testId: 'overview-output-phdrs',
    },
    {
      tone: 'dyn',
      section: '入口与运行',
      size: `e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start）`,
      detail: flat.artifact.run
        ? `真实运行 stdout "${flat.artifact.run.stdout.trim()}" · 退出码 ${flat.artifact.run.exitCode}`
        : '真实运行记录缺失',
      note: `同一份 tiny.o 经 link_flat.ld 链接为 ${flat.artifact.size} B 的 ET_EXEC；脚本不改代码，只改地址与布局。`,
      testId: 'overview-output-run',
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：链接控制脚本如何决定地址、布局与段"
      data-testid="layout-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌：链接控制脚本如何决定地址、布局与段"
        description="第 4 章的静态链接把输入节合并、分配地址并回填重定位；这些地址从哪来、输出节怎么排、哪些节合成一个 PT_LOAD，由链接控制脚本决定。先建立脚本语句 → ELF 字段的地图，再用真实 tiny 家族逐项验证。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU ld {ldVersion} · tiny
          </span>
        }
      />

      <div
        className="mt-5 rounded-2xl border border-data/25 bg-data/5 p-4"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-data/35 bg-data/10 px-2 py-0.5 font-mono text-[10px] text-data">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 4 章
          </span>
          <RealBadge>真实产物 · tiny 家族</RealBadge>
          <DemoBadge>教学模拟 · 布局沙盘</DemoBadge>
          <Link
            to="/ch/04"
            data-testid="overview-ch04-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-data hover:underline"
          >
            回看第 4 章 · 静态链接
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 4 章里 <span className="font-mono text-paper/85">calc</span> 的{' '}
          <span className="font-mono text-paper/85">.text</span> 在{' '}
          <span className="font-mono text-paper/85">0x401000</span>、
          <span className="font-mono text-paper/85">.rodata</span> 在{' '}
          <span className="font-mono text-paper/85">0x402000</span>、
          <span className="font-mono text-paper/85">.data</span> 在{' '}
          <span className="font-mono text-paper/85">0x403010</span>（比教学布局高{' '}
          <span className="font-mono text-paper/85">0x10</span>）——这些地址、文件偏移和{' '}
          <span className="font-mono text-paper/85">PT_LOAD</span> 的数量 / 权限不是链接器随意定的，而是链接控制脚本的产物。
        </p>
        <p className="mt-2 max-w-4xl text-[11.5px] leading-5 text-muted">
          本章用独立的真实 <span className="font-mono text-paper/80">tiny</span> 家族（
          <span className="font-mono text-paper/80">src/tiny/tiny.S</span> →{' '}
          <span className="font-mono text-paper/80">tiny/tiny.o</span> →{' '}
          <span className="font-mono text-paper/80">tiny_default</span> /{' '}
          <span className="font-mono text-paper/80">tiny_flat</span> /{' '}
          <span className="font-mono text-paper/80">tiny_lma</span> /{' '}
          <span className="font-mono text-paper/80">tiny_merge</span>，以及失败情景{' '}
          <span className="font-mono text-paper/80">link_overflow.ld</span>）演示脚本的作用；它不是第 4 章的{' '}
          <span className="font-mono text-paper/80">calc</span>，也不重新链接{' '}
          <span className="font-mono text-paper/80">calc</span>。同一个{' '}
          <span className="font-mono text-paper/80">tiny.o</span>（{inputChip}）只换脚本，就能看清地址与段怎样变化。
          <Link
            to="/ch/02?artifact=tiny%2Ftiny_flat"
            data-testid="overview-ch02-link"
            className="ml-2 font-medium text-data hover:underline"
          >
            在第 2 章文件地图看 tiny_flat →
          </Link>
        </p>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            链接脚本控制什么：四类语句，各自改写 ELF 的哪里
            <span className="ml-2 text-[11.5px] font-normal text-muted">脚本 → ELF 字段 → tiny 证据</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">真实脚本文件见 03 布局沙盘</span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2 xl:grid-cols-4" data-testid="script-controls">
          {controls.map((control) => (
            <article
              key={control.badge}
              className="flex min-w-0 flex-col rounded-xl border border-line/75 bg-ink/45 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[control.tone]}`}
                >
                  {control.badge}
                </span>
                <span className="font-mono text-[9.5px] text-muted">链接脚本</span>
              </div>
              <h4 className="mt-2 text-[13px] font-semibold text-paper">{control.name}</h4>
              <p className="mt-1 break-words font-mono text-[10px] leading-4 text-paper/85">
                {control.script}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted">{control.elf}</p>
              <p className="mt-auto break-words pt-2 font-mono text-[9.5px] leading-4 text-muted/85">
                {control.evidence}
              </p>
            </article>
          ))}
        </div>
        <p
          className="mt-3 flex items-start gap-2 rounded-xl border border-data/30 bg-data/5 px-3.5 py-2.5 text-[12px] leading-6 text-muted"
          data-testid="overview-overflow"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-data" aria-hidden="true" />
          <span>
            布局阶段还会检查区域容量：<span className="font-mono text-paper/85">link_overflow.ld</span> 把 ROM 限制为{' '}
            <span className="font-mono text-paper/85">{hexPad(ROM_SMALL_LENGTH)}</span> 字节，而四节紧凑排列共需{' '}
            <span className="font-mono text-paper/85">{hexPad(mergeFootprint)}</span> 字节
            {overflow ? (
              <>
                ，真实 GNU ld 报 <span className="font-mono text-paper/85">section `{overflow.section ?? '.text'}&apos; will not fit in region `{overflow.region}&apos;</span>、
                <span className="font-mono text-paper/85">region `{overflow.region}&apos; overflowed by {overflow.overflowBytes} bytes</span>，退出码{' '}
                {data.overflowScenario?.exitCode ?? 1}，不生成输出文件。
              </>
            ) : (
              '，真实 GNU ld 在布局阶段报区域溢出，不生成输出文件。'
            )}
          </span>
        </p>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            五个真实布局：同一份 tiny.o，五种结果
            <span className="ml-2 text-[11.5px] font-normal text-muted">真实 readelf -S -l 与运行记录</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">默认真实产物对照：tiny_default</span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2 xl:grid-cols-3" data-testid="overview-presets">
          {presetCards.map((card) => (
            <article
              key={card.id}
              data-testid={card.testId}
              className="min-w-0 rounded-xl border border-line/75 bg-ink/45 px-3 py-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <FileCode2 className={`h-3.5 w-3.5 ${TONE_TEXT[card.tone]}`} aria-hidden="true" />
                  <span className={`font-mono text-[12px] font-semibold ${TONE_TEXT[card.tone]}`}>
                    {card.title}
                  </span>
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[card.tone]}`}
                >
                  {card.artifact}
                </span>
              </div>
              <p className="mt-1.5 break-words font-mono text-[10.5px] leading-5 text-paper/85">
                {card.detail}
              </p>
              <p className="mt-1 break-words text-[11.5px] leading-5 text-muted">{card.note}</p>
            </article>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="overview-read">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            链接脚本读什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            <li>
              <span className="text-paper/90">·</span> 输入 <span className="font-mono text-paper/85">tiny.o</span> 的节头与内容：
              <span className="font-mono text-paper/85">.text</span> / <span className="font-mono text-paper/85">.rodata</span> /{' '}
              <span className="font-mono text-paper/85">.data</span> / <span className="font-mono text-paper/85">.bss</span>{' '}
              的大小、对齐与 flags（R / W / X）。
            </li>
            <li>
              <span className="text-paper/90">·</span> 脚本里的 <span className="font-mono text-paper/85">ENTRY</span>、{' '}
              <span className="font-mono text-paper/85">MEMORY</span>、<span className="font-mono text-paper/85">PHDRS</span>、
              <span className="font-mono text-paper/85">SECTIONS</span> 与 <span className="font-mono text-paper/85">/DISCARD/</span>{' '}
              规则；未传 <span className="font-mono text-paper/85">-T</span> 时用 GNU ld 内置默认脚本。
            </li>
            <li>
              <span className="text-paper/90">·</span> 命令行选项：<span className="font-mono text-paper/85">-Wl,-T,src/tiny/link_flat.ld</span>、
              <span className="font-mono text-paper/85">-Wl,-e,_start</span>、<span className="font-mono text-paper/85">-z separate-code</span>{' '}
              与 <span className="font-mono text-paper/85">--build-id=none</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 输入重定位：<span className="font-mono text-paper/85">.rela.text</span> 里一条{' '}
              {inputReloc ? (
                <>
                  <span className="font-mono text-paper/85">
                    {tinyRelocationExpression(inputReloc)} @ {hexPad(inputReloc.offset)}
                  </span>
                  ，脚本改变目标节地址后，同一公式写入不同字节。
                </>
              ) : (
                'PC32 重定位。'
              )}
            </li>
          </ul>
        </article>
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="overview-write">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            链接脚本写什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            <li>
              <span className="text-paper/90">·</span> 输出节头：<span className="font-mono text-paper/85">sh_addr</span> /{' '}
              <span className="font-mono text-paper/85">sh_offset</span> / <span className="font-mono text-paper/85">sh_size</span> /{' '}
              <span className="font-mono text-paper/85">sh_flags</span>，即每个输出节放在哪个地址、哪个文件偏移。
            </li>
            <li>
              <span className="text-paper/90">·</span> 程序头：<span className="font-mono text-paper/85">PT_LOAD</span> 的{' '}
              <span className="font-mono text-paper/85">p_offset</span> / <span className="font-mono text-paper/85">p_vaddr</span> /{' '}
              <span className="font-mono text-paper/85">p_paddr</span> / <span className="font-mono text-paper/85">p_filesz</span> /{' '}
              <span className="font-mono text-paper/85">p_memsz</span> / <span className="font-mono text-paper/85">p_flags</span> /{' '}
              <span className="font-mono text-paper/85">p_align</span>；由 <span className="font-mono text-paper/85">PHDRS</span> 显式声明或由 ld 自动合成。
            </li>
            <li>
              <span className="text-paper/90">·</span> 入口 <span className="font-mono text-paper/85">e_entry</span>（如{' '}
              <span className="font-mono text-paper/85">ENTRY(_start)</span> →{' '}
              <span className="font-mono text-paper/85">{fmtAddr(flatText?.addr ?? 0)}</span>）与文件里是否保留调试节。
            </li>
            <li>
              <span className="text-paper/90">·</span> 被 <span className="font-mono text-paper/85">/DISCARD/</span> 丢弃的{' '}
              <span className="font-mono text-paper/85">.comment</span> / <span className="font-mono text-paper/85">.note.GNU-stack</span> /{' '}
              <span className="font-mono text-paper/85">.eh_frame*</span> 不进入输出；输入节内容与重定位补丁仍由第 4 章的链接流程完成。
            </li>
          </ul>
        </article>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            输出 ELF 里的落点
            <span className="ml-2 text-[11.5px] font-normal text-muted">以 link_flat.ld 的真实产物 tiny_flat 为例</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">
            {flat.artifact.path} · {flat.artifact.size} B · e_entry {fmtAddr(flatText?.addr ?? 0)}
          </span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2" data-testid="overview-output-sections">
          {outputCards.map((item) => (
            <article
              key={item.section}
              className="min-w-0 rounded-xl border border-line/75 bg-ink/45 px-3 py-2.5"
              data-testid={item.testId}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <FileCode2 className={`h-3.5 w-3.5 ${TONE_TEXT[item.tone]}`} aria-hidden="true" />
                  <span className={`font-mono text-[12px] font-semibold ${TONE_TEXT[item.tone]}`}>
                    {item.section}
                  </span>
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[item.tone]}`}
                >
                  {item.size}
                </span>
              </div>
              <p className="mt-1.5 break-words font-mono text-[10.5px] leading-5 text-paper/85">
                {item.detail}
              </p>
              <p className="mt-1 text-[11.5px] leading-5 text-muted">{item.note}</p>
            </article>
          ))}
        </div>
        <p
          className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-2.5 text-[12px] leading-6 text-muted"
          data-testid="overview-reloc-note"
        >
          <CircleDot className="h-3 w-3 shrink-0 text-code" aria-hidden="true" />
          <span>
            同一个输入重定位{' '}
            {inputReloc ? (
              <span className="font-mono text-paper/85">
                {tinyRelocationExpression(inputReloc)} @ {hexPad(inputReloc.offset)}
              </span>
            ) : (
              'PC32'
            )}
            ，在 tiny_flat 中写入 <span className="font-mono text-paper/85">{flatPatch}</span>（.rodata 在{' '}
            <span className="font-mono text-paper/85">{fmtAddr(flatRodata?.addr ?? 0)}</span>），在 tiny_merge 中写入{' '}
            <span className="font-mono text-paper/85">{mergePatch}</span>（.rodata 在{' '}
            <span className="font-mono text-paper/85">{fmtAddr(findRealSection(merge.facts, '.rodata')?.addr ?? 0)}</span>）：
            脚本改变地址，链接器按同一公式回填字节。
          </span>
        </p>
        <p className="mt-2 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-2.5 text-[12px] leading-6 text-muted">
          默认脚本的节选如下（数字来自真实 <span className="font-mono text-paper/85">tiny_default</span>）：
          <span className="mt-1 block whitespace-pre-wrap break-words font-mono text-[10px] leading-4 text-paper/80">
            {defaultSnippet.trim()}
          </span>
        </p>
      </div>
    </section>
  );
}
