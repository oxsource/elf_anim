import type { ReactNode } from 'react';
import type { ParsedElf } from '../../core/elf';
import { formatProgramFlags } from '../../core/elf';
import { hexPad } from '../../lib/format';
import {
  StructureTrace,
  TRACE_TONES,
  TraceArrow,
  TraceGap,
  TraceNode,
  type TraceStep,
} from '../../components/StructureTrace';
import type { LinkWalkthrough, LoadWalkthrough } from './walkthroughModel';
import { programDisplayName } from './viewModel';

const TOP = 20;
const BOTTOM = 20;
const GAP_HEIGHT = 34;
const MAIN_X = 120;
const MAIN_W = 320;
const MAIN_RIGHT = MAIN_X + MAIN_W;

function clip(text: string, max = 30): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function shortFlags(flags: number): string {
  return formatProgramFlags(flags).trim() || '—';
}

function permissionLabel(flags: number): string {
  const parts: string[] = [];
  if (flags & 4) parts.push('可读');
  if (flags & 2) parts.push('可写');
  if (flags & 1) parts.push('可执行');
  return parts.join(' + ') || '无权限';
}

function gapLabel(start: number, end: number): string {
  return `[${hexPad(BigInt(start), 4)}, ${hexPad(BigInt(end), 4)}) · ${(end - start).toLocaleString('en-US')} B`;
}

function placeSpecs<T extends { key: string; height: number }>(
  specs: T[],
): { placed: Array<T & { y: number }>; height: number } {
  let cursor = TOP;
  const placed = specs.map((spec) => {
    const y = cursor;
    cursor += spec.height;
    return { ...spec, y };
  });
  return { placed, height: cursor + BOTTOM };
}

