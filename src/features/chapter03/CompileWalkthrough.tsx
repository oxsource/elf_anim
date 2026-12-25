import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { FormulaBox, StepControls, ValueTile } from '../../components/WalkthroughUi';
import { hexRaw } from '../../lib/format';
import { buildPlacementFacts, findPlacedSymbol } from './pipelinePlacement';
import type { SourceLineMapping } from './pipelineModel';
import type { PipelineObjectData } from './usePipelineData';

export type WalkthroughSyncTarget = {
  line: number;
  disasmIndex: number | null;
};

const STEPS = ['C 源码', '.i', '.s', '.o', '数据', '重定位'];
const L20 = 20;
const DATA_LINE = 15;
const RELOC_LINE = 26;

function fmtAddend(addend: number): string {
  if (addend === 0) return '';
  return addend > 0 ? ` + 0x${addend.toString(16)}` : ` − 0x${Math.abs(addend).toString(16)}`;
}

function instructionLines(
  items: Array<{ prefix: string; text: string }>,
): ReactNode {
  return (
    <>
      {items.map((item) => (
        <span key={`${item.prefix}-${item.text}`} className="block">
          <span className="text-muted">{item.prefix}</span> {item.text}
        </span>
      ))}
    </>
  );
}

export function CompileWalkthrough({
  object,
  mapping,
  preprocessedSize,
  onSync,
}: {
  object: PipelineObjectData;
  mapping: SourceLineMapping[];
  preprocessedSize: number;
  onSync: (target: WalkthroughSyncTarget) => void;
}) {
  const [step, setStep] = useState(0);
  const placement = useMemo(
    () => buildPlacementFacts(object.elf, object.bytes),
    [object.elf, object.bytes],
  );
  const sourceLine = mapping[L20 - 1];
  const l20Asm = useMemo(
    () =>
      object.assembly.lines.filter(
        (line) => line.kind === 'instruction' && !line.inDebugSection && line.loc?.line === L20,
      ),
    [object.assembly],
  );
  const l20Instructions = useMemo(
    () => object.disasm.instructions.filter((instruction) => instruction.sourceLine === L20),
    [object.disasm],
  );
  const globalSeedInstr = useMemo(
    () =>
      object.disasm.instructions.find((instruction) =>
        instruction.relocations.some((relocation) => relocation.symbol === 'global_seed'),
      ),
    [object.disasm],
  );
  const computeInstr = useMemo(
    () =>
      object.disasm.instructions.find((instruction) =>
        instruction.relocations.some((relocation) => relocation.symbol === 'compute'),
      ),
    [object.disasm],
  );
  const callHelper = useMemo(
    () =>
      object.disasm.instructions.find(
        (instruction) =>
          instruction.mnemonic === 'call' &&
          instruction.asm.includes('helper') &&
          instruction.relocations.length === 0,
      ),
    [object.disasm],
  );

  const helper = findPlacedSymbol(placement, 'helper');
  const compute = findPlacedSymbol(placement, 'compute');
  const main = findPlacedSymbol(placement, 'main');
  const banner = findPlacedSymbol(placement, 'banner');
  const globalSeed = findPlacedSymbol(placement, 'global_seed');
  const text = placement.textSections[0];
  const rodata = placement.rodata;
  const data = placement.data;
  const bss = placement.bss;
  const relaEntries = placement.textRelocations.flatMap((group) => group.entries);
  const globalSeedReloc = relaEntries.find((entry) => entry.symbolName === 'global_seed');
  const computeReloc = relaEntries.find((entry) => entry.symbolName === 'compute');
  const primaryRela = placement.textRelocations[0];

  const changeStep = (next: number) => {
    const clamped = Math.max(0, Math.min(STEPS.length - 1, next));
    setStep(clamped);
    if (clamped === 3) {
      onSync({ line: L20, disasmIndex: l20Instructions[0]?.index ?? null });
    } else if (clamped === 4) {
      onSync({ line: DATA_LINE, disasmIndex: null });
    } else if (clamped === 5) {
      onSync({ line: RELOC_LINE, disasmIndex: globalSeedInstr?.index ?? computeInstr?.index ?? null });
    } else {
      onSync({ line: L20, disasmIndex: null });
    }
  };

  let title = '';
  let description = '';
  let tiles: ReactNode = null;
  let bottom: ReactNode = null;

  if (step === 0) {
    title = '从 helper 的第 20 行开始';
    description =
      '先看 C 源码里的一个函数：static int helper(int value) 的第 20 行 return value * SCALE + BONUS;。SCALE 与 BONUS 是宏，不是变量；编译器还没出场，第一步是预处理器把宏替换成真正的字面量。';
    tiles = (
      <>
        <ValueTile
          label="源码位置"
          value={`pipeline.c 第 ${L20} 行`}
          hint="helper 函数体，static 表示只在本次编译单元可见"
          tone="code"
          testId="walkthrough-source-line"
        />
        <ValueTile
          label="源码文本"
          value={sourceLine?.sourceText.trim() ?? '—'}
          hint="SCALE / BONUS 是宏名，尚未展开"
          tone="code"
          testId="walkthrough-source-text"
        />
        <ValueTile
          label="所属函数"
          value="static int helper(int value)"
          hint="static 函数在同一个 .text 节内，调用时不需要外部重定位"
        />
        <ValueTile
          label="预处理会做什么"
          value="宏展开 + 条件编译"
          hint="#define SCALE 3 / BONUS 5；#if ENABLE_BONUS 选择 BONUS 5"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="compile-step-formula">
        文件开头定义 <span className="text-paper">#define SCALE 3</span>、<span className="text-paper">#define BONUS 5</span>；源码第 20 行写的是{' '}
        <span className="text-paper">return value * SCALE + BONUS;</span>。下一步看同一行在 .i 里变成什么。
      </FormulaBox>
    );
  } else if (step === 1) {
    title = '预处理：宏展开，源文件行号保留';
    description =
      'gcc -E（预处理器）把宏替换成字面量、按条件编译选择分支，并删掉预处理指令本身。pipeline.i 仍是 C 文本，不是机器码；linemarker 把输出行重新映射回源文件行号，所以 .i 第 20 行仍能对回 pipeline.c 第 20 行。';
    tiles = (
      <>
        <ValueTile
          label=".i 第 20 行"
          value={sourceLine?.preprocessedText.trim() ?? '—'}
          hint="宏已展开，其余语法结构保持不变"
          tone="data"
          testId="walkthrough-i-line"
        />
        <ValueTile
          label="宏展开"
          value="SCALE → 3 · BONUS → 5"
          hint="预处理指令本身不进入 .i；#if / #else 只保留命中的分支"
          tone="data"
        />
        <ValueTile
          label="行号怎么保住"
          value="linemarker"
          hint={`# 1 "…/pipeline.c" 把后续逻辑行指回源文件；.i 共 ${preprocessedSize} B`}
        />
        <ValueTile
          label="产物与工具"
          value="pipeline.i"
          hint="gcc -E -fno-pie pipeline.c -o pipeline.i"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="compile-step-formula">
        源码 L20 <span className="text-muted">return value * SCALE + BONUS;</span> → .i L20{' '}
        <span className="text-data">{sourceLine?.preprocessedText.trim() ?? '—'}</span>。预处理不改变函数结构，helper / compute / main 仍在；下一站编译器把 C 变成汇编。
      </FormulaBox>
    );
  } else if (step === 2) {
    title = '编译：C 语句变成 Intel 语法汇编';
    description =
      'gcc -S（cc1）做语法 / 语义分析并生成 Intel 语法汇编文本。在 -O0 下，return value * 3 + 5 被拆成 5 条指令：乘以 3 变成两次加法，常量 5 直接写进 add eax, 5；.loc 1 20 记录它们来自第 20 行。';
    tiles = (
      <>
        <ValueTile
          label="产物"
          value="pipeline_O0.s"
          hint="GCC -O0 · Intel 语法 · 仍含 .loc 调试行信息"
          tone="code"
          testId="walkthrough-asm-file"
        />
        <ValueTile
          label="源码定位"
          value=".loc 1 20"
          hint={`L20 对应汇编行 ${l20Asm.map((line) => line.lineNumber).join('、') || '—'}`}
        />
        <ValueTile
          label="L20 汇编指令"
          value={instructionLines(
            l20Asm.map((line) => ({
              prefix: `${line.lineNumber}:`,
              text: `${line.mnemonic ?? ''}${line.operands ? ` ${line.operands}` : ''}`,
            })),
          )}
          hint="助记符 + 操作数：给人读的文本，不是机器码字节"
          tone="code"
          testId="walkthrough-asm-lines"
        />
        <ValueTile
          label="指令条数"
          value={`${l20Asm.length} 条`}
          hint="-O0 保留函数结构与逐句翻译；-O2 会合并成更少的 lea 指令"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="compile-step-formula">
        .s 仍是文本：mov edx, DWORD PTR [rbp-4] 是助记符，不是 ELF 里的字节。下一站看汇编器 as 怎样把它编码进{' '}
        <span className="text-paper">.text</span>。
      </FormulaBox>
    );
  } else if (step === 3) {
    title = '汇编：机器码进入 .text';
    description =
      'gcc -c 调用汇编器 as，把每条助记符编码成机器码字节并放进 ELF 的 .text 节。此刻代码只有节内偏移：.o 是 ET_REL，所有 sh_addr 为 0、e_entry = 0，等链接器分配最终地址。';
    tiles = (
      <>
        <ValueTile
          label="代码去向"
          value=".text 节"
          hint={
            text
              ? `节 #${text.section.index} · sh_offset 0x${hexRaw(text.section.offset)} · ${text.section.size} B`
              : '没有 .text 节'
          }
          tone="code"
          testId="walkthrough-text-section"
        />
        <ValueTile
          label="helper 符号"
          value={
            helper
              ? `helper @ 节内 0x${hexRaw(helper.value)} · ${helper.size} B`
              : '未找到 helper 符号'
          }
          hint={`compute @ 0x${hexRaw(compute?.value ?? 0)}（${compute?.size ?? 0} B）· main @ 0x${hexRaw(main?.value ?? 0)}（${main?.size ?? 0} B）`}
          tone="code"
          testId="walkthrough-helper-symbol"
        />
        <ValueTile
          label="L20 机器码"
          value={instructionLines(
            l20Instructions.map((instruction) => ({
              prefix: `${hexRaw(instruction.address, 2)}:`,
              text: instruction.bytes.join(' '),
            })),
          )}
          hint={`${l20Instructions.length} 条指令 · 从 .text 偏移 0x${hexRaw(l20Instructions[0]?.address ?? 0)} 开始`}
          testId="walkthrough-o-bytes"
        />
        <ValueTile
          label="ELF 状态"
          value="ET_REL · e_entry = 0"
          hint={`e_phnum = ${placement.phnum}（无程序头）· 所有节 sh_addr = 0 · 共 ${placement.sectionCount} 个有效节`}
          tone="data"
          testId="walkthrough-et-rel"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="compile-step-formula">
        L20 的 {l20Instructions.length} 条指令落在 .text 偏移 0x{hexRaw(l20Instructions[0]?.address ?? 0)}–0x
        {hexRaw((l20Instructions[l20Instructions.length - 1]?.address ?? 0) + (l20Instructions[l20Instructions.length - 1]?.bytes.length ?? 0))}
        ；整个 helper 从 0x0 起占 {helper?.size ?? 0} B。代码已经进入 ELF 的 .text，但还没有虚拟地址：sh_addr = 0，等链接器把多个 .o 的 .text 合并后再统一分配（第 4 章）。
      </FormulaBox>
    );
  } else if (step === 4) {
    title = '数据也各归其节：.rodata / .data / .bss';
    description =
      '汇编器不只生成代码：数据定义按类型进入不同节。字符串字面量 banner 进入只读的 .rodata，已初始化全局变量 global_seed 进入可写的 .data；未初始化或初值为 0 的全局 / 静态变量会进入 .bss（SHT_NOBITS，只在内存里占大小）。';
    tiles = (
      <>
        <ValueTile
          label="banner → .rodata"
          value={rodata ? `.rodata #${rodata.index} · ${rodata.size} B` : '无 .rodata'}
          hint={
            rodata
              ? `banner @ 节内 0x${hexRaw(banner?.value ?? 0)} · 字节 ${rodata.bytesHex ?? '—'}`
              : '没有只读数据节'
          }
          tone="rodata"
          testId="walkthrough-rodata"
        />
        <ValueTile
          label="global_seed → .data"
          value={data ? `.data #${data.index} · ${data.size} B` : '无 .data'}
          hint={
            data
              ? `global_seed @ 节内 0x${hexRaw(globalSeed?.value ?? 0)} · 字节 ${data.bytesHex ?? '—'}（小端整数 7）`
              : '没有已初始化数据节'
          }
          tone="data"
          testId="walkthrough-data"
        />
        <ValueTile
          label="未初始化变量 → .bss"
          value={bss ? `.bss #${bss.index} · ${bss.size} B（本样本没有）` : '无 .bss'}
          hint={
            bss
              ? `SHT_NOBITS · sh_offset 0x${hexRaw(bss.offset)} 仅占位；文件里不存字节，只在 sh_size 记大小`
              : '没有 .bss 节'
          }
          tone="bss"
          testId="walkthrough-bss"
        />
        <ValueTile
          label="名字登记 → .symtab / .strtab"
          value="节 + 偏移 + 大小"
          hint={`banner → .rodata @ 0x${hexRaw(banner?.value ?? 0)} · global_seed → .data @ 0x${hexRaw(globalSeed?.value ?? 0)} · helper / compute / main → .text`}
          testId="walkthrough-symtab"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="compile-step-formula">
        代码与数据在 ELF 里都变成“节 + 符号”：节头说明字节在哪（sh_offset / sh_size / sh_type / sh_flags），符号表说明名字、属于哪个节、节内偏移多少。源码第 {DATA_LINE} 行的 banner 与第 {DATA_LINE + 1} 行的 global_seed 就分别落在 .rodata 与 .data；用 readelf -S / readelf -s 可逐项复验。
      </FormulaBox>
    );
  } else {
    title = '没定下来的地址：留在 .rela.text 的施工单';
    description =
      '函数体已经在 .text 里，但有些操作数指向本文件之外、或最终地址要由链接器决定的符号：汇编器先写 0 占位，再在 .rela.text 里记下“在哪个偏移、按哪种规则、对哪个符号、加多少”。';
    tiles = (
      <>
        <ValueTile
          label="global_seed 访问（L26）"
          value={globalSeedReloc?.typeName ?? '—'}
          hint={
            globalSeedReloc && globalSeedInstr
              ? `${globalSeedInstr.asm} @ 0x${hexRaw(globalSeedInstr.address, 2)} · 字节 ${globalSeedInstr.bytes.join(' ')} · .rela.text 偏移 0x${hexRaw(globalSeedReloc.offset)} · addend ${fmtAddend(globalSeedReloc.addend).trim() || '0'}`
              : '未找到 global_seed 重定位'
          }
          tone="data"
          testId="walkthrough-reloc-pc32"
        />
        <ValueTile
          label="call compute（L32）"
          value={computeReloc?.typeName ?? '—'}
          hint={
            computeReloc && computeInstr
              ? `${computeInstr.asm} @ 0x${hexRaw(computeInstr.address, 2)} · 字节 ${computeInstr.bytes.join(' ')} · .rela.text 偏移 0x${hexRaw(computeReloc.offset)} · addend ${fmtAddend(computeReloc.addend).trim() || '0'}`
              : '未找到 compute 重定位'
          }
          tone="data"
          testId="walkthrough-reloc-plt32"
        />
        <ValueTile
          label="call helper（L25）"
          value="不需要重定位"
          hint={
            callHelper
              ? `helper 是 static 且定义在同一 .text 节内，汇编器直接编码 ${callHelper.bytes.join(' ')}（PC 相对目标已确定）`
              : '未找到同节内的 call helper'
          }
          testId="walkthrough-call-helper"
        />
        <ValueTile
          label="谁来填这些 0？"
          value="链接器（第 4 章）"
          hint="按 S + A − P 把 4 字节补丁写回占位；R_X86_64_PC32 与 PLT32 都由 .rela.text 描述"
          tone="code"
          testId="walkthrough-linker"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="compile-step-formula">
        {primaryRela
          ? `.rela.text 是节 [${primaryRela.section.index}]（${primaryRela.section.size} B，${primaryRela.entries.length} 条 Elf64_Rela 各 24 B）：sh_info 指向 ${primaryRela.targetSectionName}（第 1 节），sh_link 指向 .symtab（第 ${placement.symtab?.index ?? '—'} 节）。每条记录 = r_offset（被改写的节内偏移）+ r_info（符号与类型）+ r_addend（加数）；这些 0 不是最终地址，第 4 章会按 S + A − P 回填。`
          : '当前样本没有 .rela.text。'}
      </FormulaBox>
    );
  }

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="逐行走查：从 C 源码到 .o"
      data-testid="compile-walkthrough"
    >
      <SectionHeading
        eyebrow="02 · 逐行走查"
        title="跟着 helper 的第 20 行：从 C 到 .o 机器码"
        description="以 -O0 为例：一行 C 经预处理展开、编译成汇编、汇编成机器码；再看数据进入哪些节，以及 .rela.text 为什么留着 0。每一步的数值都来自真实 pipeline.i / pipeline_O0.s / pipeline_O0.o，切换步骤会同步选中 03 四栏联动（并切回 -O0）。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GCC 13 · -O0 · helper
          </span>
        }
      />

      <div
        className="mt-5 min-h-[820px] rounded-2xl border border-line/80 bg-ink/50 p-4 sm:min-h-[590px] sm:p-5 md:min-h-[540px] xl:min-h-[460px]"
        data-testid="compile-walkthrough-step"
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
        <StepControls steps={STEPS} step={step} onChange={changeStep} ariaLabel="编译流水线走查步骤" />
      </div>

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted"
        data-testid="compile-walkthrough-note"
      >
        <span className="font-mono text-[10.5px] font-semibold text-rodata">其它行怎么查？</span>{' '}
        在 <span className="font-mono text-paper/85">03 四栏联动</span> 里点击任意 C 行、.s 指令或 .o 指令，四栏会按真实行号与字节映射同步定位；本走查选的是{' '}
        <span className="font-mono text-paper/85">-O0</span> 的 helper（宏展开 → 5 条指令 → .text 字节），最后一步锁定 L26 的 global_seed 重定位。想看优化后的差别，切到{' '}
        <span className="font-mono text-paper/85">04 · -O0 vs -O2</span>。
      </div>
    </section>
  );
}
