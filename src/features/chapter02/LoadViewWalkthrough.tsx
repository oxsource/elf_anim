import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowRight, BookOpen } from 'lucide-react';
import type { ParsedElf } from '../../core/elf';
import { formatProgramFlags } from '../../core/elf';
import { RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { programDisplayName } from './viewModel';
import { buildLoadWalkthrough } from './walkthroughModel';
import { FormulaBox, StepControls, ValueTile } from '../../components/WalkthroughUi';

const STEPS = ['ELF 头', '找 PT_LOAD', '映射规则', '反推偏移', '零填充尾部'];

function permissionLabel(flags: number): string {
  const parts: string[] = [];
  if (flags & 4) parts.push('可读');
  if (flags & 2) parts.push('可写');
  if (flags & 1) parts.push('可执行');
  return parts.join(' + ') || '无权限';
}

function flagsText(flags: number): string {
  return formatProgramFlags(flags).trim() || '—';
}

export function LoadViewWalkthrough({
  elf,
  bytes,
  onSelectSegment,
  onSwitchArtifact,
}: {
  elf: ParsedElf;
  bytes: Uint8Array;
  onSelectSegment: (index: number) => void;
  onSwitchArtifact: (path: string) => void;
}) {
  const walk = useMemo(() => buildLoadWalkthrough(elf, bytes), [elf, bytes]);
  const [step, setStep] = useState(0);

  if (!walk) {
    return (
      <section className="panel p-5 sm:p-6" aria-label="装载视角：从 ELF 头找到段" data-testid="load-walkthrough">
        <SectionHeading
          eyebrow="03 · Loading view"
          title="装载视角：从 ELF 头一步步找到内存里的代码"
          description="内核和动态链接器不看节头表，只看程序头表。下面从 ELF 头出发，找到目标地址落在哪个 PT_LOAD、如何映射到内存。"
          right={
            <span className="mono-chip">
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              System V gABI 4.1 · Ch.5
            </span>
          }
        />
        <div
          className="mt-5 rounded-2xl border border-dashed border-line-strong bg-ink/45 p-4 sm:p-5"
          data-testid="load-etrel-fallback"
        >
          <div className="flex flex-wrap items-center gap-2">
            <RealBadge>真实产物 · ET_REL</RealBadge>
            <span className="mono-chip">
              e_phoff = {hexPad(elf.header.phoff)} · e_phentsize = {elf.header.phentsize} · e_phnum ={' '}
              {elf.table.phnum}
            </span>
          </div>
          <p className="mt-3 text-[13px] leading-6 text-paper/90">
            当前样本是 ET_REL 目标文件：<span className="font-mono">e_phoff = 0</span>、
            <span className="font-mono">e_phnum = 0</span>，没有程序头表，也就没有可供装载的 PT_LOAD。
            目标文件只参与链接——等链接器把它和其它 .o / .a 合并成可执行文件或共享库时，才会写出程序头表（第 4
            章）。
          </p>
          <p className="mt-2 text-[12px] leading-6 text-muted">
            上方的链接视角依然适用：ET_REL 有完整的节头表、符号表与 .rela.* 重定位节。想看装载流程，可以切到带真实程序头表的可执行样本。
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="load-switch-to-hello-pie"
              onClick={() => onSwitchArtifact('hello/hello_pie')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
            >
              切到 hello_pie 看装载视角
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="text-[11.5px] text-muted">hello_pie 是带真实程序头表的动态 PIE 可执行文件。</span>
          </div>
        </div>
      </section>
    );
  }

  const { target, segment } = walk;
  const segmentName = programDisplayName(segment);

  const changeStep = (next: number) => {
    setStep(Math.max(0, Math.min(STEPS.length - 1, next)));
    onSelectSegment(segment.index);
  };

  let title = '';
  let description = '';
  let tiles: ReactNode = null;
  let bottom: ReactNode = null;

  if (step === 0) {
    title = '在 ELF 头里找到程序头表';
    description =
      '装载器先读 ELF 头的这四个字段：程序头表在哪、每项多大、共几项，以及文件类型是什么（决定运行时要不要给地址加基址）。';
    tiles = (
      <>
        <ValueTile
          label="e_phoff"
          value={hexPad(elf.header.phoff)}
          hint={`程序头表起点（${elf.header.phoff}）`}
          tone="data"
        />
        <ValueTile
          label="e_phentsize"
          value={`${elf.header.phentsize} B`}
          hint={`每个 ${elf.header.classLabel === 'ELF64' ? 'Elf64_Phdr' : 'Elf32_Phdr'} 的大小`}
        />
        <ValueTile label="e_phnum" value={String(elf.table.phnum)} hint="程序头条目数" />
        <ValueTile
          label="e_type"
          value={walk.typeLabel}
          hint={
            walk.isPie
              ? 'ET_DYN：运行时由装载器选择基址'
              : walk.isExec
                ? 'ET_EXEC：地址在链接时已固定'
                : '其它文件类型'
          }
        />
      </>
    );
    bottom = (
      <FormulaBox testId="load-step-formula">
        第 i 个程序头的位置 = e_phoff + i × e_phentsize = {hexPad(elf.header.phoff)} + i ×{' '}
        {hexPad(elf.header.phentsize)}；整张程序头表占 {elf.table.phnum} × {elf.header.phentsize} ={' '}
        {walk.programHeaderTableSize.toLocaleString('en-US')} B。
      </FormulaBox>
    );
  } else if (step === 1) {
    title = '逐个读程序头，找包含目标的 PT_LOAD';
    description =
      '每个程序头以 p_type 开头。只有 PT_LOAD（类型 1）的字节会被映射进内存；在 PT_LOAD 中找满足 p_vaddr ≤ 目标地址 < p_vaddr + p_memsz 的那一项。';
    tiles = (
      <>
        <ValueTile
          label="追踪目标"
          value={hexPad(target.address, 16)}
          hint={`${target.label}${target.section ? ` · 落在 ${target.section.name}` : ''}`}
          tone="code"
        />
        <ValueTile
          label="匹配段"
          value={segmentName}
          hint={`p_type = PT_LOAD（1）· 第 ${segment.index} 项`}
          tone="data"
        />
        <ValueTile
          label="表内位置"
          value={hexPad(walk.segmentTableEntryOffset)}
          hint={`${hexPad(elf.header.phoff)} + ${segment.index} × ${hexPad(elf.header.phentsize)}`}
        />
        <ValueTile
          label="内存范围"
          value={`${hexPad(segment.vaddr)} – ${hexPad(segment.vaddr + segment.memsz)}`}
          hint="p_vaddr – p_vaddr + p_memsz"
          tone="data"
        />
      </>
    );
    bottom = (
      <FormulaBox testId="load-step-formula">
        p_vaddr ≤ 目标 &lt; p_vaddr + p_memsz：{hexPad(segment.vaddr)} ≤ {hexPad(target.address)} &lt;{' '}
        {hexPad(segment.vaddr + segment.memsz)} ✓；p_flags = 0x{segment.flags.toString(16)} →{' '}
        {flagsText(segment.flags)}（{permissionLabel(segment.flags)}）。
      </FormulaBox>
    );
  } else if (step === 2) {
    title = '文件范围怎样变成内存范围';
    description =
      'p_offset 开始的 p_filesz 个字节被映射到从 p_vaddr 开始的内存；p_memsz 超出 p_filesz 的部分在文件里没有来源，装载时补零。p_flags 成为页权限，p_align 规定对齐。';
    tiles = (
      <>
        <ValueTile
          label="文件范围"
          value={`${hexPad(segment.offset)} – ${hexPad(segment.offset + segment.filesz)}`}
          hint={`p_offset ${hexPad(segment.offset)} · p_filesz ${segment.filesz} B`}
          tone="code"
        />
        <ValueTile
          label="映射到的内存"
          value={`${hexPad(segment.vaddr)} – ${hexPad(segment.vaddr + segment.filesz)}`}
          hint={`p_vaddr ${hexPad(segment.vaddr)} · 映射 ${segment.filesz} B`}
          tone="data"
        />
        <ValueTile
          label="零填充尾部"
          value={`${walk.zeroTail} B`}
          hint={`p_memsz − p_filesz = ${segment.memsz} − ${segment.filesz}`}
          tone={walk.zeroTail > 0n ? 'bss' : 'default'}
        />
        <ValueTile
          label="p_flags / p_align"
          value={`${flagsText(segment.flags)} · ${hexPad(segment.align)}`}
          hint={`对齐 ${walk.alignOk ? '✓' : '✗'}：vaddr mod align = ${hexPad(walk.vaddrMod)}，offset mod align = ${hexPad(walk.offsetMod)}`}
        />
      </>
    );
    bottom = (
      <FormulaBox testId="load-step-formula">
        文件偏移 p_offset + x ⇄ 虚拟地址 p_vaddr + x（0 ≤ x &lt; p_filesz）。p_memsz 覆盖 [
        {hexPad(segment.vaddr)}, {hexPad(segment.vaddr + segment.memsz)})；其中 [
        {hexPad(segment.vaddr + segment.filesz)}, {hexPad(segment.vaddr + segment.memsz)}) 没有文件字节，装载时清零。
      </FormulaBox>
    );
  } else if (step === 3) {
    title = '从目标地址反推文件偏移';
    description =
      '目标地址落在哪个 PT_LOAD 确定后，虚拟地址与文件偏移就能互相换算：这也是装载器把内存访问落到文件字节上的依据。';
    const sectionDelta = target.section ? target.address - target.section.addr : undefined;
    tiles = (
      <>
        <ValueTile
          label="目标地址"
          value={hexPad(target.address, 16)}
          hint={target.label}
          tone="code"
        />
        <ValueTile
          label="段内偏移"
          value={hexPad(walk.targetDelta)}
          hint="目标地址 − p_vaddr"
        />
        <ValueTile
          label="文件偏移"
          value={hexPad(walk.fileOffset)}
          hint="p_offset + 段内偏移"
          tone="code"
        />
        <ValueTile
          label="所在节"
          value={
            target.section && sectionDelta !== undefined
              ? `${target.section.name} + ${hexPad(sectionDelta)}`
              : '—'
          }
          hint={
            target.section
              ? `节头表里 sh_addr = ${hexPad(target.section.addr)}，与段映射互相印证`
              : '没有已分配节覆盖这里'
          }
        />
      </>
    );
    bottom = (
      <>
        <FormulaBox testId="load-step-formula">
          file_offset = p_offset + (address − p_vaddr) = {hexPad(segment.offset)} + (
          {hexPad(target.address)} − {hexPad(segment.vaddr)}) = {hexPad(walk.fileOffset)}
          <br />
          该地址处的真实文件字节：{walk.targetBytesHex ?? '（不在文件里：位于零填充尾部，文件无对应字节）'}
          <br />
          {walk.isPie
            ? 'ET_DYN（PIE / 共享对象）：p_vaddr 与上面的文件偏移都是 ELF 内的链接时值，运行时装载器会给整个映射加上基址（load_bias），所以实际运行地址 = 基址 + 这里的虚拟地址（第 6 章）。'
            : walk.isExec
              ? `ET_EXEC：p_vaddr 在链接时已经固定，运行时不再加基址，${hexPad(target.address)} 这个地址在每个进程里都相同。`
              : '这是当前样本在 ELF 内的地址换算。'}
        </FormulaBox>
      </>
    );
  } else {
    title = 'p_memsz 比 p_filesz 多出来的地方';
    description =
      '可写数据段常常 p_memsz > p_filesz：多出来的区间在文件里不存在，装载器分配内存后清零。.bss 就住在这个零填充尾部。';
    const bssProgram = walk.bssProgram;
    if (bssProgram) {
      tiles = (
        <>
          <ValueTile
            label=".bss"
            value={walk.bss ? `${hexPad(walk.bss.addr)} · ${walk.bss.size} B` : '—'}
            hint={
              walk.bss
                ? `sh_offset ${hexPad(walk.bss.offset)} 只是占位（SHT_NOBITS）`
                : '当前样本没有非空 .bss'
            }
            tone="bss"
          />
          <ValueTile
            label="所在段"
            value={programDisplayName(bssProgram)}
            hint={`p_flags ${flagsText(bssProgram.flags)}（${permissionLabel(bssProgram.flags)}）`}
            tone="data"
          />
          <ValueTile
            label="p_filesz → p_memsz"
            value={`${bssProgram.filesz} B → ${bssProgram.memsz} B`}
            hint={`${hexPad(bssProgram.filesz)} → ${hexPad(bssProgram.memsz)}`}
          />
          <ValueTile
            label="零填充尾部"
            value={`+${walk.bssTail} B`}
            hint={`[${hexPad(walk.bssZeroStart)}, ${hexPad(walk.bssZeroEnd)})`}
            tone="bss"
          />
        </>
      );
      bottom = (
        <FormulaBox testId="load-step-formula">
          {bssProgram.index !== segment.index
            ? `这里换成文件中 memsz > filesz 的 ${programDisplayName(bssProgram)}（刚才追踪的 ${segmentName} 的 memsz − filesz = ${walk.zeroTail} B）。`
            : ''}
          memsz − filesz = {bssProgram.memsz.toString()} − {bssProgram.filesz.toString()} = {walk.bssTail.toString()} B，文件里没有这些字节；装载器把 [
          {hexPad(walk.bssZeroStart)}, {hexPad(walk.bssZeroEnd)}) 清零
          {walk.bss
            ? ` → .bss 的 sh_addr ${hexPad(walk.bss.addr)} ${walk.bssInTail ? '正落在这个尾部 ✓' : '不在此尾部'}。`
            : '；当前样本没有 .bss 节，但这段尾部仍然会在内存中清零。'}
        </FormulaBox>
      );
    } else {
      tiles = (
        <>
          <ValueTile label=".bss" value={walk.bss ? `${hexPad(walk.bss.addr)} · ${walk.bss.size} B` : '—'} tone="bss" />
          <ValueTile label="memsz > filesz 的段" value="无" hint="当前样本没有 zero-fill 尾部" />
          <ValueTile label="p_memsz − p_filesz" value="0 B" />
          <ValueTile label="零填充尾部" value="0 B" />
        </>
      );
      bottom = (
        <FormulaBox testId="load-step-formula">
          当前样本没有 memsz &gt; filesz 的 PT_LOAD；通用规则仍然成立：装载器按 p_memsz 分配内存，p_filesz
          之后的区间补零（第 6 章会继续观察）。
        </FormulaBox>
      );
    }
  }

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

      <div className="mt-4 min-h-[700px] rounded-2xl border border-line/80 bg-ink/50 p-4 sm:min-h-[518px] sm:p-5 md:min-h-[432px] xl:min-h-[362px]" data-testid="load-walkthrough-step">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-data/35 bg-data/10 px-2 py-0.5 font-mono text-[10px] text-data">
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
          ariaLabel="装载视角演示步骤"
        />
      </div>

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
                  <span className={matched ? 'flex items-center gap-1.5 font-semibold text-data' : undefined}>
                    <span>{programDisplayName(program)}</span>
                    {matched && <span className="rounded border border-data/40 bg-data/10 px-1 text-[9px]">追踪中</span>}
                  </span>
                  <span>{flagsText(program.flags)}</span>
                  <span>{hexPad(program.offset)}</span>
                  <span>{hexPad(program.vaddr)}</span>
                  <span>{program.filesz.toString()}</span>
                  <span className={tail > 0n ? 'text-bss' : undefined}>
                    {program.memsz.toString()}
                    {tail > 0n && <span className="ml-1 text-[9px]">(+{tail.toString()} 补零)</span>}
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
        仍然是{' '}
        <span className="font-mono text-paper/85">
          e_phoff → 第 i 个程序头 → p_type
        </span>
        ，只是换一个 p_type 看它的专用字段：
        {walk.interp && (
          <>
            {' '}
            <span className="font-mono text-paper/85">PT_INTERP[{walk.interp.program.index}]</span>{' '}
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
            <span className="font-mono text-paper/85">PT_DYNAMIC[{walk.dynamic.program.index}]</span>{' '}
            指向{' '}
            <span className="font-mono text-paper/85">
              {walk.dynamic.section?.name ?? '.dynamic'}
            </span>{' '}
            @ <span className="font-mono text-paper/85">{hexPad(walk.dynamic.program.vaddr)}</span>；
          </>
        )}
        {!walk.interp && !walk.dynamic && <>当前样本是静态可执行文件，没有 PT_INTERP / PT_DYNAMIC；</>}
        还有 PT_NOTE、PT_GNU_STACK、PT_GNU_RELRO 等，完整 p_type 列表与字段见 System V gABI 4.1 Ch.5 或{' '}
        <span className="font-mono text-paper/85">readelf -l</span>。同一批节如何按页合并进这些段，见下方文件地图的
        PT_LOAD 叠层。
      </div>
    </section>
  );
}
