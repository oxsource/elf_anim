import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { FormulaBox, StepControls, ValueTile } from '../../components/WalkthroughUi';
import { hexPad } from '../../lib/format';
import {
  PRESETS,
  RAM_BASE,
  RAM_LENGTH,
  ROM_NORMAL_LENGTH,
  ROM_ORIGIN,
  ROM_SMALL_LENGTH,
  compareSimulationWithReal,
  parseLdOverflow,
  simulateLayout,
  type SandboxPresetId,
} from './sandboxModel';
import {
  findRealSection,
  findTinyTextRelocation,
  packedFootprintBytes,
  realLoadForSection,
  realLoadSegments,
  tinyRelocationExpression,
  tinyTextPatchHex,
} from './tinyFacts';
import type { TinyScriptData } from './useTinyScriptData';

const STEPS = ['输入', '默认脚本', '区域与对齐', '段与权限', 'VMA/LMA', '溢出'];

const STEP_PRESETS: Array<Exclude<SandboxPresetId, 'custom'>> = [
  'flat',
  'default',
  'flat',
  'merge',
  'lma',
  'overflow',
];

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

export function LayoutWalkthrough({
  data,
  onSync,
}: {
  data: TinyScriptData;
  onSync: (preset: Exclude<SandboxPresetId, 'custom'>) => void;
}) {
  const [step, setStep] = useState(0);

  const flat = data.reals.flat;
  const defaultReal = data.reals.default;
  const lma = data.reals.lma;
  const merge = data.reals.merge;

  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatDataLoad = realLoadForSection(flat.facts, '.data');

  const defaultText = findRealSection(defaultReal.facts, '.text');
  const defaultRodata = findRealSection(defaultReal.facts, '.rodata');
  const defaultData = findRealSection(defaultReal.facts, '.data');
  const defaultBss = findRealSection(defaultReal.facts, '.bss');
  const defaultLoads = realLoadSegments(defaultReal.facts);
  const defaultDataLoad = realLoadForSection(defaultReal.facts, '.data');

  const lmaData = findRealSection(lma.facts, '.data');
  const lmaBss = findRealSection(lma.facts, '.bss');
  const lmaDataLoad = realLoadForSection(lma.facts, '.data');
  const lmaBssLoad = realLoadForSection(lma.facts, '.bss');

  const mergeLoad = realLoadSegments(merge.facts)[0];
  const mergeRodata = findRealSection(merge.facts, '.rodata');

  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const mergePatch = inputReloc ? tinyTextPatchHex(merge, Number(inputReloc.offset)) : '—';
  const overflow = data.overflowScenario ? parseLdOverflow(data.overflowScenario.stderr) : null;
  const mergeFootprint = packedFootprintBytes(merge.facts);

  const checks = useMemo(
    () => ({
      flat: compareSimulationWithReal(simulateLayout(PRESETS.flat, data.input), flat.facts),
      default: compareSimulationWithReal(simulateLayout(PRESETS.default, data.input), defaultReal.facts),
      lma: compareSimulationWithReal(simulateLayout(PRESETS.lma, data.input), lma.facts),
      merge: compareSimulationWithReal(simulateLayout(PRESETS.merge, data.input), merge.facts),
    }),
    [data.input, flat.facts, defaultReal.facts, lma.facts, merge.facts],
  );

  const changeStep = (next: number) => {
    const clamped = Math.max(0, Math.min(STEPS.length - 1, next));
    setStep(clamped);
    onSync(STEP_PRESETS[clamped]);
  };

  let title = '';
  let description = '';
  let tiles: ReactNode = null;
  let bottom: ReactNode = null;

  if (step === 0) {
    title = '先看输入：tiny.o 只有四个节和一条重定位';
    description =
      '链接脚本不改变 tiny.o 的节内容，只决定它们被放到输出文件的哪个地址、哪个文件偏移、哪个段。真实 tiny.o 是 ET_REL（无程序头、sh_addr = 0）：.text 0x2a（42 B）、.rodata 0x10（16 B）、.data 0x8（8 B）、.bss 0x40（64 B，NOBITS），以及 .rela.text 里的一条重定位。先以 link_flat.ld（当前预设）为例。';
    tiles = (
      <>
        <ValueTile
          label="tiny.o · ET_REL"
          value=".text 0x2a · .rodata 0x10"
          hint=".data 0x8 · .bss 0x40（NOBITS）· 无程序头、sh_addr = 0"
          tone="code"
          testId="walkthrough-input-sections"
        />
        <ValueTile
          label="输入重定位"
          value={
            inputReloc ? tinyRelocationExpression(inputReloc) : '—'
          }
          hint={
            inputReloc
              ? `@ ${hexPad(inputReloc.offset)}：改写 lea rsi,[rip+disp] 的 4 字节位移；S 由脚本决定`
              : '未找到 .rela.text'
          }
          tone="data"
          testId="walkthrough-input-reloc"
        />
        <ValueTile
          label="link_flat.ld"
          value="MEMORY + PHDRS + SECTIONS"
          hint="真实脚本文件 · 当前预设；下一步切到 GNU ld 默认脚本对照"
          tone="rodata"
          testId="walkthrough-input-script"
        />
        <ValueTile
          label="输出 tiny_flat"
          value={`${flat.artifact.size} B · ${flatLoads.length} 个 PT_LOAD`}
          hint={`ET_EXEC · e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start）· 与真实 readelf ${checks.flat.matched} / ${checks.flat.total} 项一致`}
          tone="code"
          testId="walkthrough-input-output"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        同一个输入重定位，在 tiny_flat 中写入{' '}
        <span className="text-paper">{flatPatch}</span>（.rodata 在{' '}
        <span className="text-paper">{fmtAddr(flatRodata?.addr ?? 0)}</span>），在 tiny_merge 中写入{' '}
        <span className="text-paper">{mergePatch}</span>（.rodata 在{' '}
        <span className="text-paper">{fmtAddr(mergeRodata?.addr ?? 0)}</span>）：脚本改变 S，链接器仍按 S + A − P
        回填字节。03 布局沙盘会随走查步骤切换预设。
      </FormulaBox>
    );
  } else if (step === 1) {
    title = '默认脚本：不传 -T 时，ld 自己决定基址与页';
    description =
      '不传 -T 时 GNU ld 使用内置默认脚本（-z separate-code）：文件头放第 0 页，.text 0x401000，.rodata 0x402000，.data 0x403010（文件偏移 0x2010，与 VMA 低 12 位同余），.bss 0x403020；4 个 PT_LOAD + 自动追加 GNU_STACK。这正是第 4 章 calc 的 .data 为什么在 0x403010。';
    tiles = (
      <>
        <ValueTile
          label="tiny_default"
          value={`${defaultReal.artifact.size} B · ${defaultLoads.length} 个 PT_LOAD + GNU_STACK`}
          hint={`ET_EXEC · e_entry ${fmtAddr(defaultText?.addr ?? 0)}（_start）· ${checks.default.matched} / ${checks.default.total} 项与真实 readelf 一致`}
          tone="code"
          testId="walkthrough-default-file"
        />
        <ValueTile
          label=".text / .rodata"
          value={`${fmtAddr(defaultText?.addr ?? 0)} / ${fmtAddr(defaultRodata?.addr ?? 0)}`}
          hint={`文件偏移 ${hexPad(defaultText?.offset ?? 0)} / ${hexPad(defaultRodata?.offset ?? 0)} · R-E / R--`}
          tone="rodata"
          testId="walkthrough-default-text"
        />
        <ValueTile
          label=".data / .bss"
          value={`${fmtAddr(defaultData?.addr ?? 0)} / ${fmtAddr(defaultBss?.addr ?? 0)}`}
          hint={`RW LOAD：offset ${hexPad(defaultData?.offset ?? 0)} · filesz ${hexPad(defaultDataLoad?.filesz ?? 0)} · memsz ${hexPad(defaultDataLoad?.memsz ?? 0)}；.bss NOBITS`}
          tone="data"
          testId="walkthrough-default-data"
        />
        <ValueTile
          label="运行"
          value={`退出码 ${defaultReal.artifact.run?.exitCode ?? '—'}`}
          hint={`stdout "${defaultReal.artifact.run?.stdout.trim() ?? '—'}" · 与 tiny_flat / tiny_merge 输出相同`}
          tone="bss"
          testId="walkthrough-default-run"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        默认脚本把 <span className="text-paper">. = {fmtAddr(defaultLoads[0]?.vaddr ?? 0)} + SIZEOF_HEADERS</span>（文件头 +
        {defaultLoads.length} 个 LOAD + GNU_STACK ={' '}
        <span className="text-paper">{hexPad(defaultLoads[0]?.filesz ?? 0)}</span> B）放在第 0 页；
        <span className="text-paper"> -z separate-code</span> 让 .text、.rodata、可写数据各占一页。.data 的 VMA{' '}
        <span className="text-paper">{fmtAddr(defaultData?.addr ?? 0)}</span> 与文件偏移{' '}
        <span className="text-paper">{hexPad(defaultData?.offset ?? 0)}</span> 低 12 位都是{' '}
        <span className="text-paper">{hexPad((defaultData?.addr ?? 0) % 0x1000)}</span>。
      </FormulaBox>
    );
  } else if (step === 2) {
    title = 'MEMORY + SECTIONS：指定区域、基址与对齐';
    description =
      'link_flat.ld 用 MEMORY 声明 ROM (rx) 0x400000 / 0x2000 与 RAM (rw) 0x402000 / 0x2000，再用 SECTIONS 把 .text 放 ROM、.rodata ALIGN(0x1000) 放 ROM、. = 0x402000 后 .data / .bss 放 RAM。真实 tiny_flat：.text 0x400000 / .rodata 0x401000 / .data 0x402000 / .bss 0x402010，文件偏移 0x1000 / 0x2000 / 0x3000。';
    tiles = (
      <>
        <ValueTile
          label="MEMORY · ROM"
          value={`ORIGIN ${fmtAddr(ROM_ORIGIN)} · LENGTH ${hexPad(ROM_NORMAL_LENGTH)}`}
          hint="(rx) · .text + .rodata"
          tone="code"
          testId="walkthrough-memory-rom"
        />
        <ValueTile
          label="MEMORY · RAM"
          value={`ORIGIN ${fmtAddr(RAM_BASE)} · LENGTH ${hexPad(RAM_LENGTH)}`}
          hint="(rw) · .data + .bss"
          tone="data"
          testId="walkthrough-memory-ram"
        />
        <ValueTile
          label="SECTIONS"
          value={`.text ${fmtAddr(flatText?.addr ?? 0)} → .rodata ${fmtAddr(flatRodata?.addr ?? 0)}`}
          hint=".rodata ALIGN(0x1000)；. = 0x402000 把位置计数器重置到 RAM"
          tone="rodata"
          testId="walkthrough-memory-sections"
        />
        <ValueTile
          label="输出 tiny_flat"
          value={`${flat.artifact.size} B · ${checks.flat.matched} / ${checks.flat.total} 项一致`}
          hint={`.data ${fmtAddr(flatData?.addr ?? 0)}/${hexPad(flatData?.offset ?? 0)} · .bss ${fmtAddr(flatBss?.addr ?? 0)}（NOBITS）`}
          tone="code"
          testId="walkthrough-memory-output"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        <span className="text-paper">&gt; ROM</span> / <span className="text-paper">&gt; RAM</span>{' '}
        指定输出节所属区域，<span className="text-paper">ALIGN(0x1000)</span> 把位置计数器推到下一个 0x1000 边界，
        <span className="text-paper">. = 0x402000;</span> 显式重置；<span className="text-paper">.bss (NOLOAD)</span>{' '}
        只记大小、不占文件字节（它的 sh_offset 只是 GNU ld 的占位值）。
      </FormulaBox>
    );
  } else if (step === 3) {
    title = 'PHDRS：显式声明段，还是让 ld 自动合并';
    description =
      'link_flat.ld 用 PHDRS 显式声明三个 PT_LOAD：text FLAGS(5)=R-E、rodata FLAGS(4)=R--、data FLAGS(6)=RW-；每个输出节用 :text / :rodata / :data 归属，.data 与 .bss 合并进 RW 段。link_merge.ld 省略 MEMORY / PHDRS 且不按页对齐，四节挤在 0x400000 同一页，ld 合并成单个 RWE LOAD 并警告 RWX。';
    tiles = (
      <>
        <ValueTile
          label="tiny_flat · PHDRS"
          value={`${flatLoads.length} 个 PT_LOAD`}
          hint={`R-E @ ${fmtAddr(flatText?.addr ?? 0)} · R-- @ ${fmtAddr(flatRodata?.addr ?? 0)} · RW- @ ${fmtAddr(flatData?.addr ?? 0)}`}
          tone="code"
          testId="walkthrough-phdrs-flat"
        />
        <ValueTile
          label="RW 段"
          value={`filesz ${hexPad(flatDataLoad?.filesz ?? 0)} · memsz ${hexPad(flatDataLoad?.memsz ?? 0)}`}
          hint={`vaddr ${fmtAddr(flatDataLoad?.vaddr ?? 0)} · .data 0x8 + .bss 0x40（含 0x8 对齐间隙）`}
          tone="data"
          testId="walkthrough-phdrs-rw"
        />
        <ValueTile
          label="tiny_merge"
          value={`${merge.artifact.size} B · 1 个 RWE LOAD`}
          hint={`vaddr ${fmtAddr(mergeLoad?.vaddr ?? 0)} · filesz ${hexPad(mergeLoad?.filesz ?? 0)} · memsz ${hexPad(mergeLoad?.memsz ?? 0)} · + GNU_STACK`}
          tone="data"
          testId="walkthrough-phdrs-merge"
        />
        <ValueTile
          label="真实 ld 警告"
          value="LOAD segment with RWX permissions"
          hint={`构建 tiny_merge 时的真实 stderr；模拟与真实 readelf ${checks.merge.matched} / ${checks.merge.total} 项一致`}
          tone="rodata"
          testId="walkthrough-phdrs-warning"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        不写 PHDRS 时，ld 按节 flags 自动合成 LOAD 并追加 GNU_STACK；同一页里同时出现可执行（X）与可写（W）节时，会被合并成一个
        RWX 的 PT_LOAD，真实 GNU ld 2.42 默认发出{' '}
        <span className="text-paper">has a LOAD segment with RWX permissions</span> 警告。03 选 link_merge.ld 可看完整原文。
      </FormulaBox>
    );
  } else if (step === 4) {
    title = 'AT>：把 .data 的运行地址与加载镜像分开';
    description =
      'link_lma.ld 演示嵌入式常见的 VMA / LMA 分离：.data 的 VMA 在 RAM 0x410000，但 AT> ROM 让加载镜像（LMA）留在 ROM 0x401010；.bss 用独立 bss PHDR（vaddr 0x410010 / paddr 0x401018，filesz 0 / memsz 0x40）。真实 tiny_lma 共 4 个 PT_LOAD，readelf 的 PhysAddr 列就是 LMA。';
    tiles = (
      <>
        <ValueTile
          label=".data · VMA / LMA"
          value={`${fmtAddr(lmaData?.addr ?? 0)} / ${fmtAddr(lmaDataLoad?.paddr ?? 0)}`}
          hint={`PT_LOAD[${lmaDataLoad?.index ?? '—'}] · offset ${hexPad(lmaDataLoad?.offset ?? 0)} · filesz ${hexPad(lmaDataLoad?.filesz ?? 0)} / memsz ${hexPad(lmaDataLoad?.memsz ?? 0)}`}
          tone="data"
          testId="walkthrough-lma-data"
        />
        <ValueTile
          label=".bss · VMA / LMA"
          value={`${fmtAddr(lmaBss?.addr ?? 0)} / ${fmtAddr(lmaBssLoad?.paddr ?? 0)}`}
          hint={`独立 bss PHDR · offset ${hexPad(lmaBssLoad?.offset ?? 0)} · filesz ${hexPad(lmaBssLoad?.filesz ?? 0)} / memsz ${hexPad(lmaBssLoad?.memsz ?? 0)}`}
          tone="bss"
          testId="walkthrough-lma-bss"
        />
        <ValueTile
          label="ROM 加载镜像"
          value={`.data 加载镜像 @ ${fmtAddr(lmaDataLoad?.paddr ?? 0)}`}
          hint="地址在 ROM 区域、VMA 在 RAM；区域视图里用虚线块表示"
          tone="rodata"
          testId="walkthrough-lma-image"
        />
        <ValueTile
          label="运行边界"
          value="不在 Linux 上运行"
          hint={`Linux 装载器按 p_vaddr / p_offset 映射，不按 p_paddr 搬运；tiny_lma ${checks.lma.matched} / ${checks.lma.total} 项与 readelf 一致`}
          tone="bss"
          testId="walkthrough-lma-run"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        VMA（<span className="text-paper">p_vaddr</span>）是程序运行时看到的地址，LMA（
        <span className="text-paper">p_paddr</span>）是加载镜像所在地址；裸机 / bootloader 场景需要把 ROM 中的 .data
        镜像复制到 RAM 再运行。Linux 的 ELF 装载器不使用 p_paddr，所以 tiny_lma 只用于观察布局；第 6 章展开 Linux 如何按
        PT_LOAD 映射。
      </FormulaBox>
    );
  } else {
    title = '容量检查：ROM 装不下时，ld 在布局阶段就失败';
    description =
      "link_overflow.ld 沿用 link_merge.ld 的紧凑排列，但把 ROM 限制为 0x20 字节；.text / .rodata / .data / .bss 共需 0x90 字节。GNU ld 在布局阶段报 section `.text' will not fit in region `ROM' 与 region `ROM' overflowed by 112 bytes，退出码 1，不生成输出文件。";
    tiles = (
      <>
        <ValueTile
          label="四节需求"
          value={`${hexPad(mergeFootprint)} B`}
          hint=".text 0x2a + .rodata 0x10 + .data 0x8 + .bss 0x40（含对齐）"
          tone="code"
          testId="walkthrough-overflow-need"
        />
        <ValueTile
          label="ROM 容量"
          value={`${hexPad(ROM_SMALL_LENGTH)} B`}
          hint={`ORIGIN ${fmtAddr(ROM_ORIGIN)} · 结束 ${fmtAddr(ROM_ORIGIN + ROM_SMALL_LENGTH)}`}
          tone="data"
          testId="walkthrough-overflow-rom"
        />
        <ValueTile
          label="真实 ld 诊断"
          value={overflow ? `overflowed by ${overflow.overflowBytes} bytes` : '—'}
          hint={`section ${overflow?.section ?? '.text'} · 退出码 ${data.overflowScenario?.exitCode ?? 1} · 无输出文件`}
          tone="data"
          testId="walkthrough-overflow-diagnostic"
        />
        <ValueTile
          label="可运行对照"
          value={`tiny_flat → ${flat.artifact.run?.stdout.trim() ?? '—'}`}
          hint={`退出码 ${flat.artifact.run?.exitCode ?? '—'} · ${flat.artifact.size} B · 3 个 LOAD 分别 R-E / R-- / RW-`}
          tone="rodata"
          testId="walkthrough-overflow-run"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="layout-step-formula">
        容量检查发生在布局阶段：ld 先按脚本算出每个输出节的地址与大小，再检查 MEMORY
        区域是否装得下。overflow 预设下，教学模拟与真实 ld 的 section / region / 溢出字节数一致（
        <span className="text-paper">{overflow?.overflowBytes ?? '—'}</span> B）。
      </FormulaBox>
    );
  }

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="逐行走查：从 tiny.o 到不同脚本布局"
      data-testid="layout-walkthrough"
    >
      <SectionHeading
        eyebrow="02 · 逐行走查"
        title="跟着 tiny 走一遍：同一份 tiny.o，五种脚本布局"
        description="从 tiny.o 的四个节与一条重定位出发，依次看默认脚本、MEMORY / SECTIONS 对齐、PHDRS 段权限、AT> 的 VMA/LMA 分离与 ROM 溢出。每一步的数值都来自真实脚本、readelf -S -l 与 ld 记录，并会同步 03 布局沙盘的预设。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            tiny.o · GNU ld {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42'}
          </span>
        }
      />

      <div
        className="mt-5 min-h-[820px] rounded-2xl border border-line/80 bg-ink/50 p-4 sm:min-h-[620px] sm:p-5 md:min-h-[580px] xl:min-h-[460px]"
        data-testid="layout-walkthrough-step"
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
        <StepControls steps={STEPS} step={step} onChange={changeStep} ariaLabel="链接脚本走查步骤" />
      </div>

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted"
        data-testid="layout-walkthrough-note"
      >
        <span className="font-mono text-[10.5px] font-semibold text-data">怎么和下面的实验区配合看？</span>{' '}
        <span className="font-mono text-paper/85">03</span> 布局沙盘会随步骤切换预设：第 1、3 步用{' '}
        <span className="font-mono text-paper/85">link_flat.ld</span>，第 2 步切到默认脚本，第 4 步切到{' '}
        <span className="font-mono text-paper/85">link_merge.ld</span>，第 5 步切到{' '}
        <span className="font-mono text-paper/85">link_lma.ld</span>，第 6 步切到{' '}
        <span className="font-mono text-paper/85">link_overflow.ld</span>。<span className="font-mono text-paper/85">04</span>{' '}
        对照链接脚本与版本脚本，<span className="font-mono text-paper/85">05</span> 给出复验命令与真实构建命令。
      </div>
    </section>
  );
}
