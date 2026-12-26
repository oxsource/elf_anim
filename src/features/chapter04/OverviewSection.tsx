import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CircleDot, FileCode2, Link2 } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { SourceMap } from '../../components/SourceMap';
import { hexPad } from '../../lib/format';
import { buildCalcSourceMaps } from './sourceMap';
import { buildCalcOutputFacts, compareLayoutSections, compareLayoutSymbols } from './linkFacts';
import type { PatchResult, RealPatchCheck, TeachingLayout } from './linkerModel';
import type { CalcLinkData } from './useCalcLinkData';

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

const fmtAddr = (value: bigint) => hexPad(value, 8);
const fmtDelta = (value: bigint) =>
  value === 0n ? '0x0' : `${value > 0n ? '+' : '−'}0x${(value > 0n ? value : -value).toString(16)}`;

export function OverviewSection({
  data,
  layout,
  patches,
  realChecks,
}: {
  data: CalcLinkData;
  layout: TeachingLayout;
  patches: PatchResult[];
  realChecks: RealPatchCheck[];
}) {
  const calc = data.finals.calc;
  const output = useMemo(() => buildCalcOutputFacts(calc.elf), [calc.elf]);
  const calcSourceFiles = useMemo(
    () => buildCalcSourceMaps(calc.elf, data.sources),
    [calc.elf, data.sources],
  );
  const sectionRows = useMemo(() => compareLayoutSections(layout, calc.elf), [layout, calc.elf]);
  const symbolRows = useMemo(() => compareLayoutSymbols(layout, calc.elf), [layout, calc.elf]);
  const dataRow = sectionRows.find((row) => row.name === '.data');
  const bssRow = sectionRows.find((row) => row.name === '.bss');
  const shiftedSymbols = symbolRows.filter((row) => row.delta !== undefined && row.delta !== 0n);
  const matchedSymbols = symbolRows.filter((row) => row.delta === 0n);
  const realVerified = realChecks.filter((check) => check.matchesReal).length;
  const teachingMatches = realChecks.filter((check) => check.matchesTeaching).length;
  const rwSegment = output.loadSegments.find((segment) => (segment.flags & 2) !== 0);
  const gcc = data.manifest.baseline.tools.gcc?.split(' ').slice(-1)[0] ?? '13';
  const ld = data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42';
  const calcRun = calc.artifact.run?.exitCode;
  const duplicate = data.scenarios.duplicate_strong;
  const sym = (name: string) => output.symbols[name];
  const textSymbols = ['_start', 'main', 'calc_add', 'calc_mul']
    .map((name) => {
      const symbol = sym(name);
      return symbol ? `${name} @ ${fmtAddr(symbol.value)}（${symbol.size} B）` : name;
    })
    .join(' · ');

  const stages = [
    {
      badge: '第 1 步',
      name: '读取输入与归档',
      tone: 'code' as Tone,
      tool: 'ld（gcc 驱动）',
      input: 'start.o main.o add.o -Lcalc -lcalc',
      output: '参与链接的对象集合',
      note: '按命令行顺序读取 .o；归档只在被遇到时扫描，只抽出能解决当前未定义符号的成员：mul.o 被抽取、log.o 被跳过；--whole-archive 强制全抽（calc_whole）。',
      command: 'gcc ... start.o main.o add.o -Lcalc -lcalc -o calc',
    },
    {
      badge: '第 2 步',
      name: '符号决议',
      tone: 'data' as Tone,
      tool: 'ld',
      input: '各 .o 的定义与引用',
      output: '每个符号的唯一胜者',
      note: `强定义覆盖弱定义；只有弱定义时保留 WEAK（calc_weak，退出码 ${data.finals.calcWeak.artifact.run?.exitCode}）；两个强定义直接报错（退出码 ${duplicate?.exitCode ?? 1}）；未解析引用也会失败。`,
      command: 'strong > weak；two strong → multiple definition',
    },
    {
      badge: '第 3 步',
      name: '合并输入节与布局',
      tone: 'rodata' as Tone,
      tool: 'ld + 链接脚本',
      input: '.text / .rodata / .data / .bss',
      output: '输出节的地址与大小',
      note: `把同名输入节按顺序拼接：.text ${fmtAddr(output.sections.text?.addr ?? 0n)} / ${hexPad(output.sections.text?.size ?? 0n)}，.rodata ${fmtAddr(output.sections.rodata?.addr ?? 0n)} / ${hexPad(output.sections.rodata?.size ?? 0n)}，.data ${fmtAddr(output.sections.data?.addr ?? 0n)} / ${hexPad(output.sections.data?.size ?? 0n)}，.bss ${fmtAddr(output.sections.bss?.addr ?? 0n)} / ${hexPad(output.sections.bss?.size ?? 0n)}。`,
      command: '.text 0x401000 · .data 0x403010（链接脚本第 5 章展开）',
    },
    {
      badge: '第 4 步',
      name: '应用重定位',
      tone: 'dyn' as Tone,
      tool: 'ld',
      input: '.rela.text / .rela.data',
      output: '回填后的机器码与数据字节',
      note: `按重定位类型写入 4 / 8 字节小端补丁：PC32 / PLT32 用 S + A − P，R_X86_64_64 用 S + A。按真实地址计算，${realVerified} / ${realChecks.length} 条等于 calc 文件中的真实字节；教学布局 ${teachingMatches} / ${realChecks.length} 条一致。`,
      command: 'R_X86_64_PC32 / PLT32: S + A − P · R_X86_64_64: S + A',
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
      size: `${fmtAddr(output.sections.text?.addr ?? 0n)} · ${hexPad(output.sections.text?.size ?? 0n)}（${output.sections.text?.size ?? 0} B）`,
      detail: textSymbols,
      note: '合并 start.o / main.o / add.o / libcalc.a(mul.o) 的 .text；8 条可写重定位中有 5 条作用在这里。',
      testId: 'overview-output-text',
    },
    {
      tone: 'rodata',
      section: '.rodata',
      size: `${fmtAddr(output.sections.rodata?.addr ?? 0n)} · ${hexPad(output.sections.rodata?.size ?? 0n)}（${output.sections.rodata?.size ?? 0} B）`,
      detail:
        'names[3] 指向的字符串 "zero" / "one" / "two" 存在这里；3 条 R_X86_64_64 重定位的加数分别是 0x0 / 0x5 / 0x9',
      note: '只读数据；真实基址与教学布局相同。',
      testId: 'overview-output-rodata',
    },
    {
      tone: 'data',
      section: '.data',
      size: `${fmtAddr(output.sections.data?.addr ?? 0n)} · ${hexPad(output.sections.data?.size ?? 0n)}（${output.sections.data?.size ?? 0} B）`,
      detail: `names @ ${fmtAddr(sym('names')?.value ?? 0n)} · ${sym('names')?.size ?? 0} B（3 个 8 字节指针）；真实基址比教学布局 ${fmtAddr(dataRow?.teachingBase ?? 0n)} ${fmtDelta(dataRow?.delta ?? 0n)}`,
      note: 'R_X86_64_64 把 .rodata 地址写进这 24 B；绝对地址重定位在教学与真实布局里得到相同字节。',
      testId: 'overview-output-data',
    },
    {
      tone: 'bss',
      section: '.bss',
      size: `${fmtAddr(output.sections.bss?.addr ?? 0n)} · ${hexPad(output.sections.bss?.size ?? 0n)}（NOBITS）`,
      detail: `calc_accumulator @ ${fmtAddr(sym('calc_accumulator')?.value ?? 0n)} · ${sym('calc_accumulator')?.size ?? 0} B + 对齐；真实基址比教学布局 ${fmtAddr(bssRow?.teachingBase ?? 0n)} ${fmtDelta(bssRow?.delta ?? 0n)}`,
      note: `文件里不存字节；PT_LOAD 的 p_memsz − p_filesz = ${hexPad((rwSegment?.memsz ?? 0n) - (rwSegment?.filesz ?? 0n))}，装载时清零（第 6 章）。`,
      testId: 'overview-output-bss',
    },
    {
      tone: 'symbols',
      section: '.symtab',
      size: `${hexPad(output.sections.symtab?.size ?? 0n)}（${output.sections.symtab?.size ?? 0} B）`,
      detail: '解析后的符号表：_start / main / calc_add / calc_mul / names / calc_accumulator 等；最终地址与所属节都已确定',
      note: '静态链接完成后，输入 .rela.text / .rela.data 已被应用，calc 中不再有 .rela.* 节；符号表留给调试与工具查看。',
      testId: 'overview-output-symtab',
    },
    {
      tone: 'dyn',
      section: '.rela.*（输入对象）',
      size: `${patches.length} 条可写重定位`,
      detail: '5 条 .rela.text（3 条 PLT32 + 2 条 PC32）+ 3 条 .rela.data（R_X86_64_64）',
      note: `真实字节校验 ${realVerified} / ${realChecks.length} 通过；教学布局 ${teachingMatches} / ${realChecks.length} 一致，两条引用 .data 的 PC32 相差 ${fmtDelta(shiftedSymbols[0]?.delta ?? dataRow?.delta ?? 0n)}。`,
      testId: 'overview-output-rela',
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：静态链接如何把多个 .o 与 .a 合成 ELF"
      data-testid="link-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌：链接器如何把多个 .o 与 .a 合成 ELF"
        description="静态链接先决定“用哪些输入对象、每个符号由谁提供”，再把同名节合并成输出节并分配地址，最后按重定位表回填字节。先建立这张地图，再用真实 calc 逐项验证。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU ld {ld} · GCC {gcc}
          </span>
        }
      />

      <div
        className="mt-5 rounded-2xl border border-rodata/25 bg-rodata/5 p-4"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 font-mono text-[10px] text-rodata">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 3 章
          </span>
          <RealBadge>真实产物 · calc 家族</RealBadge>
          <DemoBadge>教学模拟 · 链接步骤与补丁</DemoBadge>
          <Link
            to="/ch/03"
            data-testid="overview-ch03-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-rodata hover:underline"
          >
            回看第 3 章 · 编译流水线
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 3 章停在 <span className="font-mono text-paper/85">.o</span>：<span className="font-mono text-paper/85">.text</span> 里的指令只有节内偏移，
          <span className="font-mono text-paper/85">.rela.text</span> 里 <span className="font-mono text-paper/85">global_seed</span> 的{' '}
          <span className="font-mono text-paper/85">PC32</span>、<span className="font-mono text-paper/85">compute</span> 的{' '}
          <span className="font-mono text-paper/85">PLT32</span> 仍是 0 占位。链接器接手后要把多个 <span className="font-mono text-paper/85">.o</span> 和{' '}
          <span className="font-mono text-paper/85">.a</span> 合成可执行文件：先决定抽哪些归档成员、哪些符号生效，再合并同名节、分配地址，最后回填这些占位字节。
        </p>
        <p className="mt-2 max-w-4xl text-[11.5px] leading-5 text-muted">
          本章用真实 <span className="font-mono text-paper/80">calc</span> 家族（<span className="font-mono text-paper/80">src/calc/*.S|*.c</span> →{' '}
          <span className="font-mono text-paper/80">calc/*.o</span> + <span className="font-mono text-paper/80">libcalc.a</span> →{' '}
          <span className="font-mono text-paper/80">calc</span> / <span className="font-mono text-paper/80">calc_weak</span> /{' '}
          <span className="font-mono text-paper/80">calc_strong</span> / <span className="font-mono text-paper/80">calc_whole</span>）做链接实验，不是重新链接第 3 章的{' '}
          <span className="font-mono text-paper/80">pipeline.o</span>；重定位规则相同。
          <Link
            to="/ch/02?artifact=calc%2Fmain.o"
            data-testid="overview-ch02-link"
            className="ml-2 font-medium text-rodata hover:underline"
          >
            在第 2 章文件地图看 calc/main.o →
          </Link>
        </p>
      </div>

      <div className="mt-5">
        <SourceMap
          eyebrow="源码去向 · calc/*.c|*.S"
          title="先看源码：每个文件怎样变成 calc 的节与地址"
          description="切换 start.S / main.c / add.c / mul.c / log.c 标签：左边是真实源码，右边是它在最终 calc 里的节、段与符号地址。注意 log.c 被归档跳过，没有进入最终 ELF——这也是源码去向的一部分。"
          files={calcSourceFiles}
          defaultFileId="main"
          testId="calc-source-map"
        />
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            静态链接流水线：四步，从输入对象到可执行文件
            <span className="ml-2 text-[11.5px] font-normal text-muted">
              页内模拟与真实 ld 逐项对照
            </span>
          </h3>
          <span className="font-mono text-[10px] text-muted">真实命令见 07 数据与边界</span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2 xl:grid-cols-4" data-testid="link-stages">
          {stages.map((stage) => (
            <article
              key={stage.name}
              className="flex min-w-0 flex-col rounded-xl border border-line/75 bg-ink/45 p-3"
              data-testid={`link-stage-${stage.badge}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[stage.tone]}`}>
                  {stage.badge}
                </span>
                <span className="font-mono text-[9.5px] text-muted">{stage.tool}</span>
              </div>
              <h4 className="mt-2 text-[13.5px] font-semibold text-paper">{stage.name}</h4>
              <p className="mt-1 font-mono text-[10.5px] leading-5 text-paper/85">
                {stage.input} <span className="text-muted">→</span> {stage.output}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted">{stage.note}</p>
              <p className="mt-auto pt-2 font-mono text-[9.5px] leading-4 text-muted/85">
                <span className="text-code">$</span> {stage.command}
              </p>
            </article>
          ))}
        </div>

        <div
          className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-2.5 font-mono text-[10.5px] leading-5 text-muted"
          data-testid="overview-calc-facts"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-rodata">
            <CircleDot className="h-3 w-3" aria-hidden="true" />
            输出 ELF · calc
          </span>
          <span>
            {calc.artifact.size} B · {output.isEtExec ? 'ET_EXEC' : '非 ET_EXEC'} · e_entry {fmtAddr(output.entry)}（
            {output.entrySymbol?.name ?? '—'}）· {output.programHeaderCount} 个程序头（{output.loadSegments.length} 个 PT_LOAD）· 运行退出码{' '}
            {calcRun}
          </span>
          {rwSegment && (
            <span>
              RW PT_LOAD：vaddr {fmtAddr(rwSegment.vaddr)} · filesz {hexPad(rwSegment.filesz)} · memsz{' '}
              {hexPad(rwSegment.memsz)}（.bss {hexPad(rwSegment.memsz - rwSegment.filesz)} 仅内存清零）
            </span>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="overview-read">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            链接器读什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            <li>
              <span className="text-paper/90">·</span> 输入 <span className="font-mono text-paper/85">.o</span> 的节头与节内容：
              <span className="font-mono text-paper/85">.text</span> / <span className="font-mono text-paper/85">.rodata</span> /{' '}
              <span className="font-mono text-paper/85">.data</span> / <span className="font-mono text-paper/85">.bss</span> 以及对齐信息。
            </li>
            <li>
              <span className="text-paper/90">·</span> 输入 <span className="font-mono text-paper/85">.symtab</span>：哪些符号已定义、哪些只是未定义引用、绑定是 GLOBAL 还是 WEAK。
            </li>
            <li>
              <span className="text-paper/90">·</span> 输入 <span className="font-mono text-paper/85">.rela.*</span>：每条重定位的偏移、类型、符号与加数（如 <span className="font-mono text-paper/85">R_X86_64_PLT32 main − 0x4</span>）。
            </li>
            <li>
              <span className="text-paper/90">·</span> 归档 <span className="font-mono text-paper/85">.a</span> 的成员索引与成员对象；命令行顺序决定何时扫描、抽哪些成员。
            </li>
          </ul>
        </article>
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="overview-write">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            链接器写什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            <li>
              <span className="text-paper/90">·</span> 合并后的输出节：<span className="font-mono text-paper/85">.text</span> /{' '}
              <span className="font-mono text-paper/85">.rodata</span> / <span className="font-mono text-paper/85">.data</span> /{' '}
              <span className="font-mono text-paper/85">.bss</span>，以及每个输入节的贡献偏移。
            </li>
            <li>
              <span className="text-paper/90">·</span> 已解析的符号表 <span className="font-mono text-paper/85">.symtab</span>：每个符号的最终地址、所属节与大小。
            </li>
            <li>
              <span className="text-paper/90">·</span> 回填后的机器码与数据字节：重定位位置不再是 0，而是按公式写入的小端补丁。
            </li>
            <li>
              <span className="text-paper/90">·</span> <span className="font-mono text-paper/85">e_entry</span> 与程序头（如 <span className="font-mono text-paper/85">PT_LOAD</span>）；基址、段与权限由链接脚本决定（第 5 章），装载由内核 / <span className="font-mono text-paper/85">ld.so</span> 接手（第 6 章）。
            </li>
          </ul>
        </article>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            输出 ELF 里的落点
            <span className="ml-2 text-[11.5px] font-normal text-muted">
              以真实 calc 为例：节头、符号表与 calc.map 读取
            </span>
          </h3>
          <span className="font-mono text-[10px] text-muted">
            教学布局：{matchedSymbols.length} 个符号地址一致 · {shiftedSymbols.map((row) => row.name).join(' / ')} 相差{' '}
            {fmtDelta(shiftedSymbols[0]?.delta ?? 0n)}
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
                  <span className={`font-mono text-[12px] font-semibold ${TONE_TEXT[item.tone]}`}>{item.section}</span>
                </span>
                <span className={`rounded-md border px-2 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[item.tone]}`}>
                  {item.size}
                </span>
              </div>
              <p className="mt-1.5 break-words font-mono text-[10.5px] leading-5 text-paper/85">{item.detail}</p>
              <p className="mt-1 text-[11.5px] leading-5 text-muted">{item.note}</p>
            </article>
          ))}
        </div>
        <p className="mt-3 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-2.5 text-[12px] leading-6 text-muted">
          把这张地图和 02 走查连起来看：<span className="font-mono text-paper/85">.text</span> 接收各输入对象的代码，
          <span className="font-mono text-paper/85">.rodata</span> 放只读常量，<span className="font-mono text-paper/85">.data</span> 放已初始化变量，
          <span className="font-mono text-paper/85">.bss</span> 只占内存大小；<span className="font-mono text-paper/85">.rela.*</span> 在链接过程中被逐条应用，最终输出可执行 ELF。
          <Link
            to="/ch/02?artifact=calc%2Fmain.o"
            className="ml-2 font-medium text-rodata hover:underline"
          >
            查看 main.o 的 .rela.text →
          </Link>
        </p>
      </div>
    </section>
  );
}
