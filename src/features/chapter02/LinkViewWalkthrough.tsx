import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { BookOpen } from 'lucide-react';
import type { ParsedElf } from '../../core/elf';
import { SectionHeading } from '../../components/Feedback';
import { StepControls } from '../../components/WalkthroughUi';
import { LinkAddressingDiagram } from './AddressingDiagrams';
import { buildLinkWalkthrough, linkTargetOptions, type LinkTargetKey } from './walkthroughModel';

const STEPS = ['ELF 头', '节头表项', '读名字', '内容与地址', '关联节'];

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
          description="当前文件里没有可用于演示的节头表项。"
        />
      </section>
    );
  }

  const { target } = walk;

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="链接视角：从 ELF 头找到节"
      data-testid="link-walkthrough"
    >
      <SectionHeading
        eyebrow="02 · Linking view"
        title={`链接视角：从 ELF 头一步步找到 ${target.name}`}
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
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
            演示目标
          </span>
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

      <LinkAddressingDiagram
        elf={elf}
        walk={walk}
        step={step}
        controls={
          <StepControls
            steps={STEPS}
            step={step}
            onChange={changeStep}
            ariaLabel="链接视角演示步骤"
          />
        }
      />

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted"
        data-testid="link-walkthrough-note"
      >
        <span className="font-mono text-[10.5px] font-semibold text-rodata">其它节怎么查？</span>{' '}
        套路完全一样：{' '}
        <span className="font-mono text-paper/85">
          e_shoff → 第 i 个节头 → sh_name 查 .shstrtab → sh_offset / sh_size / sh_addr → sh_link /
          sh_info
        </span>
        。.rodata、.bss、.symtab、.rela.*、.dynamic 都不例外；字段定义与完整 sh_type 列表见 System V
        gABI 4.1 Ch.4，或直接对照 <span className="font-mono text-paper/85">readelf -S</span>
        。链接器随后把这些节合并成输出节、解析符号并应用重定位（第 4 章）。
      </div>
    </section>
  );
}
