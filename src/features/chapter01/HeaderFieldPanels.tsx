import type { CSSProperties } from 'react';
import { ArrowRight, Binary, ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { formatProgramFlags, type ElfHeader } from '../../core/elf';
import { bitsOfByte, bytesHex, hexPad, hexRaw } from '../../lib/format';
import {
  decodeFieldInteger,
  HEADER_TONE_CLASSES,
  type EntryResolution,
  type HeaderField,
  type HeaderTone,
} from './headerFields';

const MAP_COLUMNS = 8;

/** Short names that fit inside narrow single-byte blocks of the layout map. */
const FIELD_MAP_NAMES: Record<string, string> = {
  magic: 'EI_MAG0..3',
  class: 'EI_CLASS',
  data: 'EI_DATA',
  'ident-version': 'EI_VER',
  osabi: 'EI_OSABI',
  abiversion: 'EI_ABI',
  'ident-pad': 'EI_PAD',
};

const MAP_ACTIVE_CLASSES: Record<HeaderTone, string> = {
  ident: 'border-code bg-code/15 ring-2 ring-code/35',
  amber: 'border-data bg-data/15 ring-2 ring-data/35',
  green: 'border-rodata bg-rodata/15 ring-2 ring-rodata/35',
  violet: 'border-bss bg-bss/15 ring-2 ring-bss/35',
  pink: 'border-dyn bg-dyn/15 ring-2 ring-dyn/35',
  pad: 'border-line-strong bg-surface-2 ring-2 ring-line-strong/50',
};

function fieldMapName(field: HeaderField): string {
  return FIELD_MAP_NAMES[field.id] ?? field.name;
}

type FieldLayoutMapProps = {
  fields: HeaderField[];
  byteCount: number;
  selectedFieldId: string | null;
  activeFieldId: string | null;
  onHoverField: (fieldId: string | null) => void;
  onSelectField: (fieldId: string) => void;
};

export function HeaderFieldLayoutMap({
  fields,
  byteCount,
  selectedFieldId,
  activeFieldId,
  onHoverField,
  onSelectField,
}: FieldLayoutMapProps) {
  const rowStarts = Array.from(
    { length: Math.ceil(byteCount / MAP_COLUMNS) },
    (_, index) => index * MAP_COLUMNS,
  );

  return (
    <div>
      <div
        onMouseLeave={() => onHoverField(null)}
        data-testid="header-field-map"
        role="group"
        aria-label="ELF 头部字段字节排布"
      >
        <div className="hidden grid-cols-[2.8rem_minmax(0,1fr)] items-center gap-2 px-0.5 pb-2 font-mono text-[9.5px] uppercase tracking-wider text-muted md:grid">
          <span>offset</span>
          <div className="grid grid-cols-8 gap-1">
            {Array.from({ length: MAP_COLUMNS }, (_, column) => (
              <span key={column} className="text-center">
                +{column}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-3 md:space-y-1.5">
          {rowStarts.map((rowStart) => {
            const rowFields = fields.filter(
              (field) =>
                field.offset >= rowStart && field.offset < rowStart + MAP_COLUMNS,
            );
            const covered = rowFields.reduce((sum, field) => sum + field.size, 0);
            const rowBytes = Math.min(MAP_COLUMNS, byteCount - rowStart);
            const remaining = Math.max(0, rowBytes - covered);
            return (
              <div
                key={rowStart}
                data-field-row={hexRaw(rowStart, 2)}
                className="md:grid md:grid-cols-[2.8rem_minmax(0,1fr)] md:items-stretch md:gap-2"
              >
                <span className="mb-1.5 flex items-center gap-2 font-mono text-[10px] text-muted md:mb-0">
                  <span className="rounded bg-surface-2/80 px-1.5 py-0.5 text-paper/80">
                    0x{hexRaw(rowStart, 2)}
                  </span>
                  <span className="md:hidden">
                    字节偏移 0x{hexRaw(rowStart, 2)}–0x{hexRaw(rowStart + rowBytes - 1, 2)}
                  </span>
                </span>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-8 md:gap-1">
                  {rowFields.map((field) => {
                    const tone = HEADER_TONE_CLASSES[field.tone];
                    const active = activeFieldId === field.id;
                    const selected = selectedFieldId === field.id;
                    const compact = field.size === 1;
                    const startColumn = field.offset - rowStart + 1;
                    const blockStyle = {
                      '--field-start': startColumn,
                      '--field-span': field.size,
                    } as CSSProperties;
                    return (
                      <button
                        key={field.id}
                        type="button"
                        data-field-card={field.id}
                        data-start={startColumn}
                        data-span={field.size}
                        data-active={active ? 'true' : undefined}
                        data-selected={selected ? 'true' : undefined}
                        aria-pressed={selected}
                        aria-label={`${field.name}（${field.label}），偏移 ${field.offset}，大小 ${field.size} 字节，值 ${field.value}`}
                        title={`${field.name} · ${field.label}\n${field.value}`}
                        onMouseEnter={() => onHoverField(field.id)}
                        onMouseLeave={() => onHoverField(null)}
                        onFocus={() => onHoverField(field.id)}
                        onBlur={() => onHoverField(null)}
                        onClick={() => onSelectField(field.id)}
                        style={blockStyle}
                        className={clsx(
                          'field-map-block group flex h-16 min-w-0 flex-col justify-between rounded-lg border py-1.5 text-left transition-all',
                          compact ? 'px-1.5 md:px-1' : 'px-2',
                          active
                            ? MAP_ACTIVE_CLASSES[field.tone]
                            : 'border-line/75 bg-ink/45 hover:border-line-strong hover:bg-surface-2/70',
                        )}
                      >
                        <span className="flex items-center justify-between gap-1">
                          <span
                            className={clsx(
                              'block min-w-0 truncate font-mono text-[10.5px] font-semibold leading-4 md:text-[9.5px]',
                              tone.text,
                            )}
                          >
                            {fieldMapName(field)}
                          </span>
                          <span className="shrink-0 font-mono text-[8.5px] leading-3 text-muted md:hidden">
                            {field.size}B
                          </span>
                        </span>
                        <span
                          className={clsx(
                            'block min-w-0 truncate font-mono leading-4 text-paper/85',
                            compact ? 'text-[10px] md:text-[8.5px]' : 'text-[10.5px] md:text-[10px]',
                          )}
                        >
                          {field.compact}
                        </span>
                        <span
                          className={clsx(
                            'block min-w-0 truncate font-mono leading-3 text-muted',
                            compact ? 'text-[9.5px] md:text-[8px]' : 'text-[9.5px] md:text-[8.5px]',
                          )}
                        >
                          +0x{hexRaw(field.offset, 2)}
                          {!compact && ` · ${field.size}B`}
                        </span>
                      </button>
                    );
                  })}
                  {remaining > 0 && (
                    <div
                      aria-hidden="true"
                      style={
                        {
                          '--field-start': covered + 1,
                          '--field-span': remaining,
                        } as CSSProperties
                      }
                      className="field-map-placeholder flex h-16 items-center justify-center rounded-lg border border-dashed border-line/70 bg-ink/25 px-2 text-center font-mono text-[9px] leading-4 text-muted"
                    >
                      头部结束 · 后续文件内容不属于 ELF 头
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted">
        <span className="hidden md:inline">1 列 = 1 字节 · 一行 8 字节 · 块宽 = 字段字节数</span>
        <span className="md:hidden">按字节偏移分组 · 块内标注偏移与字节数</span>
        <span>· {fields.length} 个字段 / {byteCount} 字节</span>
        <span>· 悬停预览，点击固定</span>
      </p>
    </div>
  );
}

type FieldInspectorProps = {
  header: ElfHeader;
  bytes: Uint8Array;
  field: HeaderField | null;
  isHovered: boolean;
  entryResolution: EntryResolution;
  artifactPath: string;
  fields: HeaderField[];
  selectedFieldId: string | null;
  onSelectField: (fieldId: string) => void;
};

export function HeaderFieldInspector({
  header,
  bytes,
  field,
  isHovered,
  entryResolution,
  artifactPath,
  fields,
  selectedFieldId,
  onSelectField,
}: FieldInspectorProps) {
  const activeId = field?.id ?? selectedFieldId;
  const currentIndex = fields.findIndex((candidate) => candidate.id === activeId);

  const stepField = (delta: number) => {
    if (fields.length === 0) return;
    const base = currentIndex === -1 ? (delta > 0 ? -1 : 0) : currentIndex;
    const nextIndex = (base + delta + fields.length) % fields.length;
    onSelectField(fields[nextIndex].id);
  };

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2 border-b border-line/60 pb-3">
      <label
        htmlFor="ch01-inspector-field"
        className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
      >
        字段
      </label>
      <select
        id="ch01-inspector-field"
        aria-label="选择要解码的字段"
        data-testid="field-selector"
        value={activeId ?? ''}
        onChange={(event) => onSelectField(event.target.value)}
        className="min-w-0 flex-1 rounded-lg border border-line bg-ink/70 px-2.5 py-1.5 font-mono text-[11px] text-paper outline-none transition-colors hover:border-code/40 focus:border-code"
      >
        {!activeId && (
          <option value="" disabled>
            选择字段…
          </option>
        )}
        {fields.map((candidate) => (
          <option key={candidate.id} value={candidate.id}>
            {candidate.name} · {candidate.label}
          </option>
        ))}
      </select>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => stepField(-1)}
          aria-label="上一个字段"
          title="上一个字段"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-ink/60 text-muted transition-colors hover:border-code/40 hover:text-code"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => stepField(1)}
          aria-label="下一个字段"
          title="下一个字段"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-ink/60 text-muted transition-colors hover:border-code/40 hover:text-code"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  if (!field) {
    return (
      <div data-testid="header-field-inspector">
        {toolbar}
        <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 text-center text-[13px] text-muted">
          <Binary className="h-5 w-5 text-code" aria-hidden="true" />
          在上方字节排布图里点一个字段，或用上面的选择器切换；也可以直接点十六进制字节。
        </div>
      </div>
    );
  }

  const tone = HEADER_TONE_CLASSES[field.tone];
  const raw = bytes.subarray(field.offset, field.offset + field.size);
  const isNumeric = field.endian !== 'bytes';
  const decodedLe = isNumeric ? decodeFieldInteger(raw, true) : undefined;
  const decodedBe = isNumeric ? decodeFieldInteger(raw, false) : undefined;
  const decoded = isNumeric ? decodeFieldInteger(raw, header.littleEndian) : undefined;

  return (
    <div data-testid="header-field-inspector" data-field={field.id}>
      {toolbar}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={clsx('rounded-md border px-2 py-0.5 font-mono text-[11px]', tone.chip)}>
            {field.name}
          </span>
          <span className="text-[13px] font-medium text-paper">{field.label}</span>
          {isHovered && (
            <span className="rounded-full border border-line bg-ink/60 px-2 py-0.5 font-mono text-[10px] text-muted">
              悬停预览
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-muted">
          offset 0x{hexRaw(field.offset, 4)} · {field.size} 字节
        </span>
      </div>

      <div className="mt-3.5 space-y-3">
        <div className="rounded-xl border border-line/80 bg-ink/55 p-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
            原始字节与二进制位
          </p>
          <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
            {Array.from(raw).map((byte, index) => (
              <div
                key={index}
                className="flex items-center gap-2 rounded-md border border-line/60 bg-surface/60 px-2 py-1 font-mono text-[11px]"
              >
                <span className="w-7 shrink-0 text-[10px] text-muted">
                  +{(field.offset + index).toString(16)}
                </span>
                <span className="w-7 shrink-0 text-paper">{hexRaw(byte, 2)}</span>
                <span className={clsx('tracking-[0.08em]', tone.text)}>
                  {bitsOfByte(byte).slice(0, 4)} {bitsOfByte(byte).slice(4)}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2.5 font-mono text-[10px] leading-5 text-muted">
            文件字节顺序（原始）：{bytesHex(raw)}
          </p>
        </div>

        <div className="rounded-xl border border-line/80 bg-ink/55 p-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">解码结果</p>
          <p data-testid="decoded-value" className="mt-2 break-all font-mono text-[17px] font-semibold leading-7 text-paper">
            {field.value}
          </p>
          {isNumeric && decoded !== undefined && (
            <dl className="mt-3 space-y-1.5 font-mono text-[11px]">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">
                  按 {header.littleEndian ? '小端 LSB' : '大端 MSB'} 解码
                </dt>
                <dd className="text-right text-paper">
                  {hexPad(decoded, field.endian === 'u64' ? 16 : field.endian === 'u32' ? 8 : 4)}
                  <span className="text-muted"> = {decoded.toString(10)}</span>
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">反过来的字节序会是</dt>
                <dd className="text-right text-muted">
                  {hexPad(
                    header.littleEndian ? (decodedBe ?? 0n) : (decodedLe ?? 0n),
                    field.endian === 'u64' ? 16 : field.endian === 'u32' ? 8 : 4,
                  )}
                </dd>
              </div>
            </dl>
          )}
          {field.endian === 'bytes' && (
            <p className="mt-3 text-[12px] leading-6 text-muted">
              这是按字节解释的字段，不需要组合整数；每个字节的 8 位直接展示在左侧。
            </p>
          )}
          <p className="mt-3 flex items-start gap-2 text-[12px] leading-6 text-muted">
            <Info className="mt-1 h-3.5 w-3.5 shrink-0 text-code" aria-hidden="true" />
            {field.description}
          </p>
        </div>
      </div>

      {field.id === 'entry' && (
        <div
          data-testid="entry-hint"
          className="mt-3.5 rounded-xl border border-rodata/30 bg-rodata/5 p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] font-semibold text-rodata">
              下一步：e_entry 是虚拟地址，怎么找到入口代码？
            </p>
            <span className="font-mono text-[11px] text-paper">
              e_entry = {hexPad(header.entry, 16)}
            </span>
          </div>
          <p className="mt-2 text-[12.5px] leading-6 text-paper/90">{entryResolution.note}</p>
          {(entryResolution.program || entryResolution.section) && (
            <div className="mt-3 grid gap-2 text-[12px]">
              {entryResolution.program && (
                <div className="rounded-lg border border-line/70 bg-ink/50 px-2.5 py-2">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                    PT_LOAD[{entryResolution.program.index}]
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-paper">
                    vaddr {hexPad(entryResolution.program.vaddr)} · {formatProgramFlags(entryResolution.program.flags).trim()}
                  </p>
                </div>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                {entryResolution.section && (
                  <div className="rounded-lg border border-line/70 bg-ink/50 px-2.5 py-2">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                      所在节
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-paper">
                      {entryResolution.section.name} · {hexPad(entryResolution.section.addr)}
                    </p>
                  </div>
                )}
                {entryResolution.fileOffset !== undefined && (
                  <div className="rounded-lg border border-line/70 bg-ink/50 px-2.5 py-2">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                      文件偏移
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-paper">
                      {hexPad(entryResolution.fileOffset)}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
          <Link
            to={`/ch/02?artifact=${encodeURIComponent(artifactPath)}&focus=entry`}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-rodata/30 bg-rodata/10 px-3 py-1.5 text-[12px] font-medium text-rodata transition-colors hover:bg-rodata/15"
          >
            在第 2 章文件地图里继续追踪入口
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}