export function LinkAddressingDiagram({
  elf,
  walk,
  step,
  controls,
}: {
  elf: ParsedElf;
  walk: LinkWalkthrough;
  step: number;
  controls?: ReactNode;
}) {
  const { target, shstrtab } = walk;
  const nameOffset = shstrtab ? walk.nameFileOffset : undefined;
  const featuredSymbols = [...walk.definedSymbols].sort((a, b) =>
    a.name === 'main' ? -1 : b.name === 'main' ? 1 : 0,
  );
  const relatedSummary =
    walk.relocationSections.length > 0
      ? walk.relocationSections
          .map(({ section, entryCount }) => `${section.name} × ${entryCount}`)
          .join(' · ')
      : walk.dynamicHits.length > 0
        ? walk.dynamicHits.map((hit) => `${hit.sectionName} × ${hit.count}`).join(' · ')
        : featuredSymbols.length > 0
          ? featuredSymbols
              .slice(0, 3)
              .map((symbol) => symbol.name)
              .join('、')
          : '无直接关联';
  const symbolNames = featuredSymbols.map((symbol) => symbol.name);
  const symbolNamesShort =
    symbolNames.length > 3 ? `${symbolNames.slice(0, 3).join('、')} 等` : symbolNames.join('、');
  const relocSummary = walk.relocationSections
    .map(({ section, entryCount }) => `${section.name} × ${entryCount} 条`)
    .join(' · ');
  const dynamicSummary = walk.dynamicHits
    .map((hit) => `${hit.sectionName} × ${hit.count} 条`)
    .join(' · ');
  const sectionFlags =
    walk.flags.length > 0 ? walk.flags.map((flag) => flag.replace(/^SHF_/, '')).join(' | ') : '无';

  let step3Note: string;
  if (walk.isEtRel) {
    step3Note = `ET_REL 的 sh_addr = 0：地址要等链接器把多个输入节合并后统一分配。现在能确定的是文件范围 [sh_offset, sh_offset + sh_size) = ${hexPad(walk.fileStart)} – ${hexPad(walk.fileEnd)}。`;
  } else if (walk.isNobits) {
    step3Note = `SHT_NOBITS：sh_offset 只是占位，文件里没有这 ${target.size} 字节；装载器按所在的 PT_LOAD 在内存里补零（见 03 装载视角与 06 .bss）。`;
  } else if (walk.contrastData) {
    step3Note = `sh_addr 不一定等于 sh_offset：${target.name} 的 sh_addr = ${hexPad(target.addr)}、sh_offset = ${hexPad(target.offset)}；同文件的 .data 则是 sh_addr ${hexPad(walk.contrastData.addr)}、sh_offset ${hexPad(walk.contrastData.offset)}——地址由段布局与链接脚本决定。`;
  } else if (walk.addressEqualsOffset) {
    step3Note = `当前样本里 ${target.name} 的 sh_addr = sh_offset = ${hexPad(target.addr)}；这是链接布局的结果，不是规则，地址由 PT_LOAD 与链接脚本决定（第 5、6 章）。`;
  } else {
    step3Note = `${target.name} 的 sh_offset ${hexPad(target.offset)}（文件位置）与 sh_addr ${hexPad(target.addr)}（虚拟地址）不同；二者的换算由 PT_LOAD 决定（下方装载视角用 e_entry 演示同一规则）。`;
  }

  let step4Note: string;
  if (walk.relocationSections.length > 0) {
    step4Note = `${relocSummary}${walk.relocationSamples.length > 0 ? `（例如 ${walk.relocationSamples.slice(0, 3).join('、')}）` : ''}：sh_info 指向 ${target.name}，这些位置还没被改写，等链接器按第 4 章规则打补丁。`;
  } else if (walk.dynamicHits.length > 0) {
    const firstHit = walk.dynamicHits[0];
    step4Note = `${dynamicSummary} 的 r_offset 落在 ${target.name} 的地址范围${
      firstHit?.sampleOffset !== undefined
        ? `（如 ${firstHit.sampleType ?? '重定位'} @ ${hexPad(firstHit.sampleOffset)}）`
        : ''
    }：这些槽由 ld.so 在装载时填写（第 7 章）。`;
  } else if (walk.isEtRel) {
    step4Note = `当前样本里没有重定位节直接指向 ${target.name}，也没有命名符号定义在这里；可以切换目标节，或换到已链接的样本看关联。`;
  } else if (symbolNames.length > 0) {
    step4Note = `已经链接完成：静态 .rela.* 已被链接器应用并移除（readelf -r 只剩动态重定位节）。.symtab 中有 ${symbolNames.length} 个符号定义在 ${target.name}（${symbolNamesShort}），不参与运行时装载，供调试器、反汇编与符号查看工具使用。`;
  } else {
    step4Note = `节头里没有 sh_link / sh_info 关联，也没有重定位或符号指向 ${target.name}。`;
  }

  const steps: TraceStep[] = [
    {
      title: 'ELF 头',
      structure: 'ELF 头 @ file offset 0x0',
      address: `e_shoff ${hexPad(elf.header.shoff)}`,
      detail: `e_shentsize ${elf.header.shentsize} B × e_shnum ${elf.table.shnum}`,
      description:
        'ELF 头不存节的内容，只存“目录的目录”：节头表从哪开始、每项多少字节、共多少项，以及节名字符串表是第几项。先读这四个字段。',
      formula: `第 i 个节头的位置 = e_shoff + i × e_shentsize = ${hexPad(elf.header.shoff)} + i × ${hexPad(elf.header.shentsize)}；整张节头表占 ${walk.sectionCount} × ${elf.header.shentsize} = ${walk.sectionHeaderTableSize.toLocaleString('en-US')} B。`,
    },
    {
      title: `节头表 #${target.index} ${target.name}`,
      structure: `节头表 @ file offset ${hexPad(elf.header.shoff)}`,
      address: `entry @ ${hexPad(walk.tableEntryOffset)}`,
      detail: `sh_name ${hexPad(target.nameOffset)} · ${walk.typeLabel}`,
      description:
        '从 0 开始数到目标节的索引，代入公式得到节头在文件中的位置。sh_name 不是名字本身，而是名字在 .shstrtab 里的字节偏移；sh_type 与 sh_flags 说明它是什么、会不会进入内存。',
      formula: `sh_name = ${hexPad(target.nameOffset)} 只是偏移：下一步用 ${
        shstrtab ? `${shstrtab.name} 的 sh_offset + sh_name` : '.shstrtab.sh_offset + sh_name'
      } 去读真正的节名。`,
    },
    {
      title: '读节名',
      structure: `${shstrtab?.name ?? '.shstrtab'} @ file offset ${
        shstrtab ? hexPad(shstrtab.offset) : '—'
      }`,
      address:
        nameOffset !== undefined
          ? `name @ ${hexPad(nameOffset)}`
          : `sh_name ${hexPad(target.nameOffset)}`,
      detail: `${walk.nameBytesHex ? clip(walk.nameBytesHex, 24) : '—'} → "${target.name}"`,
      description:
        '把 .shstrtab 的 sh_offset 加上 sh_name，从那个文件偏移开始读到 00 为止，得到的就是节名。名字只在文件里存一份，所有节头通过 sh_name 偏移共享它。',
      formula:
        shstrtab && nameOffset !== undefined
          ? `${shstrtab.name}[${hexPad(target.nameOffset)}..] = ${hexPad(shstrtab.offset)} + ${hexPad(target.nameOffset)} = ${hexPad(nameOffset)} → ${walk.nameBytesHex ?? '—'} → "${target.name}"；其它节名（.rodata、.symtab、.rela.*…）同样查这张表。`
          : `sh_name 是 .shstrtab 内的偏移；节名解码为 "${target.name}"。`,
    },
    {
      title: `${target.name} 内容`,
      structure: `${target.name} @ sh_addr ${hexPad(target.addr)}`,
      address: walk.isNobits
        ? 'SHT_NOBITS · 仅内存'
        : `file [${hexPad(walk.fileStart)}, ${hexPad(walk.fileEnd)})`,
      detail: `sh_size ${target.size} B · ${walk.typeLabel}`,
      description:
        'sh_offset 与 sh_size 给出节在文件里的字节范围；sh_addr 是链接后的虚拟地址。只有带 SHF_ALLOC 的节才进入内存；.o 目标文件里的 sh_addr 一律为 0，等链接器分配。',
      formula: `文件范围 ${hexPad(walk.fileStart)} – ${hexPad(walk.fileEnd)}（${target.size} B · sh_flags ${sectionFlags} → ${
        (target.flags & 0x2n) !== 0n ? '会进入内存' : '不进入内存'
      }）。${step3Note}`,
    },
    {
      title: '关联节',
      structure:
        walk.linkSection || walk.infoSection
          ? `sh_link ${walk.linkSection ? `#${walk.linkSection.index} ${walk.linkSection.name}` : '—'} · sh_info ${
              walk.infoSection ? `#${walk.infoSection.index} ${walk.infoSection.name}` : '—'
            }`
          : '无关联节',
      address: walk.relocationSections[0]
        ? `r_offset → ${target.name}`
        : walk.dynamicHits[0]
          ? `动态重定位 → ${target.name}`
          : '—',
      detail: clip(relatedSummary, 36),
      description:
        'sh_link 指向配套的表（如符号表 → 字符串表、重定位节 → 符号表），sh_info 指向它作用的对象（如重定位节 → 被修补的节）；sh_link / sh_info 为 0 时还可由符号定义节或动态重定位的 r_offset 反向关联。链接器与动态链接器正是沿这些指针找到所需的表。',
      formula: step4Note,
    },
  ];
  const safeStep = Math.max(0, Math.min(steps.length - 1, step));

  type Spec = {
    key: string;
    height: number;
    start?: number;
    end?: number;
    gap?: boolean;
    detail?: string;
    address?: string;
    render?: (y: number) => ReactNode;
  };

  const shtStart = Number(elf.header.shoff);
  const shtEnd = shtStart + walk.sectionHeaderTableSize;
  const addressNodes: Spec[] = [
    {
      key: 'elf',
      start: 0,
      end: elf.header.ehsize,
      height: 72,
      render: (y) => (
        <TraceNode
          id="elf"
          testId="link-trace"
          x={MAIN_X}
          y={y}
          width={MAIN_W}
          height={72}
          title="ELF 头"
          address="file 0x0"
          tone="code"
          flush
          active={step === 0}
          visited={step > 0}
          lines={[
            `e_shoff ${hexPad(elf.header.shoff)} · shentsize ${elf.header.shentsize} B · shnum ${elf.table.shnum}`,
            `e_shstrndx = ${shstrtab ? `#${shstrtab.index} ${shstrtab.name ?? ''}`.trim() : String(elf.table.shstrndx)}`,
          ]}
        />
      ),
    },
    {
      key: 'section',
      start: walk.fileStart,
      end: Math.max(walk.fileStart + 1, walk.fileEnd),
      height: 74,
      render: (y) => (
        <TraceNode
          id="section"
          testId="link-trace"
          x={MAIN_X}
          y={y}
          width={MAIN_W}
          height={74}
          title={`目标节 #${target.index} ${target.name}`}
          address={`sh_addr ${hexPad(target.addr)}`}
          tone="rodata"
          flush
          active={step === 3}
          visited={step > 3}
          lines={[
            walk.isNobits
              ? 'SHT_NOBITS · 文件里无字节'
              : `file [${hexPad(walk.fileStart)}, ${hexPad(walk.fileEnd)}) · ${target.size} B`,
            `sh_offset ${hexPad(target.offset)} · ${walk.typeLabel}`,
          ]}
        />
      ),
    },
    {
      key: 'sht',
      start: shtStart,
      end: shtEnd,
      height: 96,
      render: (y) => (
        <TraceNode
          id="sht"
          testId="link-trace"
          x={MAIN_X}
          y={y}
          width={MAIN_W}
          height={96}
          title="节头表"
          address={`file ${hexPad(elf.header.shoff)}`}
          tone="code"
          flush
          active={step === 1}
          visited={step > 1}
          lines={[
            `${elf.header.shentsize} B × ${elf.table.shnum} 项 · #${target.index} ${target.name}`,
            `entry @ ${hexPad(walk.tableEntryOffset)} · sh_name ${hexPad(target.nameOffset)}`,
            shstrtab
              ? `#${shstrtab.index} ${shstrtab.name ?? '.shstrtab'} · sh_offset ${hexPad(shstrtab.offset)}`
              : '节名表索引无效',
          ]}
        />
      ),
    },
  ];
  if (shstrtab) {
    const shstrtabStart = Number(shstrtab.offset);
    addressNodes.push({
      key: 'shstrtab',
      start: shstrtabStart,
      end: shstrtabStart + Number(shstrtab.size),
      height: 74,
      render: (y) => (
        <TraceNode
          id="shstrtab"
          testId="link-trace"
          x={MAIN_X}
          y={y}
          width={MAIN_W}
          height={74}
          title={shstrtab.name ?? '.shstrtab'}
          address={`file ${hexPad(shstrtab.offset)}`}
          tone="rodata"
          flush
          active={step === 2}
          visited={step > 2}
          lines={[
            `sh_name ${hexPad(target.nameOffset)}${nameOffset !== undefined ? ` → file ${hexPad(nameOffset)}` : ''}`,
            `${walk.nameBytesHex ? clip(walk.nameBytesHex, 24) : '—'} → "${target.name}"`,
          ]}
        />
      ),
    });
  }
  addressNodes.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));

  const specs: Spec[] = [];
  let coveredEnd: number | undefined;
  let gapCount = 0;
  for (const node of addressNodes) {
    const start = node.start ?? 0;
    if (coveredEnd !== undefined && start > coveredEnd) {
      specs.push({
        key: `gap-${gapCount++}`,
        height: GAP_HEIGHT,
        gap: true,
        detail: gapLabel(coveredEnd, start),
        address: `file ${hexPad(BigInt(coveredEnd), 4)}`,
      });
    }
    specs.push(node);
    const end = node.end ?? start;
    coveredEnd = coveredEnd === undefined ? end : Math.max(coveredEnd, end);
  }
  specs.push({
    key: 'related',
    height: 68,
    render: (y) => (
      <TraceNode
        id="related"
        testId="link-trace"
        x={MAIN_X}
        y={y}
        width={MAIN_W}
        height={68}
        title="关联节与引用"
        address={walk.relocationSections[0] ? `r_offset → ${target.name}` : '引用'}
        tone="dyn"
        flush
        active={step === 4}
        visited={step > 4}
        lines={[
          `sh_link ${walk.linkSection ? `#${walk.linkSection.index} ${walk.linkSection.name}` : '—'} · sh_info ${
            walk.infoSection ? `#${walk.infoSection.index} ${walk.infoSection.name}` : '—'
          }`,
          clip(relatedSummary, 44),
        ]}
      />
    ),
  });

  const { placed } = placeSpecs(specs);
  const yOf = (key: string) => placed.find((item) => item.key === key)?.y ?? 0;
  const hOf = (key: string) => placed.find((item) => item.key === key)?.height ?? 0;
  const centerOf = (key: string) => yOf(key) + hOf(key) / 2;
  const midY = (a: number, b: number) => (a + b) / 2;

  const elfC = centerOf('elf');
  const sectionC = centerOf('section');
  const shstrtabC = centerOf('shstrtab');
  const shtY = yOf('sht');
  const relatedC = centerOf('related');

  return (
    <StructureTrace
      testId="link-addressing-view"
      logTestId="link-trace-log"
      targetAddress={steps[safeStep].address}
      steps={steps}
      currentStep={safeStep}
      tone="code"
      controls={controls}
    >
      <svg
        viewBox="0 0 680 544"
        className="mx-auto block h-full w-full"
        role="img"
        aria-label="链接视角连续内存结构图（从上到下）：ELF 头、目标节、.shstrtab 与节头表，中间不连续区间用灰色块表示"
      >
        {placed.map((item) =>
          item.gap ? (
            <TraceGap
              key={item.key}
              id={item.key}
              testId="link-trace"
              x={MAIN_X}
              y={item.y}
              width={MAIN_W}
              height={item.height}
              label="不相关区间"
              detail={item.detail ?? ''}
              address={item.address}
            />
          ) : (
            <g key={item.key}>{item.render?.(item.y)}</g>
          ),
        )}

        <TraceArrow
          id="elf-to-sht"
          testId="link-trace"
          d={`M ${MAIN_RIGHT} ${elfC} L 465 ${elfC} L 465 ${shtY + 20} L ${MAIN_RIGHT} ${shtY + 20}`}
          label={`e_shoff + i×${elf.header.shentsize}`}
          labelX={469}
          labelY={elfC - 6}
          labelAnchor="start"
          number={1}
          badgeX={465}
          badgeY={shtY + 20}
          active={step <= 1}
          visible
        />
        <TraceArrow
          id="sht-to-name"
          testId="link-trace"
          d={`M ${MAIN_RIGHT} ${shtY + 40} L 518 ${shtY + 40} L 518 ${shstrtabC} L ${MAIN_RIGHT} ${shstrtabC}`}
          label="sh_name"
          labelX={522}
          labelY={midY(shtY + 40, shstrtabC)}
          labelAnchor="start"
          number={2}
          badgeX={518}
          badgeY={shstrtabC}
          color={TRACE_TONES.rodata}
          active={step === 2}
          visible={step >= 2}
        />
        <TraceArrow
          id="sht-to-section"
          testId="link-trace"
          d={`M ${MAIN_RIGHT} ${shtY + 56} L 575 ${shtY + 56} L 575 ${sectionC} L ${MAIN_RIGHT} ${sectionC}`}
          label="sh_offset / sh_addr"
          labelX={579}
          labelY={midY(shtY + 56, sectionC)}
          labelAnchor="start"
          number={3}
          badgeX={575}
          badgeY={sectionC}
          color={TRACE_TONES.rodata}
          active={step === 3}
          visible={step >= 3}
        />
        <TraceArrow
          id="sht-to-related"
          testId="link-trace"
          d={`M ${MAIN_RIGHT} ${shtY + 72} L 652 ${shtY + 72} L 652 ${relatedC} L ${MAIN_RIGHT} ${relatedC}`}
          label="sh_link / sh_info / 引用"
          labelX={648}
          labelY={midY(shtY + 72, relatedC)}
          labelAnchor="end"
          number={4}
          badgeX={652}
          badgeY={relatedC}
          color={TRACE_TONES.dyn}
          active={step === 4}
          visible={step >= 4}
        />
      </svg>
    </StructureTrace>
  );
}

export function LoadAddressingDiagram({
  elf,
  walk,
  step,
  controls,
}: {
  elf: ParsedElf;
  walk: LoadWalkthrough;
  step: number;
  controls?: ReactNode;
}) {
  const { target, segment } = walk;
  const segmentName = programDisplayName(segment);
  const bssProgram = walk.bssProgram;
  const targetSection = target.section?.name ?? '—';
  const tableRows: Array<{ program: (typeof elf.programHeaders)[number]; primary: boolean }> = [];
  if (walk.interp) tableRows.push({ program: walk.interp.program, primary: false });
  for (const load of walk.loadPrograms) {
    tableRows.push({ program: load, primary: load.index === segment.index });
  }
  if (walk.dynamic && !tableRows.some((row) => row.program.index === walk.dynamic?.program.index)) {
    tableRows.push({ program: walk.dynamic.program, primary: false });
  }
  const shownRows = tableRows.slice(0, 5);
  const fileOffsetHex = hexPad(walk.fileOffset);

  let loadStep4Note: string;
  if (bssProgram) {
    loadStep4Note = `${
      bssProgram.index !== segment.index
        ? `这里换成文件中 memsz > filesz 的 ${programDisplayName(bssProgram)}（刚才追踪的 ${segmentName} 的 memsz − filesz = ${walk.zeroTail} B）。`
        : ''
    }p_filesz → p_memsz = ${bssProgram.filesz} B → ${bssProgram.memsz} B；memsz − filesz = ${bssProgram.memsz.toString()} − ${bssProgram.filesz.toString()} = ${walk.bssTail.toString()} B，文件里没有这些字节；装载器把 [${hexPad(walk.bssZeroStart)}, ${hexPad(walk.bssZeroEnd)}) 清零 → .bss 的 sh_addr ${walk.bss ? hexPad(walk.bss.addr) : '—'} ${
      walk.bssInTail ? '正落在这个尾部 ✓' : '不在此尾部'
    }；+${walk.bssTail.toString()} B 出现在内存中。`;
  } else {
    loadStep4Note =
      '当前样本没有 memsz > filesz 的 PT_LOAD；通用规则仍然成立：装载器按 p_memsz 分配内存，p_filesz 之后的区间补零（第 6 章会继续观察）。';
  }

  const steps: TraceStep[] = [
    {
      title: 'ELF 头',
      structure: 'ELF 头 @ file offset 0x0',
      address: `e_phoff ${hexPad(elf.header.phoff)}`,
      detail: `e_phentsize ${elf.header.phentsize} B × e_phnum ${elf.table.phnum} · ${walk.typeLabel}`,
      description:
        '装载器先读 ELF 头的这四个字段：程序头表在哪、每项多大、共几项，以及文件类型是什么（决定运行时要不要给地址加基址）。',
      formula: `第 i 个程序头的位置 = e_phoff + i × e_phentsize = ${hexPad(elf.header.phoff)} + i × ${hexPad(elf.header.phentsize)}；整张程序头表占 ${elf.table.phnum} × ${elf.header.phentsize} = ${walk.programHeaderTableSize.toLocaleString('en-US')} B。`,
    },
    {
      title: `程序头 #${segment.index} ${segmentName}`,
      structure: `程序头表 @ file offset ${hexPad(elf.header.phoff)}`,
      address: `entry @ ${hexPad(walk.segmentTableEntryOffset)}`,
      detail: `p_vaddr ${hexPad(segment.vaddr)} · memsz ${hexPad(segment.memsz)}`,
      description:
        '每个程序头以 p_type 开头。进程的内存镜像按 PT_LOAD（类型 1）映射；在 PT_LOAD 中找满足 p_vaddr ≤ 目标地址 < p_vaddr + p_memsz 的那一项。',
      formula: `目标 ${target.label} · 落在 ${targetSection} = ${hexPad(target.address, 16)}；p_vaddr ≤ 目标 < p_vaddr + p_memsz：${hexPad(segment.vaddr)} ≤ ${hexPad(target.address)} < ${hexPad(segment.vaddr + segment.memsz)} ✓；内存范围 ${hexPad(segment.vaddr)} – ${hexPad(segment.vaddr + segment.memsz)}；p_flags = 0x${segment.flags.toString(16)} → ${shortFlags(segment.flags)}（${permissionLabel(segment.flags)}）。`,
    },
    {
      title: '映射规则',
      structure: `${segmentName} @ vaddr ${hexPad(segment.vaddr)}`,
      address: `目标 ${hexPad(target.address, 16)}`,
      detail: `文件 [${hexPad(segment.offset)}, ${hexPad(segment.offset + segment.filesz)}) → 内存 [${hexPad(
        segment.vaddr,
      )}, ${hexPad(segment.vaddr + segment.filesz)})`,
      description:
        'p_offset 开始的 p_filesz 个字节被映射到从 p_vaddr 开始的内存；p_memsz 超出 p_filesz 的部分在文件里没有来源，装载时补零。p_flags 成为页权限，p_align 规定对齐。',
      formula: `文件范围 ${hexPad(segment.offset)} – ${hexPad(segment.offset + segment.filesz)}；映射到的内存 ${hexPad(segment.vaddr)} – ${hexPad(segment.vaddr + segment.filesz)}；零填充尾部 ${walk.zeroTail} B；p_flags → ${shortFlags(segment.flags)} · ${hexPad(segment.align)} · 对齐 ${walk.alignOk ? '✓' : '✗'}（vaddr mod align = ${hexPad(walk.vaddrMod)}，offset mod align = ${hexPad(walk.offsetMod)}）；文件偏移 p_offset + x ⇄ 虚拟地址 p_vaddr + x（0 ≤ x < p_filesz）。`,
    },
    {
      title: '反推文件偏移',
      structure: `文件中的目标字节 @ file ${fileOffsetHex}`,
      address: `file_offset ${fileOffsetHex}`,
      detail: `${hexPad(segment.offset)} + (${hexPad(target.address)} − ${hexPad(segment.vaddr)}) = ${fileOffsetHex}`,
      description:
        '目标地址落在哪个 PT_LOAD 确定后，虚拟地址与文件偏移就能互相换算：这也是装载器把内存访问落到文件字节上的依据。',
      formula: `file_offset = p_offset + (address − p_vaddr) = ${hexPad(segment.offset)} + (${hexPad(target.address)} − ${hexPad(segment.vaddr)}) = ${hexPad(walk.fileOffset)}；该地址处的真实文件字节：${walk.targetBytesHex ?? '（不在文件里：位于零填充尾部，文件无对应字节）'}；${
        walk.isPie
          ? 'ET_DYN（PIE / 共享对象）：p_vaddr 与上面的文件偏移都是 ELF 内的链接时值，运行时装载器会给整个映射加上基址（load_bias），所以实际运行地址 = 基址 + 这里的虚拟地址（第 6 章）。'
          : walk.isExec
            ? `ET_EXEC：p_vaddr 在链接时已经固定，运行时不再加基址，${hexPad(target.address)} 这个地址在每个进程里都相同。`
            : '这是当前样本在 ELF 内的地址换算。'
      }`,
    },
    {
      title: '零填充尾部',
      structure: bssProgram
        ? `${programDisplayName(bssProgram)} @ mem [${hexPad(walk.bssZeroStart)}, ${hexPad(walk.bssZeroEnd)})`
        : 'memsz = filesz（无尾部）',
      address: bssProgram ? `${walk.bssTail} B 补零` : '0 B',
      detail: walk.bss
        ? `.bss ${hexPad(walk.bss.addr)} · ${walk.bss.size} B · 装载时清零`
        : '当前样本没有 .bss 节',
      description:
        '可写数据段常常 p_memsz > p_filesz：多出来的区间在文件里不存在，装载器分配内存后清零。.bss 就住在这个零填充尾部。',
      formula: loadStep4Note,
    },
  ];
  const safeStep = Math.max(0, Math.min(steps.length - 1, step));

  type Spec = {
    key: string;
    height: number;
    gap?: boolean;
    detail?: string;
    address?: string;
    render?: (y: number) => ReactNode;
  };

  const phtEnd = Number(elf.header.phoff) + elf.header.phentsize * elf.table.phnum;
  const segStart = Number(segment.vaddr);
  const segEnd = Number(segment.vaddr + segment.memsz);
  const bssStart = walk.bss ? Number(walk.bss.addr) : segEnd;

  const specs: Spec[] = [
    {
      key: 'elf',
      height: 70,
      render: (y) => (
        <TraceNode
          id="elf"
          testId="load-trace"
          x={MAIN_X}
          y={y}
          width={MAIN_W}
          height={70}
          title="ELF 头"
          address="file 0x0"
          tone="data"
          flush
          active={step === 0}
          visited={step > 0}
          lines={[
            `e_phoff ${hexPad(elf.header.phoff)} · phentsize ${elf.header.phentsize} B · phnum ${elf.table.phnum}`,
            `e_type = ${walk.typeLabel}`,
          ]}
        />
      ),
    },
    {
      key: 'pht',
      height: 136,
      render: (y) => (
        <TraceNode
          id="pht"
          testId="load-trace"
          x={MAIN_X}
          y={y}
          width={MAIN_W}
          height={136}
          title="程序头表"
          address={`file ${hexPad(elf.header.phoff)}`}
          tone="data"
          flush
          active={step === 1}
          visited={step > 1}
          lines={[
            `${elf.header.phentsize} B × ${elf.table.phnum} 项`,
            ...shownRows.map(({ program, primary }) => {
              const tags = [
                program.type === 1 ? `PT_LOAD[${program.index}]` : programDisplayName(program),
                program.type === 1 ? shortFlags(program.flags) : '',
                program.index === segment.index ? '← 目标' : primary ? '' : '',
              ]
                .filter(Boolean)
                .join(' · ');
              return clip(tags, 44);
            }),
          ]}
        />
      ),
    },
  ];
  if (segStart > phtEnd) {
    specs.push({
      key: 'gap-file-to-mem',
      height: GAP_HEIGHT,
      gap: true,
      detail: gapLabel(phtEnd, segStart),
      address: `file ${hexPad(BigInt(phtEnd), 4)}`,
    });
  }
  specs.push({
    key: 'mapping',
    height: 86,
    render: (y) => (
      <TraceNode
        id="mapping"
        testId="load-trace"
        x={MAIN_X}
        y={y}
        width={MAIN_W}
        height={86}
        title="目标地址映射"
        address={hexPad(target.address, 16)}
        tone="data"
        flush
        active={step === 2}
        visited={step === 1 || step > 2}
        lines={[
          `落在 ${targetSection}（${target.label}）`,
          `PT_LOAD[${segment.index}] ${hexPad(segment.vaddr)}–${hexPad(segment.vaddr + segment.memsz)}`,
          `p_flags ${shortFlags(segment.flags)} · filesz ${segment.filesz} B / memsz ${segment.memsz} B`,
        ]}
      />
    ),
  });
  specs.push({
    key: 'file-bytes',
    height: 72,
    render: (y) => (
      <TraceNode
        id="file-bytes"
        testId="load-trace"
        x={MAIN_X}
        y={y}
        width={MAIN_W}
        height={72}
        title="文件中的目标字节"
        address={`file ${hexPad(walk.fileOffset)}`}
        tone="code"
        flush
        active={step === 3}
        visited={step === 2 || step > 3}
        lines={[
          `file_offset = ${hexPad(walk.fileOffset)}`,
          walk.targetInsideFile
            ? `字节 ${clip(walk.targetBytesHex ?? '—', 26)}`
            : '不在文件里：位于零填充尾部',
        ]}
      />
    ),
  });
  if (bssStart > segEnd) {
    specs.push({
      key: 'gap-to-bss',
      height: GAP_HEIGHT,
      gap: true,
      detail: gapLabel(segEnd, bssStart),
      address: `mem ${hexPad(BigInt(segEnd), 4)}`,
    });
  }
  specs.push({
    key: 'zero-tail',
    height: 72,
    render: (y) => (
      <TraceNode
        id="zero-tail"
        testId="load-trace"
        x={MAIN_X}
        y={y}
        width={MAIN_W}
        height={72}
        title="零填充尾部 / .bss"
        address={
          bssProgram ? `mem ${hexPad(walk.bssZeroStart)}–${hexPad(walk.bssZeroEnd)}` : '无零填充'
        }
        tone="bss"
        flush
        active={step === 4}
        visited={step > 4}
        lines={[
          bssProgram
            ? `${programDisplayName(bssProgram)} · memsz − filesz = ${bssProgram.memsz - bssProgram.filesz} B`
            : 'memsz = filesz（无尾部）',
          walk.bss
            ? `.bss ${hexPad(walk.bss.addr)} · ${walk.bss.size} B · 装载时清零`
            : '当前样本没有 .bss 节',
        ]}
      />
    ),
  });

  const { placed } = placeSpecs(specs);
  const yOf = (key: string) => placed.find((item) => item.key === key)?.y ?? 0;
  const hOf = (key: string) => placed.find((item) => item.key === key)?.height ?? 0;
  const centerOf = (key: string) => yOf(key) + hOf(key) / 2;
  const midY = (a: number, b: number) => (a + b) / 2;

  const elfC = centerOf('elf');
  const phtY = yOf('pht');
  const mappingC = centerOf('mapping');
  const fileC = centerOf('file-bytes');
  const zeroC = centerOf('zero-tail');

  return (
    <StructureTrace
      testId="load-addressing-view"
      logTestId="load-trace-log"
      targetAddress={steps[safeStep].address}
      steps={steps}
      currentStep={safeStep}
      tone="data"
      controls={controls}
    >
      <svg
        viewBox="0 0 680 544"
        className="mx-auto block h-full w-full"
        role="img"
        aria-label="装载视角连续内存结构图（从上到下）：ELF 头、程序头表、目标地址映射、文件目标字节与零填充尾部，中间不连续区间用灰色块表示"
      >
        {placed.map((item) =>
          item.gap ? (
            <TraceGap
              key={item.key}
              id={item.key}
              testId="load-trace"
              x={MAIN_X}
              y={item.y}
              width={MAIN_W}
              height={item.height}
              label="不相关区间"
              detail={item.detail ?? ''}
              address={item.address}
            />
          ) : (
            <g key={item.key}>{item.render?.(item.y)}</g>
          ),
        )}

        <TraceArrow
          id="elf-to-pht"
          testId="load-trace"
          d={`M ${MAIN_RIGHT} ${elfC} L 465 ${elfC} L 465 ${phtY + 20} L ${MAIN_RIGHT} ${phtY + 20}`}
          label={`e_phoff + i×${elf.header.phentsize}`}
          labelX={469}
          labelY={elfC - 6}
          labelAnchor="start"
          number={1}
          badgeX={465}
          badgeY={phtY + 20}
          color={TRACE_TONES.data}
          active={step <= 1}
          visible
        />
        <TraceArrow
          id="pht-to-mapping"
          testId="load-trace"
          d={`M ${MAIN_RIGHT} ${phtY + 80} L 518 ${phtY + 80} L 518 ${mappingC} L ${MAIN_RIGHT} ${mappingC}`}
          label="p_vaddr ≤ addr < +memsz"
          labelX={522}
          labelY={midY(phtY + 80, mappingC)}
          labelAnchor="start"
          number={2}
          badgeX={518}
          badgeY={mappingC}
          color={TRACE_TONES.data}
          active={step === 1}
          visible={step >= 1}
        />
        <TraceArrow
          id="mapping-to-file"
          testId="load-trace"
          d={`M ${MAIN_RIGHT} ${mappingC + 20} L 575 ${mappingC + 20} L 575 ${fileC} L ${MAIN_RIGHT} ${fileC}`}
          label="file_offset"
          labelX={579}
          labelY={midY(mappingC + 20, fileC) - 4}
          labelAnchor="start"
          number={3}
          badgeX={575}
          badgeY={fileC}
          color={TRACE_TONES.code}
          active={step === 2}
          visible={step >= 2}
        />
        <TraceArrow
          id="pht-to-zero"
          testId="load-trace"
          d={`M ${MAIN_RIGHT} ${phtY + 110} L 652 ${phtY + 110} L 652 ${zeroC} L ${MAIN_RIGHT} ${zeroC}`}
          label="memsz − filesz"
          labelX={648}
          labelY={midY(phtY + 110, zeroC)}
          labelAnchor="end"
          number={4}
          badgeX={652}
          badgeY={zeroC}
          color={TRACE_TONES.bss}
          active={step === 4}
          visible={step >= 4}
        />
      </svg>
    </StructureTrace>
  );
}
