import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { BookOpen } from 'lucide-react';
import type { ParsedElf } from '../../core/elf';
import { formatProgramFlags } from '../../core/elf';
import { SectionHeading } from '../../components/Feedback';
import { StepControls } from '../../components/WalkthroughUi';
import { hexPad } from '../../lib/format';
import { LoadAddressingDiagram } from './AddressingDiagrams';
import { programDisplayName } from './viewModel';
import { buildLoadWalkthrough } from './walkthroughModel';

const STEPS = ['ELF 头', '找 PT_LOAD', '映射规则', '反推偏移', '零填充尾部'];

function flagsText(flags: number): string {
  return formatProgramFlags(flags).trim() || '—';
}

export function LoadViewWalkthrough({
  elf,
  bytes,
  onSelectSegment,
}: {
  elf: ParsedElf;
  bytes: Uint8Array;
  onSelectSegment: (index: number) => void;
}) {
  const walk = useMemo(() => buildLoadWalkthrough(elf, bytes), [elf, bytes]);
  const [step, setStep] = useState(0);

  if (!walk) return null;

  const { target, segment } = walk;
  const segmentName = programDisplayName(segment);

  const changeStep = (next: number) => {
    setStep(Math.max(0, Math.min(STEPS.length - 1, next)));
    onSelectSegment(segment.index);
  };

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="装载视角：从 ELF 头找到段"
      data-testid="load-walkthrough"
    >
      <SectionHeading
        eyebrow="03 · Loading view"
        title="装载视角：从 ELF 头一步步找到内存里的代码"
        description="内核和动态链接器不看节头表，只看程序头表。下面从 ELF 头出发，找到目标地址落在哪个 PT_LOAD、在文件哪个偏移、映射到哪个虚拟地址，以及权限是什么。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            System V gABI 4.1 · Ch.5
          </span>
        }
      />

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="mono-chip">
          追踪目标：{target.label} = {hexPad(target.address, 16)}
        </span>
        {target.section && (
          <span className="rounded-md border border-code/35 bg-code/10 px-2 py-1 font-mono text-[11px] text-code">
            落在 {target.section.name}
          </span>
        )}
        <span className="rounded-md border border-data/30 bg-data/10 px-2 py-1 font-mono text-[11px] text-data">
          匹配段 {segmentName}
        </span>
        <span className="text-[11.5px] leading-5 text-muted">
          内核 / ld.so 只读程序头表，不读节头表；这里用“节”只是事后交叉验证。
        </span>
      </div>

      <LoadAddressingDiagram
        elf={elf}
        walk={walk}
        step={step}
        controls={
          <StepControls
            steps={STEPS}
            step={step}
            onChange={changeStep}
            ariaLabel="装载视角演示步骤"
          />
        }
      />

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/45 p-3.5"
        data-testid="load-program-table"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[11px] font-semibold text-paper">
            当前文件的 PT_LOAD（{walk.loadPrograms.length} 个）
          </p>
          <p className="font-mono text-[10px] text-muted">
            高亮行是追踪目标所在的段；点击任意行可同步到下方视角透镜
          </p>
        </div>
        <div className="mt-2.5 overflow-x-auto">
          <div className="min-w-[660px]">
            <div className="grid grid-cols-[112px_58px_82px_82px_92px_minmax(0,1fr)] gap-2 border-b border-line/70 bg-surface-2/70 px-3 py-2 font-mono text-[10px] tracking-wider text-muted">
              <span>段</span>
              <span>权限</span>
              <span>p_offset</span>
              <span>p_vaddr</span>
              <span>p_filesz</span>
              <span>p_memsz</span>
            </div>
            {walk.loadPrograms.map((program) => {
              const matched = program.index === segment.index;
              const tail = program.memsz - program.filesz;
              return (
                <button
                  key={program.index}
                  type="button"
                  data-load-table-row={program.index}
                  data-target={matched ? 'true' : undefined}
                  onClick={() => onSelectSegment(program.index)}
                  className={clsx(
                    'grid w-full grid-cols-[112px_58px_82px_82px_92px_minmax(0,1fr)] items-center gap-2 border-b border-line/40 px-3 py-1.5 text-left font-mono text-[10.5px] transition-colors last:border-b-0',
                    matched
                      ? 'bg-data/10 text-paper hover:bg-data/15'
                      : 'text-muted hover:bg-surface-2/60 hover:text-paper',
                  )}
                >
                  <span
                    className={
                      matched ? 'flex items-center gap-1.5 font-semibold text-data' : undefined
                    }
                  >
                    <span>{programDisplayName(program)}</span>
                    {matched && (
                      <span className="rounded border border-data/40 bg-data/10 px-1 text-[9px]">
                        追踪中
                      </span>
                    )}
                  </span>
                  <span>{flagsText(program.flags)}</span>
                  <span>{hexPad(program.offset)}</span>
                  <span>{hexPad(program.vaddr)}</span>
                  <span>{program.filesz.toString()}</span>
                  <span className={tail > 0n ? 'text-bss' : undefined}>
                    {program.memsz.toString()}
                    {tail > 0n && (
                      <span className="ml-1 text-[9px]">(+{tail.toString()} 补零)</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted"
        data-testid="load-walkthrough-note"
      >
        <span className="font-mono text-[10.5px] font-semibold text-data">其它程序头怎么读？</span>{' '}
        仍然是 <span className="font-mono text-paper/85">e_phoff → 第 i 个程序头 → p_type</span>
        ，只是换一个 p_type 看它的专用字段：
        {walk.interp && (
          <>
            {' '}
            <span className="font-mono text-paper/85">
              PT_INTERP[{walk.interp.program.index}]
            </span>{' '}
            指向{' '}
            {walk.interp.path ? (
              <span className="font-mono text-paper/85">{walk.interp.path}</span>
            ) : (
              '动态加载器路径'
            )}
            ；
          </>
        )}
        {walk.dynamic && (
          <>
            {' '}
            <span className="font-mono text-paper/85">
              PT_DYNAMIC[{walk.dynamic.program.index}]
            </span>{' '}
            指向{' '}
            <span className="font-mono text-paper/85">
              {walk.dynamic.section?.name ?? '.dynamic'}
            </span>{' '}
            @ <span className="font-mono text-paper/85">{hexPad(walk.dynamic.program.vaddr)}</span>
            ；
          </>
        )}
        {!walk.interp && !walk.dynamic && (
          <>当前样本是静态可执行文件，没有 PT_INTERP / PT_DYNAMIC；</>
        )}
        还有 PT_NOTE、PT_GNU_STACK、PT_GNU_RELRO 等，完整 p_type 列表与字段见 System V gABI 4.1 Ch.5
        或 <span className="font-mono text-paper/85">readelf -l</span>
        。同一批节如何按页合并进这些段，见下方文件地图的 PT_LOAD 叠层。
      </div>
    </section>
  );
}
