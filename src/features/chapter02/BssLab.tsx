import { useState } from 'react';
import { Database, MoveHorizontal, RotateCcw } from 'lucide-react';
import clsx from 'clsx';
import type { ParsedElf } from '../../core/elf';
import { SECTION_TYPES } from '../../core/elf';
import { DemoBadge, RealBadge } from '../../components/Feedback';
import { formatFileSize, hexPad } from '../../lib/format';

const MAX_EXTRA = 64;

export function BssLab({ elf, fileSize }: { elf: ParsedElf; fileSize: number }) {
  const bss = elf.sections.find(
    (section) => section.name === '.bss' || (section.type === SECTION_TYPES.SHT_NOBITS && section.size > 0n),
  );
  const baseBss = Number(bss?.size ?? 0n);
  const bssProgram = elf.programHeaders.find(
    (program) => program.type === 1 && program.memsz > program.filesz,
  );
  const [extra, setExtra] = useState(0);
  const simulatedBss = baseBss + extra;
  const bssBarWidth = `${Math.max(4, (simulatedBss / (baseBss + MAX_EXTRA)) * 100)}%`;

  return (
    <div data-testid="bss-lab">
      <div className="flex flex-wrap items-center gap-2">
        <RealBadge>真实节数据</RealBadge>
        <DemoBadge>滑杆为教学模拟，不修改样本</DemoBadge>
        <span className="mono-chip">
          {bss ? `${bss.name} sh_size = ${baseBss} B` : '当前样本没有非空 .bss'}
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line/80 bg-ink/50 p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted">磁盘上的 ELF</p>
          <p className="mt-1 font-mono text-lg font-semibold text-paper" data-testid="bss-file-size">
            {formatFileSize(fileSize)}
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-muted">
            {fileSize} 字节 · 拖动滑杆保持不变
          </p>
        </div>
        <div className="rounded-xl border border-dashed border-bss/45 bg-bss/5 p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-bss">.bss 占磁盘字节</p>
          <p className="mt-1 font-mono text-lg font-semibold text-bss">0 B</p>
          <p className="mt-0.5 font-mono text-[10px] text-muted">SHT_NOBITS 不在文件里存内容</p>
        </div>
        <div className="rounded-xl border border-line/80 bg-ink/50 p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted">.bss 占内存字节</p>
          <p className="mt-1 font-mono text-lg font-semibold text-paper" data-testid="bss-memory-size">
            {simulatedBss} B
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-muted">
            真实 {baseBss} B{extra > 0 ? ` + 模拟 ${extra} B` : ''}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3 rounded-xl border border-line/80 bg-ink/50 p-3.5">
        <div>
          <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] text-muted">
            <span>ELF 文件（真实，固定）</span>
            <span>{fileSize} B</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div className="h-full w-full rounded-full bg-gradient-to-r from-code/70 to-data/70" />
          </div>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] text-muted">
            <span>装载器为 .bss 分配的内存（真实基线 + 模拟追加）</span>
            <span className="text-bss">
              {simulatedBss} B{extra > 0 ? `（+${extra} 模拟）` : ''}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className={clsx(
                'h-full rounded-full border-r border-bss/80 transition-[width] duration-200',
                extra > 0
                  ? 'bg-[repeating-linear-gradient(135deg,rgba(164,140,247,0.75)_0,rgba(164,140,247,0.75)_6px,rgba(164,140,247,0.35)_6px,rgba(164,140,247,0.35)_12px)]'
                  : 'bg-bss/70',
              )}
              style={{ width: bssBarWidth }}
            />
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-muted">
            文件大小不变；增加的只有内存里的零填充区（虚线斜纹 = 模拟部分）。
          </p>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="bss-extra-slider" className="flex items-center gap-1.5 text-[12px] text-paper">
            <MoveHorizontal className="h-3.5 w-3.5 text-bss" aria-hidden="true" />
            模拟往 .bss 追加：<span className="font-mono text-bss">+{extra} 字节</span>
          </label>
          <button
            type="button"
            onClick={() => setExtra(0)}
            disabled={extra === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[10.5px] text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            重置
          </button>
        </div>
        <input
          id="bss-extra-slider"
          type="range"
          min={0}
          max={MAX_EXTRA}
          step={4}
          value={extra}
          onChange={(event) => setExtra(Number(event.target.value))}
          className="mt-2 w-full accent-[#a48cf7]"
          aria-valuetext={`额外增加 ${extra} 字节`}
        />
        <div className="flex justify-between font-mono text-[9.5px] text-muted">
          <span>0</span>
          <span>+16</span>
          <span>+32</span>
          <span>+48</span>
          <span>+{MAX_EXTRA}</span>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-line/70 bg-surface/50 p-3 text-[12px] leading-6 text-muted">
        {bssProgram ? (
          <p>
            <span className="font-mono text-paper">PT_LOAD[{bssProgram.index}]</span> 的真实数据：
            p_filesz = <span className="font-mono text-paper">{hexPad(bssProgram.filesz)}</span>（
            {bssProgram.filesz.toString()} B），p_memsz ={' '}
            <span className="font-mono text-paper">{hexPad(bssProgram.memsz)}</span>（
            {bssProgram.memsz.toString()} B），差值{' '}
            <span className="text-bss">+{(bssProgram.memsz - bssProgram.filesz).toString()} B</span>{' '}
            就是文件里没有、装载时清零的部分。模拟追加 {extra} B 后，教学上的 p_memsz 会变成{' '}
            <span className="font-mono text-paper">{hexPad(bssProgram.memsz + BigInt(extra))}</span>，
            但真实 ELF 文件与 p_filesz 不变。
          </p>
        ) : (
          <p className="flex items-start gap-2">
            <Database className="mt-1 h-3.5 w-3.5 shrink-0 text-bss" aria-hidden="true" />
            <span>
              当前样本没有“memsz &gt; filesz”的 PT_LOAD
              {elf.programHeaders.length === 0 ? '（ET_REL 目标文件没有程序头，需等链接器生成段）' : ''}。
              但从节的角度，.bss 始终是 SHT_NOBITS：追加 {extra} B 只会增加它未来的内存占用，不会给文件增加任何字节。
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
