import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { FormulaBox, StepControls, ValueTile } from '../../components/WalkthroughUi';
import { hexPad } from '../../lib/format';
import { LayoutFlowDiagram } from './LayoutFlow';
import { PRESETS, compareSimulationWithReal, simulateLayout } from './sandboxModel';
import {
  findRealSection,
  findTinyTextRelocation,
  realLoadForSection,
  realLoadSegments,
  tinyRelocationExpression,
  tinyTextPatchHex,
} from './tinyFacts';
import type { ScriptFeatureId } from './flowModel';
import type { TinyScriptData } from './useTinyScriptData';

const STEPS = ['源码', '变量/区域', '节/对齐', '数据/.bss', 'PHDRS', '入口/丢弃'];

const STEP_FEATURE: Array<ScriptFeatureId | null> = [
  null,
  'layout-vars',
  'sections-align',
  'data-bss',
  'phdrs',
  'entry-discard',
];

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

export function LayoutWalkthrough({
  data,
  onSync,
}: {
  data: TinyScriptData;
  onSync: (feature: ScriptFeatureId | null) => void;
}) {
  const [step, setStep] = useState(0);

  const flat = data.reals.flat;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatDataLoad = realLoadForSection(flat.facts, '.data');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';

  const simulation = useMemo(
    () => simulateLayout(PRESETS.flat, data.input),
    [data.input],
  );
  const check = useMemo(
    () => compareSimulationWithReal(simulation, flat.facts),
    [simulation, flat.facts],
  );

  const changeStep = (next: number) => {
    const clamped = Math.max(0, Math.min(STEPS.length - 1, next));
    setStep(clamped);
    onSync(STEP_FEATURE[clamped]);
  };

  let title = '';
  let description = '';
  let visual: ReactNode = null;
  let tiles: ReactNode = null;
  let bottom: ReactNode = null;

  if (step === 0) {
    title = '先看源码：tiny.S 的代码与数据被汇编进 tiny.o';
    description =
      '真实源码 tiny.S 用 .section 把内容分到 .rodata / .data / .bss / .text；gcc -c 只负责汇编成 ET_REL 的 tiny.o（无程序头、sh_addr = 0）。链接脚本不参与编译。';
    visual = (
      <div
        className="rounded-xl border border-line/75 bg-ink/45 p-3"
        data-testid="walkthrough-input-visual"
      >
        <div className="grid gap-2 md:grid-cols-2">
          <div className="rounded-lg border border-line/65 bg-ink/50 p-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-code">tiny.S → tiny.o（编译）</p>
            <p className="mt-1.5 font-mono text-[11px] leading-5 text-paper/90">
              .rodata message → .data magic → .bss scratch → .text _start
            </p>
            <p className="mt-1 font-mono text-[10px] leading-5 text-muted">
              .text 0x2a · .rodata 0x10 · .data 0x8 · .bss 0x40（NOBITS）
            </p>
          </div>
          <div className="rounded-lg border border-code/25 bg-code/5 p-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-data">tiny.o + link_flat.ld → tiny_flat（链接）</p>
            <p className="mt-1.5 font-mono text-[11px] text-paper/90">
              {flat.artifact.size} B · {flatLoads.length} 个 PT_LOAD · e_entry {fmtAddr(flatText?.addr ?? 0)}
            </p>
            <p className="mt-1 font-mono text-[10px] leading-5 text-muted">
              输入重定位：
              {inputReloc ? (
                <span className="text-paper/85">
                  {tinyRelocationExpression(inputReloc)} @ {hexPad(inputReloc.offset)}
                </span>
              ) : (
                '—'
              )}
            </p>
          </div>
        </div>
        <p className="mt-2 text-[10.5px] leading-5 text-muted">
          上方 01 Overview 的“源码去向”面板可以逐行点击 tiny.S，查看每一段到节、段与地址的对应。
        </p>
      </div>
    );
    tiles = (
      <>
        <ValueTile
          label="tiny.S → tiny.o"
          value=".text 0x2a · .rodata 0x10"
          hint=".data 0x8 · .bss 0x40（NOBITS）· ET_REL 无程序头"
          tone="code"
          testId="walkthrough-input-sections"
        />
        <ValueTile
          label="输入重定位"
          value={inputReloc ? tinyRelocationExpression(inputReloc) : '—'}
          hint={inputReloc ? `@ ${hexPad(inputReloc.offset)}：lea message(%rip), %rsi 的 4 字节位移；S 由脚本决定` : '未找到 .rela.text'}
          tone="data"
          testId="walkthrough-input-reloc"
        />
        <ValueTile
          label="输出 tiny_flat"
          value={`${flat.artifact.size} B · ${flatLoads.length} 个 PT_LOAD`}
          hint={`ET_EXEC · e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start）· 与真实 readelf ${check.matched} / ${check.total} 项一致`}
          tone="rodata"
          testId="walkthrough-input-output"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        编译阶段 <span className="text-paper">tiny.S → gcc -c → tiny.o</span> 看不到链接脚本；链接阶段{' '}
        <span className="text-paper">-Wl,-T,src/tiny/link_flat.ld</span> 才决定每个节的地址、段与重定位字节。
      </FormulaBox>
    );
  } else if (step === 1) {
    title = '变量 `.` 与 MEMORY：先把地址空间划成 ROM / RAM';
    description =
      'MEMORY 声明 ROM（ORIGIN 0x400000 / LENGTH 0x2000）与 RAM（0x402000 / 0x2000）；SECTIONS 里的 `.` 是位置计数器变量，`. = 0x400000;` 指向 ROM 起点，`. = 0x402000;` 再切到 RAM 起点。';
    visual = (
      <LayoutFlowDiagram simulation={simulation} reveal={[]} testIdPrefix="walkthrough-" />
    );
    tiles = (
      <>
        <ValueTile
          label="MEMORY · ROM"
          value="ORIGIN 0x00400000 · LENGTH 0x2000"
          hint="(rx) · 后面放 .text 与 .rodata"
          tone="code"
          testId="walkthrough-memory-rom"
        />
        <ValueTile
          label="MEMORY · RAM"
          value="ORIGIN 0x00402000 · LENGTH 0x2000"
          hint="(rw) · 后面放 .data 与 .bss"
          tone="data"
          testId="walkthrough-memory-ram"
        />
        <ValueTile
          label="位置计数器变量 ."
          value=". = 0x400000 → . = 0x402000"
          hint="SECTIONS 每放置一个节，. 就向前推进；也可以显式重置"
          tone="rodata"
          testId="walkthrough-variable-dot"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        <span className="text-paper">. = 0x400000;</span> 把当前输出地址设为 ROM 起点；
        <span className="text-paper"> &gt; ROM</span> / <span className="text-paper">&gt; RAM</span>{' '}
        指定节属于哪块 MEMORY 区域，区域容量在布局阶段检查。
      </FormulaBox>
    );
  } else if (step === 2) {
    title = 'SECTIONS + ALIGN(0x1000)：.text 与 .rodata 分到两页';
    description =
      '*(.text .text.*) 把输入代码收进输出 .text，落在 0x400000；下一条 .rodata ALIGN(0x1000) 先把 . 推到下一个 0x1000 边界 0x401000，再放入 16 B 字符串。';
    visual = (
      <LayoutFlowDiagram
        simulation={simulation}
        reveal={['.text', '.rodata']}
        testIdPrefix="walkthrough-"
      />
    );
    tiles = (
      <>
        <ValueTile
          label=".text"
          value={`${fmtAddr(flatText?.addr ?? 0)} · ${hexPad(flatText?.size ?? 0)}（${flatText?.size ?? 0} B）`}
          hint={`文件偏移 ${hexPad(flatText?.offset ?? 0)} · :text → R-E LOAD[0]`}
          tone="code"
          testId="walkthrough-text"
        />
        <ValueTile
          label=".rodata"
          value={`${fmtAddr(flatRodata?.addr ?? 0)} · ${hexPad(flatRodata?.size ?? 0)}（${flatRodata?.size ?? 0} B）`}
          hint={`ALIGN(0x1000) · 文件偏移 ${hexPad(flatRodata?.offset ?? 0)} · :rodata → R-- LOAD[1]`}
          tone="rodata"
          testId="walkthrough-rodata"
        />
        <ValueTile
          label="输出 tiny_flat"
          value={`${flat.artifact.size} B · ${check.matched} / ${check.total} 项一致`}
          hint="与真实 tiny/tiny_flat readelf -S -l 逐字段对照"
          tone="data"
          testId="walkthrough-sections-output"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        <span className="text-paper">*(.text .text.*)</span> 收进输出 .text；
        <span className="text-paper">ALIGN(0x1000)</span> 把位置计数器从 .text 末尾 0x40002a 推到 0x401000；
        <span className="text-paper">.rodata</span> 因此从 0x401000 开始。
      </FormulaBox>
    );
  } else if (step === 3) {
    title = '`. = 0x402000`：.data 存初值，.bss (NOLOAD) 只占内存';
    description =
      '位置计数器重置到 RAM 0x402000：.data 把 magic = 0x1122334455667788 的 8 B 初值写进文件；.bss (NOLOAD) 的 scratch[64] 不占文件字节，但让 RW LOAD 的 memsz 增加到 0x50。';
    visual = (
      <LayoutFlowDiagram
        simulation={simulation}
        reveal={['.text', '.rodata', '.data', '.bss']}
        testIdPrefix="walkthrough-"
      />
    );
    tiles = (
      <>
        <ValueTile
          label=".data"
          value={`${fmtAddr(flatData?.addr ?? 0)} · ${hexPad(flatData?.size ?? 0)}（${flatData?.size ?? 0} B）`}
          hint={`文件偏移 ${hexPad(flatData?.offset ?? 0)} · 初值 88 77 66 55 44 33 22 11`}
          tone="data"
          testId="walkthrough-data"
        />
        <ValueTile
          label=".bss · NOBITS"
          value={`${fmtAddr(flatBss?.addr ?? 0)} · ${hexPad(flatBss?.size ?? 0)}（${flatBss?.size ?? 0} B）`}
          hint="scratch[64]：不占文件字节，装载时清零"
          tone="bss"
          testId="walkthrough-bss"
        />
        <ValueTile
          label="RW LOAD + 零填充"
          value={`filesz ${hexPad(flatDataLoad?.filesz ?? 0)} / memsz ${hexPad(flatDataLoad?.memsz ?? 0)}`}
          hint={`零填充 ${hexPad((flatDataLoad?.memsz ?? 0) - (flatDataLoad?.filesz ?? 0))}（72 B）= .bss 64 B + 8 B 对齐间隙`}
          tone="rodata"
          testId="walkthrough-rw-load"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        <span className="text-paper">.bss (NOLOAD)</span> 只记录内存大小，不占文件字节；同一输入重定位{' '}
        {inputReloc ? tinyRelocationExpression(inputReloc) : 'PC32'} 在 tiny_flat 中写入{' '}
        <span className="text-paper">{flatPatch}</span>（.rodata 在 {fmtAddr(flatRodata?.addr ?? 0)}）。
      </FormulaBox>
    );
  } else if (step === 4) {
    title = 'PHDRS：显式声明 3 个 PT_LOAD 与 R / W / X 权限';
    description =
      'text FLAGS(5) = R-E、rodata FLAGS(4) = R--、data FLAGS(6) = RW-；.text > ROM :text、.rodata > ROM :rodata、.data/.bss > RAM :data 决定每个输出节归哪个段。';
    visual = (
      <LayoutFlowDiagram simulation={simulation} testIdPrefix="walkthrough-" />
    );
    tiles = (
      <>
        <ValueTile
          label="tiny_flat · PHDRS"
          value={`${flatLoads.length} 个 PT_LOAD`}
          hint={`R-E @ ${fmtAddr(flatText?.addr ?? 0)} · R-- @ ${fmtAddr(flatRodata?.addr ?? 0)} · RW- @ ${fmtAddr(flatData?.addr ?? 0)}`}
          tone="code"
          testId="walkthrough-phdrs"
        />
        <ValueTile
          label="RW 段"
          value={`filesz ${hexPad(flatDataLoad?.filesz ?? 0)} · memsz ${hexPad(flatDataLoad?.memsz ?? 0)}`}
          hint={`vaddr ${fmtAddr(flatDataLoad?.vaddr ?? 0)} · .data 8 B + .bss 64 B + 8 B 对齐间隙`}
          tone="data"
          testId="walkthrough-phdrs-rw"
        />
        <ValueTile
          label="真实校验"
          value={`${check.matched} / ${check.total} 项一致`}
          hint="与真实 tiny/tiny_flat readelf -S -l 逐字段相等"
          tone="rodata"
          testId="walkthrough-phdrs-check"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        显式 PHDRS 只输出声明的 3 个 LOAD，没有自动追加的 GNU_STACK；FLAGS 数字来自{' '}
        <span className="text-paper">PF_R=4 / PF_W=2 / PF_X=1</span>，5 = R|X、4 = R、6 = R|W。
      </FormulaBox>
    );
  } else {
    title = 'ENTRY(_start) 与 /DISCARD/：入口、丢弃与最终字节';
    description =
      'ENTRY(_start) 让 ELF 头 e_entry 指向 0x400000；/DISCARD/ 丢弃 .comment / .note.GNU-stack / .note.gnu.property / .eh_frame*。真实 tiny_flat 可运行：stdout “hello from tiny”，退出码 0。';
    visual = (
      <LayoutFlowDiagram simulation={simulation} testIdPrefix="walkthrough-" />
    );
    tiles = (
      <>
        <ValueTile
          label="ENTRY(_start)"
          value={`e_entry ${fmtAddr(flatText?.addr ?? 0)}`}
          hint="位于 .text @ 0x400000 · R-E LOAD[0]"
          tone="code"
          testId="walkthrough-entry"
        />
        <ValueTile
          label="/DISCARD/"
          value="4 类输入节不进入输出"
          hint=".comment · .note.GNU-stack · .note.gnu.property · .eh_frame*"
          tone="bss"
          testId="walkthrough-discard"
        />
        <ValueTile
          label="真实运行 + 补丁"
          value={`hello from tiny · 退出码 ${flat.artifact.run?.exitCode ?? '—'}`}
          hint={`${flat.artifact.size} B · 重定位补丁 ${flatPatch}`}
          tone="rodata"
          testId="walkthrough-run"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        到此闭环：<span className="text-paper">tiny.S → tiny.o（节与重定位固定）→ GNU ld 读 link_flat.ld → tiny_flat</span>
        （3 个 PT_LOAD、入口 0x400000、补丁 {flatPatch}）。03 布局沙盘会把同一份脚本按特性逐条展开。
      </FormulaBox>
    );
  }

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="逐行走查：从 tiny.S 与 link_flat.ld 到 tiny_flat"
      data-testid="layout-walkthrough"
    >
      <SectionHeading
        eyebrow="02 · Walkthrough"
        title="跟着 tiny 走一遍：一份源码 + 一份脚本"
        description="先看 tiny.S 的源码去向，再按 link_flat.ld 的五处关键语句 —— 位置计数器变量 .、MEMORY 区域、SECTIONS 与 ALIGN(0x1000)、.data 与 .bss NOLOAD、PHDRS / ENTRY / DISCARD —— 逐项对照真实 tiny_flat。步骤切换会同步 03 脚本对应的特性高亮。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            tiny.S + link_flat.ld · GNU ld {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42'}
          </span>
        }
      />

      <div
        className="mt-5 min-h-[980px] rounded-2xl border border-line/80 bg-ink/50 p-4 sm:min-h-[740px] sm:p-5 md:min-h-[710px] xl:min-h-[570px]"
        data-testid="layout-walkthrough-step"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[10px] text-code">
            第 {step + 1} / {STEPS.length} 步
          </span>
          <h3 className="min-w-0 text-[15px] font-semibold leading-snug text-paper">{title}</h3>
        </div>
        <p className="mt-2 min-h-[48px] text-[12.5px] leading-6 text-muted">{description}</p>
        <div className="mt-3">{visual}</div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{tiles}</div>
        <div className="mt-3">{bottom}</div>
        <StepControls steps={STEPS} step={step} onChange={changeStep} ariaLabel="链接脚本走查步骤" />
      </div>

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted"
        data-testid="layout-walkthrough-note"
      >
        <span className="font-mono text-[10.5px] font-semibold text-data">怎么和下面的实验区配合看？</span>{' '}
        <span className="font-mono text-paper/85">03</span> 布局沙盘只展示这一份真实{' '}
        <span className="font-mono text-paper/85">link_flat.ld</span>：上面第 2–6 步切换时会同步高亮脚本里的对应语句，布局流程动画也会逐节演示放置过程。
        <span className="font-mono text-paper/85">04</span> 用表格区分链接脚本与版本脚本，
        <span className="font-mono text-paper/85">05</span> 给出复验命令与真实构建命令。
      </div>
    </section>
  );
}
