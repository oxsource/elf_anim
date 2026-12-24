import { ArrowRight, Binary, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { formatProgramFlags, type ElfHeader } from '../../core/elf';
import { bitsOfByte, bytesHex, hexPad, hexRaw } from '../../lib/format';
import {
  decodeFieldInteger,
  HEADER_TONE_CLASSES,
  type EntryResolution,
  type HeaderField,
} from './headerFields';

type FieldCardsProps = {
  fields: HeaderField[];
  selectedFieldId: string | null;
  activeFieldId: string | null;
  onHoverField: (fieldId: string | null) => void;
  onSelectField: (fieldId: string) => void;
};

function FieldCard({
  field,
  selected,
  active,
  onHoverField,
  onSelectField,
}: {
  field: HeaderField;
  selected: boolean;
  active: boolean;
  onHoverField: (fieldId: string | null) => void;
  onSelectField: (fieldId: string) => void;
}) {
  const tone = HEADER_TONE_CLASSES[field.tone];
  return (
    <button
      type="button"
      data-field-card={field.id}
      data-active={active ? 'true' : undefined}
      data-selected={selected ? 'true' : undefined}
      aria-pressed={selected}
      aria-label={`${field.name}（${field.label}），偏移 ${field.offset}，大小 ${field.size} 字节，值 ${field.value}`}
      onMouseEnter={() => onHoverField(field.id)}
      onMouseLeave={() => onHoverField(null)}
      onFocus={() => onHoverField(field.id)}
      onBlur={() => onHoverField(null)}
      onClick={() => onSelectField(field.id)}
      className={clsx(
        'group rounded-xl border px-3 py-2.5 text-left transition-all',
        active
          ? `${tone.border} bg-surface-2 shadow-[0_0_0_1px_rgba(232,241,242,0.08)]`
          : 'border-line/80 bg-ink/45 hover:border-line-strong hover:bg-surface-2/70',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={clsx('truncate font-mono text-[11px] font-semibold', tone.text)}>
          {field.name}
        </span>
        <span className="shrink-0 font-mono text-[10px] text-muted">
          +0x{hexRaw(field.offset, 2)} · {field.size}B
        </span>
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="truncate text-[12px] text-paper">{field.label}</span>
        <span className="shrink-0 font-mono text-[11px] text-muted group-hover:text-paper">
          {field.bytes.length <= 4 ? field.bytes.join(' ') : `${field.bytes.slice(0, 4).join(' ')}…`}
        </span>
      </div>
      <div className="mt-1.5 truncate font-mono text-[10.5px] text-paper/80">{field.compact}</div>
    </button>
  );
}

export function HeaderFieldCards({
  fields,
  selectedFieldId,
  activeFieldId,
  onHoverField,
  onSelectField,
}: FieldCardsProps) {
  const identFields = fields.filter((field) => field.group === 'ident');
  const headerFields = fields.filter((field) => field.group === 'header');
  return (
    <div className="space-y-5">
      {[
        { title: 'e_ident：16 字节的身份标识', list: identFields },
        { title: 'ELF 头余下字段：类型、入口与各表的位置', list: headerFields },
      ].map((group) => (
        <div key={group.title}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[12px] font-semibold text-paper/90">{group.title}</h3>
            <span className="font-mono text-[10px] text-muted">{group.list.length} 个字段</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {group.list.map((field) => (
              <FieldCard
                key={field.id}
                field={field}
                selected={selectedFieldId === field.id}
                active={activeFieldId === field.id}
                onHoverField={onHoverField}
                onSelectField={onSelectField}
              />
            ))}
          </div>
        </div>
      ))}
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
};

export function HeaderFieldInspector({
  header,
  bytes,
  field,
  isHovered,
  entryResolution,
  artifactPath,
}: FieldInspectorProps) {
  if (!field) {
    return (
      <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 text-center text-[13px] text-muted">
        <Binary className="h-5 w-5 text-code" aria-hidden="true" />
        把鼠标移到十六进制字节或字段卡片上，或点击固定一个字段，查看二进制位与解码结果。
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
      <div className="flex flex-wrap items-center justify-between gap-2">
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

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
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
          className="mt-4 rounded-xl border border-rodata/30 bg-rodata/5 p-3.5"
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
            <div className="mt-3 grid gap-2 text-[12px] sm:grid-cols-3">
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
