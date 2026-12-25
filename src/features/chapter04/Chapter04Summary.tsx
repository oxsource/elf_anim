import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { buildCalcOutputFacts, compareLayoutSections, compareLayoutSymbols } from './linkFacts';
import type { PatchResult, RealPatchCheck, TeachingLayout } from './linkerModel';
import type { CalcLinkData } from './useCalcLinkData';

const fmtAddr = (value: bigint) => hexPad(value, 8);
const fmtDelta = (value: bigint) =>
  value === 0n ? '0x0' : `${value > 0n ? '+' : '−'}0x${(value > 0n ? value : -value).toString(16)}`;

const CHECKLIST = [
  {
    question: '归档为什么看顺序？',
    answer:
      '归档只在命令行上被遇到时扫描，而且只抽出能解决当前未定义符号的成员。start.o / main.o / add.o 之后的 -lcalc 抽出 mul.o 满足 calc_mul；把 -lcalc 放在最前面，后面才出现的 calc_mul 引用就找不到定义（真实 ld：undefined reference）。--whole-archive 则强制抽出全部成员。',
  },
  {
    question: '强 / 弱符号怎么选？',
    answer:
      '强定义覆盖弱定义（calc_strong 中 strong.o 覆盖 weak.o，最终符号变 GLOBAL，退出码 22）；只有弱定义时保留 WEAK（calc_weak，退出码 11）；两个强定义直接报 multiple definition（duplicate_strong），未解析引用同样让链接失败。',
  },
  {
    question: '重定位怎么写字节？',
    answer:
      'R_X86_64_PC32 / PLT32 写入 S + A − P，R_X86_64_64 写入 S + A，按小端写 4 / 8 字节。calc 中 8 条可写重定位按真实地址计算 8 / 8 等于文件字节；教学布局只有 .data 基址差 +0x10，两条引用 .data 的 PC32 相差 +0x10，其余 6 条一致。',
  },
];

