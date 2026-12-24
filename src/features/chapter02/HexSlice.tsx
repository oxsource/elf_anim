import clsx from 'clsx';
import { hexPad, hexRaw } from '../../lib/format';

type HexSliceProps = {
  bytes: Uint8Array;
  /** Inclusive start of the highlighted byte range. */
  rangeOffset: number;
  rangeSize: number;
  /** Optional custom label shown above the slice. */
  label?: string;
  maxRows?: number;
};

export function HexSlice({ bytes, rangeOffset, rangeSize, label, maxRows = 12 }: HexSliceProps) {
  const alignedStart = Math.max(0, rangeOffset - (rangeOffset % 16));
  const highlightEnd = rangeOffset + Math.max(rangeSize, 1);
  const desiredEnd = Math.min(bytes.length, Math.max(highlightEnd + 16, alignedStart + 64));
  const windowEnd = Math.min(bytes.length, alignedStart + maxRows * 16);
  const end = Math.max(alignedStart + 1, Math.min(desiredEnd, windowEnd));
  const start = Math.min(alignedStart, rangeOffset);
  const rowCount = Math.ceil((end - start) / 16);
  const truncated = end < desiredEnd || end < highlightEnd;

  return (
    <div data-testid="hex-slice">
      {label && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted">
          <span>{label}</span>
          <span>
            范围 {hexPad(rangeOffset)} – {hexPad(rangeOffset + rangeSize)}（{rangeSize} B）
          </span>
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border border-line/70 bg-ink/65 p-2.5 font-mono text-[11px]">
        <div className="min-w-[560px] space-y-1">
          {Array.from({ length: rowCount }, (_, row) => {
            const rowStart = start + row * 16;
            return (
              <div key={rowStart} className="flex items-center gap-2">
                <span className="w-[3.5rem] shrink-0 text-[10px] text-muted">
                  {hexRaw(rowStart, 4)}
                </span>
                <div className="flex flex-1 gap-0.5">
                  {Array.from({ length: 16 }, (_, column) => {
                    const offset = rowStart + column;
                    if (offset >= bytes.length) return <span key={column} className="w-[1.45rem]" />;
                    const highlighted =
                      offset >= rangeOffset && offset < rangeOffset + Math.max(rangeSize, 1);
                    return (
                      <span
                        key={column}
                        data-byte-offset={offset}
                        data-highlighted={highlighted ? 'true' : undefined}
                        className={clsx(
                          'inline-flex h-5 w-[1.45rem] items-center justify-center rounded text-[10.5px]',
                          highlighted
                            ? 'bg-code/30 font-semibold text-paper ring-1 ring-code/60'
                            : 'text-muted/90',
                        )}
                      >
                        {hexRaw(bytes[offset] ?? 0, 2)}
                      </span>
                    );
                  })}
                </div>
                <span className="flex shrink-0 gap-0.5 text-[10px]">
                  {Array.from({ length: 16 }, (_, column) => {
                    const offset = rowStart + column;
                    if (offset >= bytes.length) return <span key={column} className="w-[0.62rem]" />;
                    const byte = bytes[offset] ?? 0;
                    const ascii = byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : '.';
                    const highlighted =
                      offset >= rangeOffset && offset < rangeOffset + Math.max(rangeSize, 1);
                    return (
                      <span
                        key={column}
                        className={clsx(
                          'w-[0.62rem] text-center',
                          highlighted ? 'bg-code/25 text-paper' : 'text-muted/70',
                        )}
                      >
                        {ascii}
                      </span>
                    );
                  })}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      {truncated && (
        <p className="mt-1.5 font-mono text-[10px] text-muted">
          仅显示选区附近最多 {maxRows * 16} 字节；完整内容请使用上方文件地图与节列表。
        </p>
      )}
    </div>
  );
}
