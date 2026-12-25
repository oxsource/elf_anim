import { Database } from 'lucide-react';
import type { ParsedElf } from '../../core/elf';
import { SECTION_TYPES, formatProgramFlags } from '../../core/elf';
import { RealBadge } from '../../components/Feedback';
import { formatFileSize, hexPad } from '../../lib/format';

export function BssLab({ elf, fileSize }: { elf: ParsedElf; fileSize: number }) {
  const bss = elf.sections.find(
    (section) =>
      section.name === '.bss' ||
      (section.type === SECTION_TYPES.SHT_NOBITS && section.size > 0n),
  );
  const baseBss = Number(bss?.size ?? 0n);
  const loads = elf.programHeaders.filter((program) => program.type === 1);
  const bssProgram =
    loads.find(
      (program) =>
        program.memsz > program.filesz &&
        bss &&
        bss.addr >= program.vaddr &&
        bss.addr + bss.size <= program.vaddr + program.memsz,
    ) ?? loads.find((program) => program.memsz > program.filesz);
  const bssFilesz = bssProgram ? Number(bssProgram.filesz) : 0;
  const bssMemsz = bssProgram ? Number(bssProgram.memsz) : 0;
  const bssTail = bssMemsz - bssFilesz;
  const zeroStart = bssProgram ? bssProgram.vaddr + bssProgram.filesz : 0n;
  const zeroEnd = bssProgram ? bssProgram.vaddr + bssProgram.memsz : 0n;
  const bssInTail = Boolean(
    bss &&
      bssProgram &&
      bss.addr >= zeroStart &&
      bss.addr + bss.size <= zeroEnd,
  );
  const fileszShare = bssMemsz > 0 ? Math.max(1, (bssFilesz / bssMemsz) * 100) : 0;
  const tailShare = bssMemsz > 0 ? Math.max(0, 100 - fileszShare) : 0;

  return (
    <div data-testid="bss-lab">
      <div className="flex flex-wrap items-center gap-2">
        <RealBadge>真实节数据</RealBadge>
        <span className="mono-chip">
          {bss ? `${bss.name} sh_size = ${baseBss} B` : '当前样本没有非空 .bss'}
        </span>
        {bss && (
          <span className="mono-chip">sh_type = SHT_NOBITS（{bss.type}）· sh_offset {hexPad(bss.offset)} 仅占位</span>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line/80 bg-ink/50 p-3">
          <p className="font-mono text-[10px] tracking-wider text-muted">磁盘上的 ELF</p>
          <p className="mt-1 font-mono text-lg font-semibold text-paper" data-testid="bss-file-size">
            {formatFileSize(fileSize)}
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-muted">
            {fileSize} 字节 · .bss 在其中占 0 字节
          </p>
        </div>
        <div className="rounded-xl border border-dashed border-bss/45 bg-bss/5 p-3">
          <p className="font-mono text-[10px] tracking-wider text-bss">.bss 占磁盘字节</p>
          <p className="mt-1 font-mono text-lg font-semibold text-bss">0 B</p>
          <p className="mt-0.5 font-mono text-[10px] text-muted">SHT_NOBITS 不在文件里存内容</p>
        </div>
        <div className="rounded-xl border border-line/80 bg-ink/50 p-3">
          <p className="font-mono text-[10px] tracking-wider text-muted">.bss 占内存字节</p>
          <p className="mt-1 font-mono text-lg font-semibold text-paper" data-testid="bss-memory-size">
            {baseBss} B
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-muted">
            sh_size = {baseBss} B · 装载时全部清零
          </p>
        </div>
      </div>

      {bssProgram ? (
        <div className="mt-4 rounded-xl border border-line/80 bg-ink/50 p-3.5" data-testid="bss-program">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] font-semibold text-paper">
              PT_LOAD[{bssProgram.index}] 的真实组成
            </p>
            <p className="font-mono text-[10px] text-muted">
              p_flags {formatProgramFlags(bssProgram.flags).trim() || '—'} · p_align {hexPad(bssProgram.align)}
            </p>
          </div>
          <div
            className="mt-3 flex h-3.5 w-full overflow-hidden rounded-full border border-line/60 bg-surface-2"
            role="img"
            aria-label={`PT_LOAD[${bssProgram.index}]：文件内容 ${bssFilesz} 字节，零填充尾部 ${bssTail} 字节`}
          >
            <div
              className="h-full bg-gradient-to-r from-data/65 to-data/35"
              style={{ width: `${fileszShare}%` }}
              title={`p_filesz = ${hexPad(bssFilesz)}（${bssFilesz} B）`}
            />
            {bssTail > 0 && (
              <div
                className="h-full border-l border-dashed border-bss/70 bg-bss/55"
                style={{ width: `${tailShare}%`, minWidth: 6 }}
                title={`p_memsz − p_filesz = ${hexPad(bssTail)}（${bssTail} B），仅内存`}
              />
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[10px]">
            <span className="text-paper/85">
              p_filesz = {hexPad(bssProgram.filesz)}（{bssFilesz} B）：文件里真实存在的内容
            </span>
            <span className={bssTail > 0 ? 'text-bss' : 'text-muted'}>
              p_memsz − p_filesz = {hexPad(bssProgram.memsz - bssProgram.filesz)}（{bssTail} B）：仅内存、装载时清零
            </span>
          </div>
          <p className="mt-2.5 text-[12px] leading-6 text-muted">
            真实数据：p_memsz = <span className="font-mono text-paper">{hexPad(bssProgram.memsz)}</span>（{bssMemsz} B），
            p_filesz = <span className="font-mono text-paper">{hexPad(bssProgram.filesz)}</span>（{bssFilesz} B），差值{' '}
            <span className="text-bss">+{bssTail} B</span> 就是文件里没有、装载器在内存中清零的部分
            {bss && bssInTail ? (
              <>
                ；.bss 的 sh_addr <span className="font-mono text-paper">{hexPad(bss.addr)}</span> 正落在零填充尾部{' '}
                <span className="font-mono text-paper">
                  [{hexPad(zeroStart)}, {hexPad(zeroEnd)})
                </span>{' '}
                里。
              </>
            ) : (
              '。'
            )}
          </p>
        </div>
      ) : (
        <div
          className="mt-4 rounded-xl border border-dashed border-line-strong bg-ink/45 p-3.5 text-[12px] leading-6 text-muted"
          data-testid="bss-program"
        >
          <p className="flex items-start gap-2">
            <Database className="mt-1 h-3.5 w-3.5 shrink-0 text-bss" aria-hidden="true" />
            <span>
              当前样本没有“memsz &gt; filesz”的 PT_LOAD
              {elf.programHeaders.length === 0
                ? '（ET_REL 目标文件没有程序头，需等链接器生成段）'
                : ''}
              。但从节的角度，.bss 始终是 SHT_NOBITS：它需要的内存大小记在 sh_size 里，文件本身不为它保存任何字节。
            </span>
          </p>
        </div>
      )}

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="bss-history">
          <p className="font-mono text-[10.5px] font-semibold tracking-wider text-bss">HISTORY · 名字的来历</p>
          <h3 className="mt-1.5 text-[14px] font-semibold text-paper">
            从 IBM 704 汇编器的伪指令，到 ELF 的 SHT_NOBITS
          </h3>
          <p className="mt-2 text-[12.5px] leading-6 text-muted">
            BSS 通常被认为来自 1950 年代 IBM 704 汇编器里的伪指令{' '}
            <span className="font-mono text-paper/85">Block Started by Symbol</span>
            ，用来声明一块尚未初始化的存储区。后来的 Unix 汇编器、a.out 与 ELF 沿用了这个名字；也有人用
            “Better Save Space” 来记它的效果，但更可靠的说法仍是前一种。
          </p>
          <p className="mt-2 text-[12.5px] leading-6 text-muted">
            在 ELF 里，这段历史被编码成一个类型：<span className="font-mono text-bss">SHT_NOBITS</span>。
            它告诉链接器与装载器：这个节只需要在内存里占 <span className="font-mono text-paper/85">sh_size</span>{' '}
            字节，文件里不必保存内容，<span className="font-mono text-paper/85">sh_offset</span> 只是占位。
          </p>
        </article>

        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="bss-role">
          <p className="font-mono text-[10.5px] font-semibold tracking-wider text-code">ROLE · 它解决什么问题</p>
          <h3 className="mt-1.5 text-[14px] font-semibold text-paper">
            为未初始化或初值为 0 的全局 / 静态变量预留内存
          </h3>
          <ul className="mt-2 space-y-1.5 text-[12.5px] leading-6 text-muted">
            <li>
              <span className="text-paper/90">·</span> C 语义要求未初始化的静态存储期变量初值为 0；它们在运行时也需要真实的内存地址。
            </li>
            <li>
              <span className="text-paper/90">·</span>{' '}
              若把这些 0 全部写进文件，会白白增加磁盘体积与加载 I/O。.bss 只在节头里记下大小，装载器根据所在{' '}
              <span className="font-mono text-paper/80">PT_LOAD</span> 的{' '}
              <span className="font-mono text-paper/80">p_memsz − p_filesz</span> 在内存中预留并清零。
            </li>
            <li>
              <span className="text-paper/90">·</span>{' '}
              运行时它与 .data 同属可写数据段，可读可写；在节头表里仍是{' '}
              <span className="font-mono text-bss">SHT_NOBITS</span>，所以 <span className="font-mono text-paper/80">readelf -S</span>{' '}
              显示类型 NOBITS，而不是没有这个节。
            </li>
            <li>
              <span className="text-paper/90">·</span>{' '}
              变量在符号表里的地址仍落在 .bss 的 <span className="font-mono text-paper/80">sh_addr</span> 范围内，调试器因此能正确显示它们。
            </li>
          </ul>
        </article>
      </div>

      <div className="mt-4 rounded-xl border border-line/70 bg-ink/50 p-3.5 text-[12px] leading-6 text-muted" data-testid="bss-verify">
        <p className="font-mono text-[10.5px] font-semibold text-code">怎么自己验证？</p>
        <p className="mt-1">
          在示例目录执行 <span className="font-mono text-paper/85">readelf -S</span>，可以看到 .bss 的类型是 NOBITS、大小是{' '}
          <span className="font-mono text-paper/85">{baseBss} B</span>；再用{' '}
          <span className="font-mono text-paper/85">readelf -l</span> 对照所在 PT_LOAD
          {bssProgram ? (
            <>
              {' '}
              （本样本为 <span className="font-mono text-paper/85">PT_LOAD[{bssProgram.index}]</span>：p_filesz{' '}
              {hexPad(bssProgram.filesz)} / p_memsz {hexPad(bssProgram.memsz)}）
            </>
          ) : null}
          ，两者差值就是装载时要补零的字节数。第 6 章的装载时间线会继续演示这些内存在进程里怎样建立。
        </p>
      </div>
    </div>
  );
}
