import { useRef, useState, type KeyboardEvent } from 'react';
import clsx from 'clsx';
import { bytesHex, hexRaw } from '../../lib/format';
import { asciiForByte } from '../../lib/format';
import {
  findFieldAtOffset,
  HEADER_TONE_CLASSES,
  type HeaderField,
} from './headerFields';

type HeaderHexViewerProps = {
  bytes: Uint8Array;
  byteCount: number;
  fields: HeaderField[];
  selectedFieldId: string | null;
  activeFieldId: string | null;
  onHoverField: (fieldId: string | null) => void;
  onActivateOffset: (offset: number, field: HeaderField) => void;
};

const COLUMNS = 16;

export function HeaderHexViewer({
  bytes,
  byteCount,
  fields,
  selectedFieldId,
  activeFieldId,
  onHoverField,
  onActivateOffset,
}: HeaderHexViewerProps) {
  const [cursor, setCursor] = useState(0);
  const buttonRefs = useRef(new Map<number, HTMLButtonElement>());
  const rows: number[][] = [];
  for (let start = 0; start < byteCount; start += COLUMNS) {
    rows.push(Array.from({ length: Math.min(COLUMNS, byteCount - start) }, (_, i) => start + i));
  }

  const focusOffset = (offset: number) => {
    if (offset < 0 || offset >= byteCount) return;
    setCursor(offset);
    const field = findFieldAtOffset(fields, offset);
    if (field) onHoverField(field.id);
    buttonRefs.current.get(offset)?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, offset: number) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = offset + 1;
    else if (event.key === 'ArrowLeft') next = offset - 1;
    else if (event.key === 'ArrowDown') next = offset + COLUMNS;
    else if (event.key === 'ArrowUp') next = offset - COLUMNS;
    else if (event.key === 'Home') next = offset - (offset % COLUMNS);
    else if (event.key === 'End') next = offset - (offset % COLUMNS) + COLUMNS - 1;
    if (next === null) return;
    event.preventDefault();
    focusOffset(Math.max(0, Math.min(byteCount - 1, next)));
  };

  return (
    <div>
      <div
        className="overflow-x-auto pb-1"
        onMouseLeave={() => onHoverField(null)}
        data-testid="header-hex-viewer"
      >
        <div className="min-w-[760px] font-mono text-[11.5px]">
          <div className="grid grid-cols-[3.4rem_repeat(16,minmax(1.7rem,1fr))_8.7rem] items-center gap-1 px-1 pb-2 text-[10px] uppercase tracking-wider text-muted">
            <span>offset</span>
            {Array.from({ length: COLUMNS }, (_, i) => (
              <span key={i} className="text-center">
                {i.toString(16).padStart(2, '0')}
              </span>
            ))}
            <span className="pl-2">ASCII</span>
          </div>

          <div className="space-y-1">
            {rows.map((row) => (
              <div
                key={row[0]}
                className="grid grid-cols-[3.4rem_repeat(16,minmax(1.7rem,1fr))_8.7rem] items-center gap-1 rounded-lg px-1 py-0.5"
              >
                <span className="text-[11px] text-muted">0x{hexRaw(row[0], 4)}</span>
                {Array.from({ length: COLUMNS }, (_, column) => {
                  const offset = row[0] + column;
                  if (offset >= byteCount) {
                    return <span key={column} aria-hidden="true" />;
                  }
                  const byte = bytes[offset] ?? 0;
                  const field = findFieldAtOffset(fields, offset);
                  const tone = field
                    ? HEADER_TONE_CLASSES[field.tone]
                    : HEADER_TONE_CLASSES.pad;
                  const isActive = field?.id === activeFieldId;
                  const isSelected = field?.id === selectedFieldId;
                  return (
                    <button
                      key={offset}
                      ref={(element) => {
                        if (element) buttonRefs.current.set(offset, element);
                        else buttonRefs.current.delete(offset);
                      }}
                      type="button"
                      tabIndex={offset === cursor ? 0 : -1}
                      aria-label={`偏移 0x${hexRaw(offset, 4)}：字节 0x${hexRaw(byte, 2)}，属于 ${field?.name ?? '未知字段'}（${field?.label ?? ''}）`}
                      aria-pressed={isSelected}
                      data-offset={offset}
                      data-field={field?.id}
                      data-active={isActive ? 'true' : undefined}
                      data-selected={isSelected ? 'true' : undefined}
                      onFocus={() => {
                        setCursor(offset);
                        if (field) onHoverField(field.id);
                      }}
                      onMouseEnter={() => {
                        if (field) onHoverField(field.id);
                      }}
                      onClick={() => {
                        if (field) {
                          setCursor(offset);
                          onHoverField(field.id);
                          onActivateOffset(offset, field);
                        }
                      }}
                      onKeyDown={(event) => handleKeyDown(event, offset)}
                      className={clsx(
                        'h-7 rounded-md border text-center text-[11.5px] leading-none transition-colors',
                        isActive ? tone.byteActive : tone.byteIdle,
                        activeFieldId && !isActive ? 'opacity-45' : 'opacity-100',
                      )}
                    >
                      {hexRaw(byte, 2)}
                    </button>
                  );
                })}
                <span className="flex items-center gap-0.5 pl-2 text-[11.5px] tracking-[0.08em] text-muted">
                  {Array.from({ length: COLUMNS }, (_, column) => {
                    const offset = row[0] + column;
                    if (offset >= byteCount) return <span key={column} className="w-[0.68rem]" />;
                    const byte = bytes[offset] ?? 0;
                    const field = findFieldAtOffset(fields, offset);
                    const isActive = field?.id === activeFieldId;
                    return (
                      <span
                        key={column}
                        className={clsx(
                          'w-[0.68rem] text-center',
                          isActive
                            ? 'rounded-sm bg-code/25 font-semibold text-paper'
                            : activeFieldId
                              ? 'text-muted/40'
                              : 'text-muted',
                        )}
                      >
                        {asciiForByte(byte)}
                      </span>
                    );
                  })}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px] text-muted">
        <span>原始字节：{bytesHex(bytes.subarray(0, Math.min(byteCount, 8)))} …</span>
        <span>方向键可在字节间移动，Enter / 空格选中字段</span>
        <span>ASCII 中不可打印字符显示为 .</span>
      </div>
    </div>
  );
}
