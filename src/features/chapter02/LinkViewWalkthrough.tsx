import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import clsx from 'clsx';
import { BookOpen } from 'lucide-react';
import type { ParsedElf } from '../../core/elf';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import {
  buildLinkWalkthrough,
  linkTargetOptions,
  type LinkTargetKey,
} from './walkthroughModel';
import { FormulaBox, StepControls, ValueTile } from '../../components/WalkthroughUi';

const STEPS = ['ELF 头', '节头表项', '读名字', '内容与地址', '关联节'];

function shortFlags(flags: string[]): string {
  return flags.length > 0
    ? flags.map((flag) => flag.replace(/^SHF_/, '')).join(' | ')
    : '无';
}

export function LinkViewWalkthrough({
  elf,
  bytes,
  onSelectSection,
}: {
  elf: ParsedElf;
  bytes: Uint8Array;
  onSelectSection: (index: number) => void;
}) {
  const options = useMemo(() => linkTargetOptions(elf), [elf]);
  const [targetKey, setTargetKey] = useState<LinkTargetKey>(options[0]?.key ?? 'text');
  const [step, setStep] = useState(0);
  const activeOption = options.find((option) => option.key === targetKey) ?? options[0];
  const walk = useMemo(
    () => buildLinkWalkthrough(elf, bytes, activeOption.name),
    [elf, bytes, activeOption.name],
  );

  const changeTarget = (nextKey: LinkTargetKey) => {
    setTargetKey(nextKey);
    const nextOption = options.find((option) => option.key === nextKey) ?? options[0];
    const nextSection = elf.sections.find((section) => section.name === nextOption.name);
    if (nextSection) onSelectSection(nextSection.index);
  };

  const changeStep = (next: number) => {
    setStep(Math.max(0, Math.min(STEPS.length - 1, next)));
    if (walk) onSelectSection(walk.target.index);
  };

  if (!walk) {
    return (
      <section className="panel p-5 sm:p-6" aria-label="链接视角" data-testid="link-walkthrough">
        <SectionHeading
          eyebrow="02 · Linking view"
          title="链接视角：从 ELF 头一步步找到节"
          description="当前样本里没有可用于演示的节头表项，可以切换到 hello_pie 或 hello.o 继续。"
        />
      </section>
    );
  }

  const { target } = walk;
  const shstrtab = walk.shstrtab;
  const featuredSymbols = [...walk.definedSymbols].sort((a, b) =>
    a.name === 'main' ? -1 : b.name === 'main' ? 1 : 0,
  );
  const symbolNames = featuredSymbols.map((symbol) => symbol.name);
  const symbolNamesShort =
    symbolNames.length > 3
      ? `${symbolNames.slice(0, 3).join('、')} 等`
      : symbolNames.join('、');
  const relocSummary = walk.relocationSections
    .map(({ section, entryCount }) => `${section.name} × ${entryCount} 条`)
    .join(' · ');
  const dynamicSummary = walk.dynamicHits
    .map((hit) => `${hit.sectionName} × ${hit.count} 条`)
    .join(' · ');

  let title = '';
  let description = '';
  let tiles: ReactNode = null;
  let bottom: ReactNode = null;

  if (step === 0) {
    title = '在 ELF 头里找到节头表';
    description =
      'ELF 头不存节的内容，只存“目录的目录”：节头表从哪开始、每项多少字节、共多少项，以及节名字符串表是第几项。先读这四个字段。';
    tiles = (
      <>
        <ValueTile
          label="e_shoff"
          value={hexPad(elf.header.shoff)}
          hint={`节头表起点（${elf.header.shoff}）`}
          tone="code"
        />
        <ValueTile
          label="e_shentsize"
          value={`${elf.header.shentsize} B`}
          hint={`每个 ${elf.header.classLabel === 'ELF64' ? 'Elf64_Shdr' : 'Elf32_Shdr'} 的大小`}
        />
        <ValueTile
          label="e_shnum"
          value={String(walk.sectionCount)}
          hint="节头数量（含 0 号空节）"
        />
        <ValueTile
          label="e_shstrndx"
          value={shstrtab ? `[${shstrtab.index}] ${shstrtab.name ?? '.shstrtab'}` : String(elf.table.shstrndx)}
          hint="节名字符串表索引"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="link-step-formula">
        第 i 个节头的位置 = e_shoff + i × e_shentsize = {hexPad(elf.header.shoff)} + i ×{' '}
        {hexPad(elf.header.shentsize)}；整张节头表占 {walk.sectionCount} × {elf.header.shentsize} ={' '}
        {walk.sectionHeaderTableSize.toLocaleString('en-US')} B。
      </FormulaBox>
    );
  } else if (step === 1) {
    title = `找到 ${target.name} 的节头表项`;
    description =
      '从 0 开始数到目标节的索引，代入公式得到节头在文件中的位置。sh_name 不是名字本身，而是名字在 .shstrtab 里的字节偏移；sh_type 与 sh_flags 说明它是什么、会不会进入内存。';
    tiles = (
      <>
        <ValueTile label="目标节" value={`${target.name} #${target.index}`} hint="节索引从 0 开始" tone="code" />
        <ValueTile
          label="节头位置"
          value={hexPad(walk.tableEntryOffset)}
          hint={`${hexPad(elf.header.shoff)} + ${target.index} × ${hexPad(elf.header.shentsize)}`}
        />
        <ValueTile
          label="sh_name"
          value={hexPad(target.nameOffset)}
          hint={`→ ${shstrtab?.name ?? '.shstrtab'} 的字节偏移`}
        />
        <ValueTile
          label="sh_type / sh_flags"
          value={walk.typeLabel}
          hint={`${shortFlags(walk.flags)}（0x${target.flags.toString(16)}）`}
        />
      </>
    );
    bottom = (
      <FormulaBox testId="link-step-formula">
        sh_name = {hexPad(target.nameOffset)} 只是偏移：下一步用{' '}
        {shstrtab ? `${shstrtab.name} 的 sh_offset + sh_name` : '.shstrtab.sh_offset + sh_name'} 去读真正的节名。
      </FormulaBox>
    );
  } else if (step === 2) {
    title = '用 sh_name 到 .shstrtab 里读出名字';
    description =
      '把 .shstrtab 的 sh_offset 加上 sh_name，从那个文件偏移开始读到 00 为止，得到的就是节名。名字只在文件里存一份，所有节头通过 sh_name 偏移共享它。';
    tiles =
      shstrtab && walk.nameFileOffset !== undefined ? (
        <>
          <ValueTile
            label={shstrtab.name ?? '.shstrtab'}
            value={`#${shstrtab.index}`}
            hint={`sh_offset ${hexPad(shstrtab.offset)} · ${shstrtab.size} B`}
          />
          <ValueTile
            label="绝对文件偏移"
            value={`${hexPad(shstrtab.offset)} + ${hexPad(target.nameOffset)} = ${hexPad(walk.nameFileOffset)}`}
            hint="shstrtab.sh_offset + sh_name"
          />
          <ValueTile
            label="读到的字节"
            value={walk.nameBytesHex ?? '—'}
            hint={`${walk.nameByteLength} 个字符 + 结尾 00`}
            tone="code"
          />
          <ValueTile label="解码结果" value={`"${target.name}"`} hint={`${walk.nameByteLength} 字节节名`} tone="code" />
        </>
      ) : (
        <>
          <ValueTile label="目标节" value={`${target.name} #${target.index}`} />
          <ValueTile label="sh_name" value={hexPad(target.nameOffset)} />
          <ValueTile label="节名字符串表" value="不可用" hint="e_shstrndx 无效或未指向 STRTAB" />
          <ValueTile label="解码结果" value={`"${target.name}"`} tone="code" />
        </>
      );
    bottom = (
      <FormulaBox testId="link-step-formula">
        {shstrtab && walk.nameFileOffset !== undefined ? (
          <>
            {shstrtab.name}[{hexPad(target.nameOffset)}..] = {walk.nameBytesHex ?? '—'} →{' '}
            {`"${target.name}"`}；其它节名（.rodata、.symtab、.rela.*…）同样查这张表。
          </>
        ) : (
          <>sh_name 是 .shstrtab 内的偏移；节名解码为 {`"${target.name}"`}。</>
        )}
      </FormulaBox>
    );
  } else if (step === 3) {
    title = '定位节的内容与虚拟地址';
    description =
      'sh_offset 与 sh_size 给出节在文件里的字节范围；sh_addr 是链接后的虚拟地址。只有带 SHF_ALLOC 的节才进入内存；.o 目标文件里的 sh_addr 一律为 0，等链接器分配。';
    const fileRangeLabel = walk.isNobits
      ? '无（SHT_NOBITS）'
      : walk.fileEnd > walk.fileStart
        ? `${hexPad(walk.fileStart)} – ${hexPad(walk.fileEnd)}`
        : '空节（0 B）';
    tiles = (
      <>
        <ValueTile
          label="文件范围"
          value={fileRangeLabel}
          hint={`sh_offset ${hexPad(target.offset)} · sh_size ${target.size} B`}
          tone="code"
        />
        <ValueTile
          label="sh_addr"
          value={hexPad(target.addr)}
          hint={
            walk.isEtRel
              ? 'ET_REL：尚未分配地址'
              : target.addr === 0n
                ? '未映射到虚拟地址'
                : '链接后的虚拟地址'
          }
        />
        <ValueTile
          label="sh_flags"
          value={shortFlags(walk.flags) || '无'}
          hint={`0x${target.flags.toString(16)} · ${(target.flags & 0x2n) !== 0n ? '会进入内存' : '不进入内存'}`}
        />
        <ValueTile
          label="sh_type"
          value={walk.typeLabel}
          hint={walk.isNobits ? '不占文件字节' : '文件里有字节'}
        />
      </>
    );
    let bottomText: string;
    if (walk.isEtRel) {
      bottomText = `ET_REL 的 sh_addr = 0：地址要等链接器把多个输入节合并后统一分配。现在能确定的是文件范围 [sh_offset, sh_offset + sh_size) = ${hexPad(walk.fileStart)} – ${hexPad(walk.fileEnd)}。`;
    } else if (walk.isNobits) {
      bottomText = `SHT_NOBITS：sh_offset 只是占位，文件里没有这 ${target.size} 字节；装载器按所在的 PT_LOAD 在内存里补零（见 03 装载视角与 06 .bss）。`;
    } else if (walk.contrastData) {
      bottomText = `sh_addr 不一定等于 sh_offset：${target.name} 的 sh_addr = ${hexPad(target.addr)}、sh_offset = ${hexPad(target.offset)}；同文件的 .data 则是 sh_addr ${hexPad(walk.contrastData.addr)}、sh_offset ${hexPad(walk.contrastData.offset)}——地址由段布局与链接脚本决定。`;
    } else if (walk.addressEqualsOffset) {
      bottomText = `当前样本里 ${target.name} 的 sh_addr = sh_offset = ${hexPad(target.addr)}；这是链接布局的结果，不是规则，地址由 PT_LOAD 与链接脚本决定（第 5、6 章）。`;
    } else {
      bottomText = `${target.name} 的 sh_offset = ${hexPad(target.offset)}（文件位置）与 sh_addr = ${hexPad(target.addr)}（虚拟地址）不同；下一步在装载视角看它们如何通过 PT_LOAD 换算。`;
    }
    bottom = <FormulaBox testId="link-step-formula">{bottomText}</FormulaBox>;
  } else {
    title = '顺着 sh_link / sh_info 看关联节';
    description =
      'sh_link 指向配套的表（如符号表 → 字符串表、重定位节 → 符号表），sh_info 指向它作用的对象（如重定位节 → 被修补的节）。链接器与动态链接器正是沿这些指针找到所需的表。';
    tiles = (
      <>
        <ValueTile
          label="sh_link"
          value={walk.linkSection ? `#${walk.linkSection.index} ${walk.linkSection.name}` : `${target.link}（无）`}
          hint="配套表"
        />
        <ValueTile
          label="sh_info"
          value={walk.infoSection ? `#${walk.infoSection.index} ${walk.infoSection.name}` : `${target.info}（无）`}
          hint="作用对象 / 附加信息"
        />
        <ValueTile
          label="修补这里的重定位"
          value={relocSummary || dynamicSummary || '无'}
          hint={
            relocSummary
              ? `${walk.relocationEntryTotal} 条静态重定位，等链接器应用`
              : dynamicSummary
                ? 'r_offset 落在本节的地址范围，运行时由 ld.so 处理'
                : '已经链接完成，或目标节没有可修补内容'
          }
          tone={relocSummary || dynamicSummary ? 'data' : 'default'}
        />
        <ValueTile
          label="在此定义的符号"
          value={symbolNames.length > 0 ? symbolNamesShort : '—'}
          hint={symbolNames.length > 0 ? '.symtab / .dynsym 中 sectionIndex 指向本节' : '没有命名符号'}
        />
      </>
    );
    let relatedNote: ReactNode;
    if (walk.relocationSections.length > 0) {
      relatedNote = (
        <>
          {relocSummary}
          {walk.relocationSamples.length > 0
            ? `（例如 ${walk.relocationSamples.slice(0, 3).join('、')}）`
            : ''}
          ：sh_info 指向 {target.name}，这些位置还没被改写，等链接器按第 4 章规则打补丁。
        </>
      );
    } else if (walk.dynamicHits.length > 0) {
      const firstHit = walk.dynamicHits[0];
      relatedNote = (
        <>
          {dynamicSummary} 的 r_offset 落在 {target.name} 的地址范围
          {firstHit?.sampleOffset !== undefined
            ? `（如 ${firstHit.sampleType ?? '重定位'} @ ${hexPad(firstHit.sampleOffset)}）`
            : ''}
          ：这些槽由 ld.so 在装载时填写（第 7 章）。
        </>
      );
    } else if (walk.isEtRel) {
      relatedNote = `当前样本里没有重定位节直接指向 ${target.name}，也没有命名符号定义在这里；可以切换目标节，或换到已链接的样本看关联。`;
    } else if (symbolNames.length > 0) {
      relatedNote = `已经链接完成：静态 .rela.* 已被链接器应用并移除（readelf -r 只剩动态重定位节）。.symtab 中有 ${symbolNames.length} 个符号定义在 ${target.name}（${symbolNamesShort}），只服务调试与回溯。`;
    } else {
      relatedNote = `节头里没有 sh_link / sh_info 关联，也没有重定位或符号指向 ${target.name}。`;
    }
    bottom = (
      <FormulaBox testId="link-step-formula" className="min-h-[64px]">
        {relatedNote}
      </FormulaBox>
    );
  }

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="链接视角：从 ELF 头找到节"
      data-testid="link-walkthrough"
    >
      <SectionHeading
        eyebrow="02 · Linking view"
        title="链接视角：从 ELF 头一步步找到 .text"
        description="编译器和链接器不读程序头表，而是通过节头表逐项找到节。下面以当前样本的 .text 为例，也可以切到 .data 对比；每一步的数值都实时读自真实 ELF 字节，其它节完全同理。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            System V gABI 4.1 · Ch.4
          </span>
        }
      />

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted">演示目标</span>
          <div
            className="flex rounded-lg border border-line bg-ink/60 p-0.5"
            role="group"
            aria-label="选择链接视角演示目标"
          >
            {options.map((option) => (
              <button
                key={option.key}
                type="button"
                aria-pressed={option.key === activeOption.key}
                onClick={() => changeTarget(option.key)}
                className={clsx(
                  'rounded-md px-2.5 py-1 text-[11px] transition-colors',
                  option.key === activeOption.key
                    ? 'bg-code/15 text-code'
                    : 'text-muted hover:text-paper',
                )}
              >
                <span className="font-mono">{option.name}</span>
                <span className="ml-1.5 text-[10px] opacity-75">{option.label}</span>
              </button>
            ))}
          </div>
        </div>
        <span className="mono-chip">
          目标节 #{target.index} · {target.name} · sh_size {target.size.toString()} B
        </span>
      </div>

      <div className="mt-4 min-h-[700px] rounded-2xl border border-line/80 bg-ink/50 p-4 sm:min-h-[518px] sm:p-5 md:min-h-[432px] xl:min-h-[362px]" data-testid="link-walkthrough-step">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[10px] text-code">
            第 {step + 1} / {STEPS.length} 步
          </span>
          <h3 className="text-[15px] font-semibold text-paper">{title}</h3>
        </div>
        <p className="mt-2 min-h-[48px] text-[12.5px] leading-6 text-muted">{description}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{tiles}</div>
        <div className="mt-3">{bottom}</div>
        <StepControls
          steps={STEPS}
          step={step}
          onChange={changeStep}
          ariaLabel="链接视角演示步骤"
        />
      </div>

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted"
        data-testid="link-walkthrough-note"
      >
        <span className="font-mono text-[10.5px] font-semibold text-rodata">其它节怎么查？</span>{' '}
        套路完全一样：{' '}
        <span className="font-mono text-paper/85">
          e_shoff → 第 i 个节头 → sh_name 查 .shstrtab → sh_offset / sh_size / sh_addr → sh_link / sh_info
        </span>
        。.rodata、.bss、.symtab、.rela.*、.dynamic 都不例外；字段定义与完整 sh_type 列表见 System V
        gABI 4.1 Ch.4，或直接对照 <span className="font-mono text-paper/85">readelf -S</span>。链接器随后把这些节合并成输出节、解析符号并应用重定位（第 4 章）。
      </div>
    </section>
  );
}