export function Chapter04Summary({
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
  const sectionRows = useMemo(() => compareLayoutSections(layout, calc.elf), [layout, calc.elf]);
  const symbolRows = useMemo(() => compareLayoutSymbols(layout, calc.elf), [layout, calc.elf]);
  const dataRow = sectionRows.find((row) => row.name === '.data');
  const shiftedSymbols = symbolRows.filter((row) => row.delta !== undefined && row.delta !== 0n);
  const matchedSymbols = symbolRows.filter((row) => row.delta === 0n);
  const realVerified = realChecks.filter((check) => check.matchesReal).length;
  const teachingMatches = realChecks.filter((check) => check.matchesTeaching).length;
  const startMain = patches.find((patch) => patch.objectId === 'start.o' && patch.symbol === 'main');
  const accumulator = patches.find((patch) => patch.symbol === 'calc_accumulator');
  const accumulatorCheck = realChecks.find((check) => check.patchKey === accumulator?.key);
  const calcRun = calc.artifact.run?.exitCode;
  const sym = (name: string) => output.symbols[name];
  const dataDelta = dataRow?.delta ?? 0n;
  const rwSegment = output.loadSegments.find((segment) => (segment.flags & 2) !== 0);
  const textSymbols = ['_start', 'main', 'calc_add', 'calc_mul']
    .map((name) => {
      const symbol = sym(name);
      return symbol ? `${name} @ ${fmtAddr(symbol.value)}（${symbol.size} B）` : name;
    })
    .join(' · ');

  const chain = [
    {
      tag: 'INPUTS · 输入与归档',
      tone: 'text-code',
      title: '多个 .o 与 .a：按顺序读取，按需抽取',
      body: '链接器按命令行顺序读取输入对象；遇到 libcalc.a 时只抽出能解决当前未定义符号的成员。命令行顺序错了，归档被提前扫过就再也回不来。',
      facts: [
        `正确顺序：start.o main.o add.o -lcalc → 抽取 mul.o（满足 main.o 对 calc_mul 的引用），跳过 log.o`,
        '错误顺序：-lcalc 在最前 → 真实 ld 退出码 1，undefined reference to calc_mul',
        `--whole-archive → mul.o + log.o 全抽，真实 calc_whole ${data.finals.calcWhole.artifact.size} B`,
      ],
    },
    {
      tag: 'RESOLVE & LAYOUT · 决议与布局',
      tone: 'text-data',
      title: '符号决议 + 合并输入节：每个名字与字节都有位置',
      body: '强定义覆盖弱定义，两个强定义报错；符号确定后，同名输入节按顺序拼进输出节并分配地址。教学布局固定基址，真实 GNU ld 的 .data / .bss 比教学布局高 +0x10。',
      facts: [
        `calc_weak：calc_pick = WEAK，退出码 ${data.finals.calcWeak.artifact.run?.exitCode} · calc_strong：GLOBAL（strong.o），退出码 ${data.finals.calcStrong.artifact.run?.exitCode}`,
        `真实输出节：.text ${fmtAddr(output.sections.text?.addr ?? 0n)}/${hexPad(output.sections.text?.size ?? 0n)} · .rodata ${fmtAddr(output.sections.rodata?.addr ?? 0n)}/${hexPad(output.sections.rodata?.size ?? 0n)} · .data ${fmtAddr(output.sections.data?.addr ?? 0n)}/${hexPad(output.sections.data?.size ?? 0n)} · .bss ${fmtAddr(output.sections.bss?.addr ?? 0n)}/${hexPad(output.sections.bss?.size ?? 0n)}`,
        `${matchedSymbols.length} 个函数地址教学 / 真实一致（${matchedSymbols.map((row) => row.name).join(' / ')}）；${shiftedSymbols.map((row) => row.name).join(' / ')} 相差 ${fmtDelta(dataDelta)}`,
      ],
    },
    {
      tag: 'PATCH & OUTPUT · 重定位与输出',
      tone: 'text-rodata',
      title: '应用 8 条重定位，写出可执行 calc',
      body: '按重定位类型把 S + A − P（PC32 / PLT32）或 S + A（R_X86_64_64）写入小端字节；补丁写完后，输出 ELF 的节、符号、入口与程序头全部就位。',
      facts: [
        `${patches.length} 条可写重定位（.rela.text 5 + .rela.data 3）· 真实字节校验 ${realVerified} / ${realChecks.length} · 教学布局 ${teachingMatches} / ${realChecks.length}`,
        `start.o PLT32 main − 4 → ${startMain?.hex ?? '—'}（P ${fmtAddr(startMain?.place ?? 0n)} · S ${fmtAddr(startMain?.symbolAddress ?? 0n)}）`,
        `main.o PC32 calc_accumulator：教学 ${accumulator?.hex ?? '—'} / 真实 ${accumulatorCheck?.realHex ?? '—'}（相差 ${fmtDelta(accumulatorCheck?.deltaFromTeaching ?? dataDelta)}）`,
        `calc ${calc.artifact.size} B · ET_EXEC · e_entry ${fmtAddr(output.entry)}（${output.entrySymbol?.name ?? '—'}）· ${output.loadSegments.length} 个 PT_LOAD · 退出码 ${calcRun}`,
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：多个 .o 与 .a 如何合成 calc"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="08 · Wrap-up"
        title="小结：多个 .o 与 .a 如何合成 calc"
        description="静态链接把输入对象、符号与重定位组织成一个可执行 ELF：先决定用哪些输入、每个符号由谁提供，再合并同名节并分配地址，最后回填字节。把这条链和真实 calc 的落点放在一起看，就知道链接脚本接下来还要决定什么。"
        right={
          <span className="mono-chip">
            <Layers className="h-3 w-3" aria-hidden="true" />
            .o + .a → calc
          </span>
        }
      />

      <div className="mt-5 grid gap-3 lg:grid-cols-3" data-testid="summary-chain">
        {chain.map((item) => (
          <article key={item.tag} className="flex flex-col rounded-2xl border border-line/80 bg-ink/45 p-4">
            <span className={`font-mono text-[10px] font-semibold tracking-wider ${item.tone}`}>
              {item.tag}
            </span>
            <h3 className="mt-2 text-[14px] font-semibold text-paper">{item.title}</h3>
            <p className="mt-2 text-[12px] leading-6 text-muted">{item.body}</p>
            <ul className="mt-2.5 space-y-1 font-mono text-[10.5px] leading-5 text-paper/85">
              {item.facts.map((fact) => (
                <li key={fact} className="flex gap-1.5">
                  <span className="text-code">·</span>
                  <span className="min-w-0 break-words">{fact}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="summary-placement">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            输出 ELF 里的落点
            <span className="ml-2 text-[11.5px] font-normal text-muted">真实 calc 的节、符号与程序头</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">
            ET_EXEC · e_entry {fmtAddr(output.entry)} · {output.programHeaderCount} 个程序头
          </span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2">
          <div className="rounded-xl border border-code/25 bg-code/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-code">.text · 函数代码</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              {fmtAddr(output.sections.text?.addr ?? 0n)} · {hexPad(output.sections.text?.size ?? 0n)}（{String(output.sections.text?.size ?? 0n)} B）· {textSymbols}
            </p>
          </div>
          <div className="rounded-xl border border-rodata/25 bg-rodata/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-rodata">.rodata · 只读数据</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              {fmtAddr(output.sections.rodata?.addr ?? 0n)} · {hexPad(output.sections.rodata?.size ?? 0n)}（{String(output.sections.rodata?.size ?? 0n)} B）· "zero" / "one" / "two"；3 条 R_X86_64_64 的加数为 0x0 / 0x5 / 0x9
            </p>
          </div>
          <div className="rounded-xl border border-data/25 bg-data/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-data">.data · 已初始化数据</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              {fmtAddr(output.sections.data?.addr ?? 0n)} · {hexPad(output.sections.data?.size ?? 0n)}（{String(output.sections.data?.size ?? 0n)} B）· names @ {fmtAddr(sym('names')?.value ?? 0n)}（3 个指针）；真实比教学布局 {fmtAddr(dataRow?.teachingBase ?? 0n)} {fmtDelta(dataDelta)}
            </p>
          </div>
          <div className="rounded-xl border border-dashed border-bss/45 bg-bss/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-bss">.bss · 未初始化 / 零初值</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              {fmtAddr(output.sections.bss?.addr ?? 0n)} · {hexPad(output.sections.bss?.size ?? 0n)}（{String(output.sections.bss?.size ?? 0n)} B，NOBITS）· calc_accumulator @ {fmtAddr(sym('calc_accumulator')?.value ?? 0n)}（{String(sym('calc_accumulator')?.size ?? 0n)} B）+ 对齐；PT_LOAD filesz {hexPad(rwSegment?.filesz ?? 0n)} / memsz {hexPad(rwSegment?.memsz ?? 0n)}
            </p>
          </div>
          <div className="rounded-xl border border-line/75 bg-ink/45 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-paper/90">.symtab + .strtab · 解析后的符号</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              .symtab {hexPad(output.sections.symtab?.size ?? 0n)}（{String(output.sections.symtab?.size ?? 0n)} B）· 包含 _start / main / calc_add / calc_mul / names / calc_accumulator 等；最终地址与所属节已确定
            </p>
          </div>
          <div className="rounded-xl border border-dyn/25 bg-dyn/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-dyn">.rela.* · 输入 8 条，链接后已应用</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              5 条 .rela.text + 3 条 .rela.data；真实 calc 字节校验 {realVerified} / {realChecks.length} 通过，教学布局 {teachingMatches} / {realChecks.length} 一致；输出 calc 不再含 .rela.* 节
            </p>
          </div>
        </div>
        <p className="mt-2.5 text-[12px] leading-6 text-muted">
          <span className="font-mono text-paper/85">PT_LOAD</span> 共 {output.loadSegments.length} 个，入口 <span className="font-mono text-paper/85">e_entry {fmtAddr(output.entry)}</span>（<span className="font-mono text-paper/85">{output.entrySymbol?.name ?? '—'}</span>）；RW 段把 .data（filesz {hexPad(rwSegment?.filesz ?? 0n)}）与 .bss（memsz 多出的 {hexPad((rwSegment?.memsz ?? 0n) - (rwSegment?.filesz ?? 0n))}）合在一起，装载时清零 .bss（第 6 章）。
        </p>
      </div>

      <div className="mt-4 grid gap-2 rounded-2xl border border-line/80 bg-ink/50 p-4 sm:grid-cols-3" data-testid="summary-checklist">
        {CHECKLIST.map((item) => (
          <div key={item.question} className="rounded-xl border border-line/70 bg-ink/45 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-code">{item.question}</p>
            <p className="mt-1 text-[12px] leading-5 text-muted">{item.answer}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-code/25 bg-code/5 px-4 py-3.5">
        <p className="max-w-2xl text-[12.5px] leading-6 text-paper/90">
          到这里，多个 <span className="font-mono">.o</span> 与 <span className="font-mono">.a</span> 已经合成可执行{' '}
          <span className="font-mono">calc</span>：符号有了最终地址，同名节合并成 <span className="font-mono">.text</span> /{' '}
          <span className="font-mono">.rodata</span> / <span className="font-mono">.data</span> / <span className="font-mono">.bss</span>，
          <span className="font-mono">{patches.length}</span> 条重定位全部写进真实字节。但 <span className="font-mono">calc</span> 的基址为什么是{' '}
          <span className="font-mono">0x401000</span> / <span className="font-mono">0x402000</span> / <span className="font-mono">0x403010</span>？为什么{' '}
          <span className="font-mono">.data</span> 比教学布局高 <span className="font-mono">0x10</span>？链接脚本在决定这些地址与段。下一章：链接控制脚本：谁决定地址与布局。
        </p>
        <Link
          to="/ch/05"
          data-testid="summary-to-ch05"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          下一章：链接控制脚本 · 谁决定地址与布局
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
