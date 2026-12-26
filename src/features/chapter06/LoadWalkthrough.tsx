import { useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { FormulaBox, StepControls, ValueTile } from '../../components/WalkthroughUi';
import { hexPad } from '../../lib/format';
import { PIE_FIXED_BASE, buildLoaderLayout } from './loaderModel';
import { buildRealSpecFacts, loadByIndex, runSummary } from './loadFacts';
import type { LoaderData } from './useLoaderData';

export type LoadWalkthroughSyncTarget = {
  artifactId: string;
  stepId: string;
};

const STEPS = ['输入', '偏置', '映射', '栈与入口', '首取指', 'PIE'];

const SYNC_STEPS: LoadWalkthroughSyncTarget[] = [
  { artifactId: 'tiny_flat', stepId: 'validate' },
  { artifactId: 'tiny_flat', stepId: 'bias' },
  { artifactId: 'tiny_flat', stepId: 'map-2' },
  { artifactId: 'tiny_flat', stepId: 'registers' },
  { artifactId: 'tiny_flat', stepId: 'fetch-fault' },
  { artifactId: 'hello_pie', stepId: 'handoff' },
];

const fmtAddr = (value: bigint | number) => hexPad(value, 12);
const fmtShort = (value: bigint | number) => hexPad(value);

export function LoadWalkthrough({
  data,
  onSync,
}: {
  data: LoaderData;
  onSync: (target: LoadWalkthroughSyncTarget) => void;
}) {
  const [step, setStep] = useState(0);
  const flatSpec = data.specs.find((spec) => spec.id === 'tiny_flat') ?? data.specs[0];
  const pieSpec = data.specs.find((spec) => spec.id === 'hello_pie');
  const flatFacts = buildRealSpecFacts(flatSpec);
  const pieFacts = pieSpec ? buildRealSpecFacts(pieSpec) : undefined;
  const flatLayout = buildLoaderLayout(flatSpec.loader, { aslr: false, seed: 1 });
  const pieLayout = pieSpec ? buildLoaderLayout(pieSpec.loader, { aslr: false, seed: 1 }) : undefined;
  const flatLoad0 = loadByIndex(flatFacts, 0);
  const flatLoad1 = loadByIndex(flatFacts, 1);
  const flatLoad2 = loadByIndex(flatFacts, 2);
  const flatLayoutLoads = flatLayout.loads;
  const atEntry = flatLayout.auxv.find((entry) => entry.name === 'AT_ENTRY');
  const atPhent = flatLayout.auxv.find((entry) => entry.name === 'AT_PHENT');
  const atPhnum = flatLayout.auxv.find((entry) => entry.name === 'AT_PHNUM');
  const atPhdr = flatLayout.auxv.find((entry) => entry.name === 'AT_PHDR');
  const flatNextInstr = flatLayout.entry.nextInstr;
  const pieNextInstr = pieLayout?.entry.nextInstr;
  const flatFirstFetchWalk = flatLayout.entry.va;
  const flatPageOffset = flatLayout.entry.pageOffset;
  const flatRsp = flatLayout.stack.rsp;
  const flatArgc = flatLayout.stack.argv.length;
  const flatZeroFill = flatLoad2?.zeroFill ?? 0n;
  const flatCongruentCount = flatFacts.loads.filter((load) => {
    const align = 0x1000n;
    return (((load.vaddr - load.offset) % align) + align) % align === 0n;
  }).length;

  const changeStep = (next: number) => {
    const clamped = Math.max(0, Math.min(STEPS.length - 1, next));
    setStep(clamped);
    onSync(SYNC_STEPS[clamped]);
  };

  let title = '';
  let description = '';
  let tiles: ReactNode = null;
  let bottom: ReactNode = null;

  if (step === 0) {
    title = '先看输入：tiny_flat 只有 3 个 PT_LOAD';
    description = `tiny_flat 是 ET_EXEC（非 PIE、无 PT_INTERP）：e_entry ${fmtShort(flatFacts.entry)}（${flatFacts.entrySymbol}），e_phoff ${fmtShort(flatFacts.phoff)}，e_phnum ${flatFacts.phnum}（每项 ${flatFacts.phentsize} B）。程序头表只有 3 个 PT_LOAD：0x400000 r-xp（.text 42 B）、0x401000 r--p（.rodata 16 B）、0x402000 rw-p（.data 8 B + .bss 64 B，memsz 0x50）。节头表、.symtab、.debug_* 都不参与装载。`;
    tiles = (
      <>
        <ValueTile
          label="ELF 头"
          value={`${flatFacts.typeName} · e_entry ${fmtShort(flatFacts.entry)}`}
          hint={`e_phoff ${fmtShort(flatFacts.phoff)} · e_phnum ${flatFacts.phnum} · e_phentsize ${flatFacts.phentsize}`}
          tone="code"
          testId="walkthrough-input-elf"
        />
        <ValueTile
          label="程序头表"
          value={`${flatFacts.loads.length} 个 PT_LOAD · 无 PT_INTERP`}
          hint="0x400000 r-xp · 0x401000 r--p · 0x402000 rw-p"
          tone="data"
          testId="walkthrough-input-phdrs"
        />
        <ValueTile
          label="入口"
          value={`${flatFacts.entrySymbol} · ${fmtShort(flatFacts.entry)}`}
          hint={`真实指令 ${flatFacts.entryBytes ?? '—'} · ${flatFacts.entryMnemonic ?? '—'}`}
          tone="rodata"
          testId="walkthrough-input-entry"
        />
        <ValueTile
          label="不进入内存"
          value=".symtab / .strtab / .debug_*"
          hint="非 SHF_ALLOC 节只给链接器 / 调试器看；节头表不参与装载"
          tone="bss"
          testId="walkthrough-input-nonalloc"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="load-step-formula">
        第 5 章决定 <span className="text-paper">PT_LOAD</span> 的{' '}
        <span className="text-paper">p_offset / p_vaddr / p_filesz / p_memsz / p_flags</span>；execve 从这里开始只读 ELF 头与程序头表。
        03 会同步到 <span className="text-paper">tiny_flat</span> 的第 1 步（execve 校验）。
      </FormulaBox>
    );
  } else if (step === 1) {
    title = '决定装载偏置：ET_EXEC 固定，ET_DYN 才有 load_bias';
    description = `tiny_flat 是 ET_EXEC：load_bias = 0，运行时地址就是 p_vaddr（0x400000 / 0x401000 / 0x402000），ASLR 无法移动主程序。hello_pie 是 ET_DYN（PIE）：运行时地址 = load_bias + p_vaddr，ASLR 开时 load_bias 随种子变化（教学模拟），ASLR 关时固定为 ${fmtAddr(PIE_FIXED_BASE)}。`;
    tiles = (
      <>
        <ValueTile
          label="tiny_flat"
          value="ET_EXEC · load_bias 0"
          hint={`运行时 e_entry = ${fmtShort(flatFacts.entry)} · 主程序地址固定`}
          tone="code"
          testId="walkthrough-bias-flat"
        />
        <ValueTile
          label="hello_pie"
          value="ET_DYN · load_bias 随 ASLR"
          hint={`ASLR 开：教学随机值 · ASLR 关：${fmtAddr(PIE_FIXED_BASE)}（固定教学基址）`}
          tone="data"
          testId="walkthrough-bias-pie"
        />
        <ValueTile
          label="ASLR 影响"
          value="PIE 基址 / 解释器 / 栈 / vDSO"
          hint="ET_EXEC 主程序不移动；栈、vDSO 与解释器仍随种子变化"
          tone="rodata"
          testId="walkthrough-bias-aslr"
        />
        <ValueTile
          label="教学模拟"
          value="load_bias 由 PRNG 生成"
          hint="页对齐；范围与 PRNG 是教学简化，不是内核随机化算法"
          tone="bss"
          testId="walkthrough-bias-sim"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="load-step-formula">
        <span className="text-paper">ET_EXEC</span>：运行时地址 = p_vaddr；
        <span className="text-paper">ET_DYN</span>：运行时地址 = load_bias + p_vaddr。03 同步到{' '}
        <span className="text-paper">tiny_flat</span> 的第 2 步（装载偏置）。
      </FormulaBox>
    );
  } else if (step === 2) {
    title = '逐 PT_LOAD 映射：页对齐、文件页与零填充';
    description = `内核为 3 个 PT_LOAD 建立 VMA：LOAD[0] 0x400000–0x401000 r-xp（p_offset 0x1000，filesz 0x2a）；LOAD[1] 0x401000–0x402000 r--p（p_offset 0x2000，filesz 0x10）；LOAD[2] 0x402000–0x403000 rw-p（p_offset 0x3000，filesz 0x8，memsz 0x50）。memsz 比 filesz 多 ${fmtShort(flatZeroFill)}（${flatZeroFill.toString(10)} B）：.bss 64 B + 8 B 对齐间隙，只在内存中零填充，不占文件字节。三个段的 p_vaddr ≡ p_offset (mod 0x1000) 都成立。`;
    tiles = (
      <>
        <ValueTile
          label="LOAD[0]"
          value={`${fmtAddr(flatLayoutLoads[0]?.mapStart ?? 0n)}–${fmtAddr(flatLayoutLoads[0]?.mapEnd ?? 0n)} r-xp`}
          hint={flatLoad0 ? `p_offset ${fmtShort(flatLoad0.offset)} · filesz ${fmtShort(flatLoad0.filesz)} / memsz ${fmtShort(flatLoad0.memsz)} · .text` : '—'}
          tone="code"
          testId="walkthrough-map-load0"
        />
        <ValueTile
          label="LOAD[1]"
          value={`${fmtAddr(flatLayoutLoads[1]?.mapStart ?? 0n)}–${fmtAddr(flatLayoutLoads[1]?.mapEnd ?? 0n)} r--p`}
          hint={flatLoad1 ? `p_offset ${fmtShort(flatLoad1.offset)} · filesz ${fmtShort(flatLoad1.filesz)} / memsz ${fmtShort(flatLoad1.memsz)} · .rodata` : '—'}
          tone="rodata"
          testId="walkthrough-map-load1"
        />
        <ValueTile
          label="LOAD[2]"
          value={`${fmtAddr(flatLayoutLoads[2]?.mapStart ?? 0n)}–${fmtAddr(flatLayoutLoads[2]?.mapEnd ?? 0n)} rw-p`}
          hint={flatLoad2 ? `p_offset ${fmtShort(flatLoad2.offset)} · filesz ${fmtShort(flatLoad2.filesz)} / memsz ${fmtShort(flatLoad2.memsz)} · 零填充 ${fmtShort(flatLoad2.zeroFill)}（.bss + 对齐间隙）` : '—'}
          tone="data"
          testId="walkthrough-map-load2"
        />
        <ValueTile
          label="对齐同余"
          value="p_vaddr ≡ p_offset (mod 0x1000)"
          hint={`${flatCongruentCount} / ${flatFacts.loads.length} 成立；真实 p_align 均为 0x1000`}
          tone="bss"
          testId="walkthrough-map-align"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="load-step-formula">
        VMA 范围按页对齐：<span className="text-paper">mapStart = alignDown(load_bias + p_vaddr, 0x1000)</span>，
        <span className="text-paper">mapEnd = alignUp(load_bias + p_vaddr + p_memsz, 0x1000)</span>
        ；文件页来自 p_offset，超出 p_filesz 的部分在内存中清零。03 同步到第 3 个 PT_LOAD 映射步骤。
      </FormulaBox>
    );
  } else if (step === 3) {
    title = '初始栈与入口：argc / argv / envp / auxv 和寄存器';
    description = `内核建立 2 页初始栈，把 argc=${flatArgc}、argv[0]="${flatLayout.stack.argv[0] ?? './tiny_flat'}"、envp、auxv 键值对与字符串写入栈页；rsp 16 字节对齐并指向 argc。没有 PT_INTERP，内核直接设置 rip = e_entry = ${fmtShort(flatFacts.entry)}、rsp = 栈指针、rdx = 0（无 rtld_fini）。AT_ENTRY=${fmtAddr(atEntry?.value ?? 0n)}、AT_PHENT=${atPhent?.value.toString(10) ?? '—'}、AT_PHNUM=${atPhnum?.value.toString(10) ?? '—'} 来自真实 ELF；tiny_flat 没有 PT_PHDR 且程序头表不在任何 PT_LOAD 内，教学模型把 AT_PHDR 记为 0。`;
    tiles = (
      <>
        <ValueTile
          label="rsp / 栈"
          value={`16 字节对齐 · 指向 argc=${flatArgc}`}
          hint={`rsp ${fmtAddr(flatRsp)}（教学模拟）· 栈 VMA 2 页 · envp ${flatLayout.stack.envp.length} 条`}
          tone="bss"
          testId="walkthrough-stack-rsp"
        />
        <ValueTile
          label="rip"
          value={`${fmtShort(flatFacts.entry)}（${flatFacts.entrySymbol}）`}
          hint="load_bias + e_entry = 0 + 0x400000；无 PT_INTERP 直接跳到主程序"
          tone="code"
          testId="walkthrough-stack-rip"
        />
        <ValueTile
          label="auxv"
          value={`AT_ENTRY ${fmtAddr(atEntry?.value ?? 0n)} · AT_PHENT ${atPhent?.value.toString(10) ?? '—'} · AT_PHNUM ${atPhnum?.value.toString(10) ?? '—'}`}
          hint={`来自真实 ELF 字段；AT_PHDR ${atPhdr?.value === 0n ? '0（无 PT_PHDR 且未映射，教学记 0）' : fmtAddr(atPhdr?.value ?? 0n)}`}
          tone="rodata"
          testId="walkthrough-stack-auxv"
        />
        <ValueTile
          label="rdx"
          value="0（静态：无 rtld_fini）"
          hint="动态 PIE 有 PT_INTERP 时先跳到解释器入口，rdx 为示意 rtld_fini"
          tone="data"
          testId="walkthrough-stack-rdx"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="load-step-formula">
        <span className="text-paper">rsp</span> 指向 argc，随后依次是 argv 指针、NULL、envp 指针、NULL、auxv 键值对与 AT_NULL；字符串位于更高地址。
        03 同步到 tiny_flat 的“设置寄存器”步骤，初始栈与 auxv 表在 08 完整展开。
      </FormulaBox>
    );
  } else if (step === 4) {
    title = '第一次取指：TLB 未命中 → 页表缺失 → 缺页异常';
    description = `CPU 用 rip = ${fmtAddr(flatFirstFetchWalk)} 取指：TLB 为空 → 未命中 → 用 cr3 走 4 级页表，在 PML4 处发现表项不存在（P=0）→ 触发第 1 次缺页异常。真实入口指令字节是 ${flatFacts.entryBytes ?? '—'}（${flatFacts.entryMnemonic ?? '—'}，来自 objdump 与真实文件）。内核缺页处理补齐 4 个页表页、分配帧 #2（教学物理地址）、写入只读可执行 PTE（Writable=0, NX=0），重试取指回填 TLB；同页下一条指令 ${fmtAddr(flatFirstFetchWalk + BigInt(flatFacts.entryInstrSize ?? 7))} 命中 TLB，不访问页表。`;
    tiles = (
      <>
        <ValueTile
          label="第一次取指"
          value="TLB 未命中 · PML4 缺失（P=0）"
          hint={`缺页次数 1 · 入口页 ${fmtAddr(flatFirstFetchWalk & ~0xfffn)} · 页内偏移 ${fmtShort(flatPageOffset)}`}
          tone="code"
          testId="walkthrough-fetch-fault"
        />
        <ValueTile
          label="真实入口指令"
          value={flatFacts.entryBytes ?? '—'}
          hint={`${flatFacts.entryMnemonic ?? '—'} · 文件偏移 ${fmtShort(flatLayout.entry.fileOffset ?? 0n)} · ${flatFacts.entryInstrSize ?? '—'} 字节`}
          tone="rodata"
          testId="walkthrough-fetch-instr"
        />
        <ValueTile
          label="缺页处理后"
          value="4 个页表页 + 帧 #2"
          hint="PML4 → PDPT → PD → PT 全部 Present；PTE 只读可执行；TLB 尚未回填"
          tone="data"
          testId="walkthrough-fetch-walk"
        />
        <ValueTile
          label="TLB 回填与命中"
          value={`${fmtAddr(flatFirstFetchWalk)} → ${fmtAddr(flatFirstFetchWalk + BigInt(flatFacts.entryInstrSize ?? 7))}`}
          hint={`下一条指令 ${flatNextInstr?.bytesHex ?? '—'}（${flatNextInstr?.mnemonic ?? '—'}）同页命中 TLB`}
          tone="bss"
          testId="walkthrough-fetch-tlb"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="load-step-formula">
        4 级页表每级 512 项、每项 8 B、页大小 4 KiB；虚拟地址位段{' '}
        <span className="text-paper">47:39 | 38:30 | 29:21 | 20:12 | 11:0</span>。页表项、物理帧号、TLB
        与缺页处理都是教学模拟，不是内核源码逐行回放；04 可自由触发缺页 / 保护错误 / 段错误。
      </FormulaBox>
    );
  } else {
    title = '对照 hello_pie：PT_INTERP、load_bias 与解释器交接';
    description = `hello_pie 是 ET_DYN（PIE）并带 PT_INTERP ${pieFacts?.interp ?? '/lib64/ld-linux-x86-64.so.2'}：内核按 load_bias + p_vaddr 映射 ${pieFacts?.loads.length ?? 4} 个 PT_LOAD，再把解释器映射到 AT_BASE（大小、入口偏移为教学示意），先跳到解释器入口；ld.so 完成依赖库装载与重定位（第 7 章展开）后，把控制权交给主程序 load_bias + ${fmtShort(pieFacts?.entry ?? 0n)}。入口首条真实指令是 ${pieFacts?.entryBytes ?? 'f3 0f 1e fa'}（${pieFacts?.entryMnemonic ?? 'endbr64'}）。`;
    tiles = (
      <>
        <ValueTile
          label="hello_pie"
          value={`${pieFacts?.typeName ?? 'ET_DYN'} · ${pieFacts?.loads.length ?? 4} 个 PT_LOAD + PT_INTERP`}
          hint={`真实 e_entry ${fmtShort(pieFacts?.entry ?? 0n)}（${pieFacts?.entrySymbol ?? '_start'}）· DF_1_PIE 置位 · ${pieFacts ? runSummary(pieFacts) : '退出码 0'}`}
          tone="code"
          testId="walkthrough-pie-file"
        />
        <ValueTile
          label="PT_INTERP"
          value={pieFacts?.interp ?? '/lib64/ld-linux-x86-64.so.2'}
          hint="字符串来自真实 PT_INTERP 字节；AT_BASE 由 ASLR / 种子决定（教学模拟）"
          tone="data"
          testId="walkthrough-pie-interp"
        />
        <ValueTile
          label="入口指令"
          value={`${pieFacts?.entryBytes ?? 'f3 0f 1e fa'} · ${pieFacts?.entryMnemonic ?? 'endbr64'}`}
          hint={`真实入口字节（objdump @ ${fmtShort(pieFacts?.entry ?? 0n)}）；下一条 ${pieNextInstr?.bytesHex ?? '31 ed'} ${pieNextInstr?.mnemonic ?? 'xor ebp,ebp'}`}
          tone="rodata"
          testId="walkthrough-pie-instr"
        />
        <ValueTile
          label="交接后 rip"
          value={`load_bias + ${fmtShort(pieFacts?.entry ?? 0n)}`}
          hint={`ASLR 关时固定 ${fmtAddr(PIE_FIXED_BASE)} + ${fmtShort(pieFacts?.entry ?? 0n)} = ${fmtAddr(PIE_FIXED_BASE + (pieFacts?.entry ?? 0n))}`}
          tone="bss"
          testId="walkthrough-pie-entry"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="load-step-formula">
        静态 <span className="text-paper">tiny_flat</span>：内核 → 主程序 e_entry；动态{' '}
        <span className="text-paper">hello_pie</span>：内核 → ld.so（AT_BASE）→ 主程序 e_entry。03
        会同步切到 hello_pie 的“ld.so 交接”步骤；第 7 章展开 ld.so 如何读 PT_DYNAMIC、PLT/GOT 与 SONAME 链。
      </FormulaBox>
    );
  }

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="逐行走查：从 tiny_flat 到第一次取指"
      data-testid="load-walkthrough"
    >
      <SectionHeading
        eyebrow="02 · Walkthrough"
        title="跟着 tiny_flat 走一遍：从 ELF 到第一次取指"
        description="以真实 tiny_flat 为主角、hello_pie 作对照：内核校验 ELF 头、决定 load_bias、按 PT_LOAD 建立 VMA、建立初始栈与 auxv、跳到 e_entry，再跟随第一次取指走一遍缺页与 TLB。每一步的数值来自真实 ELF 与页内模型，并会同步 03 的样本与时间线步骤。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            tiny_flat · GNU binutils{' '}
            {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42'}
          </span>
        }
      />

      <div
        className="mt-5 min-h-[820px] rounded-2xl border border-line/80 bg-ink/50 p-4 sm:min-h-[620px] sm:p-5 md:min-h-[580px] xl:min-h-[460px]"
        data-testid="load-walkthrough-step"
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
        <StepControls steps={STEPS} step={step} onChange={changeStep} ariaLabel="装载走查步骤" />
      </div>

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted"
        data-testid="load-walkthrough-note"
      >
        <span className="font-mono text-[10.5px] font-semibold text-data">怎么和下面的实验区配合看？</span>{' '}
        走查会同步 <span className="font-mono text-paper/85">03</span> 的样本与时间线步骤：第 1–5 步切到{' '}
        <span className="font-mono text-paper/85">tiny_flat</span> 的校验 / 偏置 / 映射 / 寄存器 / 首取指，第 6 步切到{' '}
        <span className="font-mono text-paper/85">hello_pie</span> 的 ld.so 交接。<span className="font-mono text-paper/85">04</span>{' '}
        页表实验室可自由触发缺页与保护错误，<span className="font-mono text-paper/85">05–08</span>{' '}
        分别展开程序头表、视角透镜、PIE/ASLR 与初始栈 auxv，<span className="font-mono text-paper/85">09</span> 给出复验命令与构建命令。
      </div>
    </section>
  );
}
