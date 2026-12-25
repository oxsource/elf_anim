import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { FormulaBox, StepControls, ValueTile } from '../../components/WalkthroughUi';
import { hexPad } from '../../lib/format';
import {
  buildCalcOutputFacts,
  compareLayoutSections,
  compareLayoutSymbols,
  type ArchiveMode,
} from './linkFacts';
import type {
  ArchiveLinkResult,
  PatchResult,
  RealPatchCheck,
  TeachingLayout,
} from './linkerModel';
import type { CalcLinkData } from './useCalcLinkData';

export type LinkWalkthroughSyncTarget = {
  archiveMode?: ArchiveMode;
  patchKey?: string | null;
};

const STEPS = ['输入', '归档', '符号', '合并', '补丁', '输出'];

const fmtAddr = (value: bigint) => hexPad(value, 8);
const fmtSigned = (value: bigint) => (value < 0n ? `−0x${(-value).toString(16)}` : `0x${value.toString(16)}`);
const fmtDelta = (value: bigint) =>
  value === 0n ? '0x0' : `${value > 0n ? '+' : '−'}0x${(value > 0n ? value : -value).toString(16)}`;

export function LinkWalkthrough({
  data,
  okLink,
  layout,
  patches,
  realChecks,
  onSync,
}: {
  data: CalcLinkData;
  okLink: ArchiveLinkResult;
  layout: TeachingLayout;
  patches: PatchResult[];
  realChecks: RealPatchCheck[];
  onSync: (target: LinkWalkthroughSyncTarget) => void;
}) {
  const [step, setStep] = useState(0);
  const calc = data.finals.calc;
  const output = useMemo(() => buildCalcOutputFacts(calc.elf), [calc.elf]);
  const sectionRows = useMemo(() => compareLayoutSections(layout, calc.elf), [layout, calc.elf]);
  const symbolRows = useMemo(() => compareLayoutSymbols(layout, calc.elf), [layout, calc.elf]);
  const sectionByName = (name: string) => sectionRows.find((row) => row.name === name);
  const textRow = sectionByName('.text');
  const rodataRow = sectionByName('.rodata');
  const dataRow = sectionByName('.data');
  const bssRow = sectionByName('.bss');
  const shiftedSymbols = symbolRows.filter((row) => row.delta !== undefined && row.delta !== 0n);
  const matchedSymbols = symbolRows.filter((row) => row.delta === 0n);
  const dataDelta = dataRow?.delta ?? 0n;

  const startMainPatch = patches.find((patch) => patch.objectId === 'start.o' && patch.symbol === 'main');
  const accumulatorPatch = patches.find((patch) => patch.symbol === 'calc_accumulator');
  const namesPatch = patches.find((patch) => patch.symbol === 'names');
  const rodataPatches = patches.filter((patch) => patch.type === 'R_X86_64_64');
  const accumulatorCheck = realChecks.find((check) => check.patchKey === accumulatorPatch?.key);
  const realVerified = realChecks.filter((check) => check.matchesReal).length;
  const teachingMatches = realChecks.filter((check) => check.matchesTeaching).length;
  const badOrder = data.scenarios.bad_order;
  const duplicate = data.scenarios.duplicate_strong;
  const calcRun = calc.artifact.run?.exitCode;
  const calcWhole = data.finals.calcWhole;
  const rwSegment = output.loadSegments.find((segment) => (segment.flags & 2) !== 0);
  const sym = (name: string) => output.symbols[name];
  const extracted = okLink.extracted.map((entry) => entry.memberId).join('、') || '无';
  const skipped = okLink.skipped.map((entry) => entry.memberId).join('、') || '无';

  const changeStep = (next: number) => {
    const clamped = Math.max(0, Math.min(STEPS.length - 1, next));
    setStep(clamped);
    if (clamped === 4) {
      onSync({
        archiveMode: 'ok',
        patchKey: accumulatorPatch?.key ?? startMainPatch?.key ?? null,
      });
    } else {
      onSync({ archiveMode: 'ok' });
    }
  };

  let title = '';
  let description = '';
  let tiles: ReactNode = null;
  let bottom: ReactNode = null;

  if (step === 0) {
    title = '先看输入：谁定义了什么、还缺什么';
    description =
      '静态链接的输入是多个 .o 与归档 .a。按正确顺序 start.o main.o add.o -lcalc：start.o 定义 _start、引用 main；main.o 定义 main，引用 calc_add 与 calc_mul；add.o 提供 calc_add。calc 不依赖 libc，入口是 _start。';
    tiles = (
      <>
        <ValueTile
          label="start.o"
          value="定义 _start · 引用 main"
          hint="start.S → start.o · ET_REL · 输入 .text / .symtab"
          tone="code"
          testId="walkthrough-input-start"
        />
        <ValueTile
          label="main.o"
          value="定义 main · 引用 calc_add / calc_mul"
          hint="main.c → main.o · ET_REL · 还引用 .rodata 与 .data"
          tone="code"
          testId="walkthrough-input-main"
        />
        <ValueTile
          label="add.o"
          value="定义 calc_add · 引用 —"
          hint="add.c → add.o · ET_REL · 提供 calc_add(40, 2) 的实现"
          tone="code"
          testId="walkthrough-input-add"
        />
        <ValueTile
          label="libcalc.a"
          value="成员 mul.o + log.o"
          hint="mul.o 定义 calc_mul · log.o 定义 calc_log_tag / calc_checksum"
          tone="data"
          testId="walkthrough-input-archive"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="link-step-formula">
        链接器只关心全局 / 弱符号：定义进 <span className="text-paper">.symtab</span>，未定义引用也记录在{' '}
        <span className="text-paper">.symtab</span>；节内容来自输入 .o 的 <span className="text-paper">.text / .rodata / .data / .bss</span>，待修补位置记录在{' '}
        <span className="text-paper">.rela.*</span>。下一步看归档如何被扫描。
      </FormulaBox>
    );
  } else if (step === 1) {
    title = '归档按需抽取：只拿此刻需要的成员';
    description =
      '-lcalc 在 add.o 之后被扫描；此时 calc_mul 仍未定义，归档中的 mul.o 定义了它，因此被抽取；log.o 的符号当前无人引用，被跳过。归档只在命令行上被遇到时扫描，所以若把 -lcalc 放到最前面，后面才出现的 calc_mul 引用就再也找不到定义。';
    tiles = (
      <>
        <ValueTile
          label="正确顺序"
          value={`抽取 ${extracted} · 跳过 ${skipped}`}
          hint="calc.map：libcalc.a(mul.o) ← main.o (calc_mul)"
          tone="rodata"
          testId="walkthrough-archive-ok"
        />
        <ValueTile
          label="错误顺序"
          value={`真实 ld 退出码 ${badOrder?.exitCode ?? 1}`}
          hint="undefined reference to calc_mul；在 03 可切到错误顺序查看完整 stderr"
          tone="data"
          testId="walkthrough-archive-bad"
        />
        <ValueTile
          label="--whole-archive"
          value="mul.o + log.o 全部抽取"
          hint={`输出 calc_whole（${calcWhole.artifact.size} B），包含 calc_checksum / calc_log_tag`}
          testId="walkthrough-archive-whole"
        />
        <ValueTile
          label="真实归档"
          value="libcalc.a · 成员 2 个"
          hint="mul.o (calc_mul) · log.o (calc_log_tag, calc_checksum)"
          testId="walkthrough-archive-members"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="link-step-formula">
        calc.map 的 Archive member included 区块记录：<span className="text-paper">calc/libcalc.a(mul.o)</span> 下一行{' '}
        <span className="text-paper">calc/main.o (calc_mul)</span>；被抽取的 mul.o 随后进入输出 .text（+0x7a）。错误顺序的真实 stderr 是{' '}
        <span className="text-paper">undefined reference to `calc_mul&apos;</span>（退出码 {badOrder?.exitCode ?? 1}）。
      </FormulaBox>
    );
  } else if (step === 2) {
    title = '符号决议：每个符号只有一个胜者';
    description =
      '归档抽取结束后，链接器给每个符号确定唯一胜者：强定义覆盖弱定义，两个强定义报错。主实验 calc 的符号全部是强定义；输出的 .symtab 保留解析后的符号地址，例如 _start、main、calc_add、calc_mul、names、calc_accumulator。';
    tiles = (
      <>
        <ValueTile
          label="calc_weak"
          value="calc_pick = WEAK"
          hint={`weak.o 返回 11；只有弱定义时保留 WEAK 绑定，退出码 ${data.finals.calcWeak.artifact.run?.exitCode}`}
          tone="bss"
          testId="walkthrough-symbol-weak"
        />
        <ValueTile
          label="calc_strong"
          value="calc_pick = GLOBAL（strong.o）"
          hint={`强定义覆盖 weak.o；最终符号变 GLOBAL，退出码 ${data.finals.calcStrong.artifact.run?.exitCode}`}
          tone="code"
          testId="walkthrough-symbol-strong"
        />
        <ValueTile
          label="duplicate_strong"
          value={`真实 ld 退出码 ${duplicate?.exitCode ?? 1}`}
          hint="multiple definition of calc_pick（strong.o 与 strong2.o）；不产生输出文件"
          tone="data"
          testId="walkthrough-symbol-duplicate"
        />
        <ValueTile
          label="输出 calc 符号"
          value="_start · main · calc_add · calc_mul"
          hint={`names @ ${fmtAddr(sym('names')?.value ?? 0n)} · calc_accumulator @ ${fmtAddr(sym('calc_accumulator')?.value ?? 0n)}（来自真实 .symtab）`}
          testId="walkthrough-symbol-output"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="link-step-formula">
        强 / 弱符号实验在 04 可切换 weak_only / override / duplicate 三种情景；主实验 calc 的输出 .symtab{' '}
        <span className="text-paper">{hexPad(output.sections.symtab?.size ?? 0n)}</span>，包含{' '}
        <span className="text-paper">_start = {fmtAddr(sym('_start')?.value ?? 0n)}</span>、
        <span className="text-paper">main = {fmtAddr(sym('main')?.value ?? 0n)}</span>、
        <span className="text-paper">calc_add = {fmtAddr(sym('calc_add')?.value ?? 0n)}</span>、
        <span className="text-paper">calc_mul = {fmtAddr(sym('calc_mul')?.value ?? 0n)}</span>、
        <span className="text-paper">names = {fmtAddr(sym('names')?.value ?? 0n)}</span>、
        <span className="text-paper">calc_accumulator = {fmtAddr(sym('calc_accumulator')?.value ?? 0n)}</span>。
      </FormulaBox>
    );
  } else if (step === 3) {
    title = '合并输入节：同名节按顺序拼进输出节';
    description =
      '符号确定后，链接器把各输入 .o 的同名节按顺序拼进输出节，并分配地址。真实 calc.map 显示 .text 从 0x401000 开始：start.o +0x0、main.o +0xf、add.o +0x62、libcalc.a(mul.o) +0x7a，总大小 0xaf（175 B）。';
    tiles = (
      <>
        <ValueTile
          label=".text"
          value={`${fmtAddr(textRow?.realAddr ?? 0n)} · ${hexPad(textRow?.realSize ?? 0n)}`}
          hint="start.o +0x0 · main.o +0xf · add.o +0x62 · mul.o +0x7a（来自 calc.map）"
          tone="code"
          testId="walkthrough-layout-text"
        />
        <ValueTile
          label=".rodata"
          value={`${fmtAddr(rodataRow?.realAddr ?? 0n)} · ${hexPad(rodataRow?.realSize ?? 0n)}`}
          hint='main.o 的 3 个字符串 "zero" / "one" / "two"；基址与教学布局相同'
          tone="rodata"
          testId="walkthrough-layout-rodata"
        />
        <ValueTile
          label=".data"
          value={`真实 ${fmtAddr(dataRow?.realAddr ?? 0n)} · ${hexPad(dataRow?.realSize ?? 0n)}`}
          hint={`教学布局 ${fmtAddr(dataRow?.teachingBase ?? 0n)} · 相差 ${fmtDelta(dataDelta)}；真实 GNU ld 的对齐结果`}
          tone="data"
          testId="walkthrough-layout-data"
        />
        <ValueTile
          label=".bss"
          value={`真实 ${fmtAddr(bssRow?.realAddr ?? 0n)} · ${hexPad(bssRow?.realSize ?? 0n)}`}
          hint={`教学布局 ${fmtAddr(bssRow?.teachingBase ?? 0n)} · 相差 ${fmtDelta(bssRow?.delta ?? 0n)}；SHT_NOBITS 只在内存中占大小`}
          tone="bss"
          testId="walkthrough-layout-bss"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="link-step-formula">
        教学模拟把基址固定为 .text 0x401000 / .rodata 0x402000 / .data 0x403000；真实 GNU ld 的 .data 是{' '}
        <span className="text-paper">{fmtAddr(dataRow?.realAddr ?? 0n)}</span>（比教学布局 {fmtDelta(dataDelta)}，.bss 同理），这是链接脚本 / 页对齐规则的结果。
        <span className="text-paper">{matchedSymbols.map((row) => row.name).join(' / ')}</span> 共 {matchedSymbols.length} 个函数地址在两边完全一致；
        <span className="text-paper">{shiftedSymbols.map((row) => row.name).join(' / ')}</span> 相差 {fmtDelta(dataDelta)}。
      </FormulaBox>
    );
  } else if (step === 4) {
    title = '应用重定位：把 .o 里的 0 改写成真实字节';
    description =
      '最后链接器逐条处理 .rela.text / .rela.data：按重定位类型把 S + A − P（PC32 / PLT32）或 S + A（R_X86_64_64）写入目标字节。start.o 的 call main 是 R_X86_64_PLT32 main − 0x4：P = 0x401001、S = 0x40100f、A = −4 → 0xa → 小端字节 0a 00 00 00，与真实 calc 文件一致。';
    tiles = (
      <>
        <ValueTile
          label="start.o · PLT32 main"
          value={startMainPatch?.hex ?? '—'}
          hint={`P ${fmtAddr(startMainPatch?.place ?? 0n)} · S ${fmtAddr(startMainPatch?.symbolAddress ?? 0n)} · A ${fmtSigned(startMainPatch?.addend ?? 0n)} · 教学与真实一致`}
          tone="code"
          testId="walkthrough-patch-start"
        />
        <ValueTile
          label="main.o · PC32 calc_accumulator"
          value={`教学 ${accumulatorPatch?.hex ?? '—'} / 真实 ${accumulatorCheck?.realHex ?? '—'}`}
          hint={`P ${fmtAddr(accumulatorPatch?.place ?? 0n)} · S 教学 ${fmtAddr(accumulatorPatch?.symbolAddress ?? 0n)} / 真实 ${fmtAddr(accumulatorCheck?.realSymbolAddress ?? 0n)} · 相差 ${fmtDelta(accumulatorCheck?.deltaFromTeaching ?? dataDelta)}`}
          tone="data"
          testId="walkthrough-patch-accumulator"
        />
        <ValueTile
          label="main.o · R_X86_64_64 .rodata"
          value={`${rodataPatches.length} 条 · 加数 0x0 / 0x5 / 0x9`}
          hint="写进 .data 的 names[3] 指针（8 B each）；教学与真实字节一致"
          tone="rodata"
          testId="walkthrough-patch-rodata"
        />
        <ValueTile
          label="校验结果"
          value={`${realVerified} / ${realChecks.length} 真实字节一致`}
          hint={`教学布局 ${teachingMatches} / ${realChecks.length} 一致；两条引用 .data 的 PC32 相差 ${fmtDelta(dataDelta)}`}
          tone="rodata"
          testId="walkthrough-patch-check"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="link-step-formula">
        {patches.length} 条可写重定位：.rela.text 5 条（3 条 PLT32 + 2 条 PC32）与 .rela.data 3 条（R_X86_64_64）；按真实地址 + 同一公式计算，
        <span className="text-paper">{realVerified} / {realChecks.length}</span> 等于 calc 中的真实字节。教学布局只有 .data 基址差 {fmtDelta(dataDelta)}，因此两条引用 .data 的 PC32 字节不同（{namesPatch ? 'names、' : ''}calc_accumulator），其余 {teachingMatches} 条一致。
      </FormulaBox>
    );
  } else {
    title = '输出 ELF 与运行：calc 已可执行';
    description =
      '补丁写完，输出 calc：ET_EXEC、入口 _start 0x401000、4 个 PT_LOAD；代码与只读数据从 0x401000 / 0x402000 开始，可写数据从 0x403010 开始，.bss 的 8 B 只在内存中清零。运行退出码 126，正好是 calc_add(40, 2) = 42、calc_mul(42, 3) = 126 的结果。';
    tiles = (
      <>
        <ValueTile
          label="输出文件"
          value={`calc · ${calc.artifact.size} B · ET_EXEC`}
          hint={`e_entry ${fmtAddr(output.entry)}（${output.entrySymbol?.name ?? '—'}）· ${output.programHeaderCount} 个程序头`}
          tone="code"
          testId="walkthrough-output-file"
        />
        <ValueTile
          label="输出节"
          value={`.text ${fmtAddr(output.sections.text?.addr ?? 0n)}/${hexPad(output.sections.text?.size ?? 0n)}`}
          hint={`.rodata ${fmtAddr(output.sections.rodata?.addr ?? 0n)}/${hexPad(output.sections.rodata?.size ?? 0n)} · .data ${fmtAddr(output.sections.data?.addr ?? 0n)}/${hexPad(output.sections.data?.size ?? 0n)} · .bss ${fmtAddr(output.sections.bss?.addr ?? 0n)}/${hexPad(output.sections.bss?.size ?? 0n)}`}
          testId="walkthrough-output-sections"
        />
        <ValueTile
          label="PT_LOAD"
          value={`${output.loadSegments.length} 个`}
          hint={`RW 段 vaddr ${fmtAddr(rwSegment?.vaddr ?? 0n)} · filesz ${hexPad(rwSegment?.filesz ?? 0n)} · memsz ${hexPad(rwSegment?.memsz ?? 0n)}（.bss ${hexPad((rwSegment?.memsz ?? 0n) - (rwSegment?.filesz ?? 0n))} 仅内存清零）`}
          testId="walkthrough-output-segments"
        />
        <ValueTile
          label="运行结果"
          value={`退出码 ${calcRun}`}
          hint="calc_add(40, 2) = 42 → calc_mul(42, 3) = 126"
          tone="rodata"
          testId="walkthrough-output-run"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="link-step-formula">
        输出 ELF 的基址、段与权限由链接脚本决定（第 5 章展开）；装载器如何按 PT_LOAD 建立进程镜像在第 6 章。到这里静态链接的链条闭合：输入 .o + .a → 符号决议 → 合并节 → 应用重定位 → 可执行{' '}
        <span className="text-paper">calc</span>。
      </FormulaBox>
    );
  }

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="逐行走查：从多个 .o 与 .a 到可执行 calc"
      data-testid="link-walkthrough"
    >
      <SectionHeading
        eyebrow="02 · 逐行走查"
        title="跟着 calc 走一遍：从多个 .o 与 .a 到可执行 ELF"
        description="以真实 calc 家族为例：按命令行顺序读取对象与归档、抽取 mul.o、完成符号决议、合并输入节并分配地址、按 S + A − P 回填 8 条重定位，最后得到可运行的 calc。每一步的数值都来自真实 .o / libcalc.a / calc.map / calc，并会同步 03 与 06 的实验区。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            calc · GNU ld {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42'}
          </span>
        }
      />

      <div
        className="mt-5 min-h-[820px] rounded-2xl border border-line/80 bg-ink/50 p-4 sm:min-h-[620px] sm:p-5 md:min-h-[540px] xl:min-h-[460px]"
        data-testid="link-walkthrough-step"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[10px] text-code">
            第 {step + 1} / {STEPS.length} 步
          </span>
          <h3 className="text-[15px] font-semibold text-paper">{title}</h3>
        </div>
        <p className="mt-2 min-h-[48px] text-[12.5px] leading-6 text-muted">{description}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{tiles}</div>
        <div className="mt-3">{bottom}</div>
        <StepControls steps={STEPS} step={step} onChange={changeStep} ariaLabel="静态链接走查步骤" />
      </div>

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted"
        data-testid="link-walkthrough-note"
      >
        <span className="font-mono text-[10.5px] font-semibold text-rodata">怎么和下面的实验区配合看？</span>{' '}
        <span className="font-mono text-paper/85">03–06</span> 是四个可自由操作的实验区；本走查步骤会同步{' '}
        <span className="font-mono text-paper/85">03</span> 归档情景（切回正确顺序）与{' '}
        <span className="font-mono text-paper/85">06</span> 补丁选中行（第 5 步选中 <span className="font-mono text-paper/85">calc_accumulator</span>{' '}
        补丁，查看教学与真实字节的 +0x10 差异）。强 / 弱符号实验在 <span className="font-mono text-paper/85">04</span> 独立切换。
      </div>
    </section>
  );
}
