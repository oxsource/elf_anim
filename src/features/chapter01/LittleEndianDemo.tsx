import { useState } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { hexPad, hexRaw } from '../../lib/format';
import { decodeFieldInteger } from './headerFields';

type WordKind = 'type' | 'machine';

const WORD_META: Record<
  WordKind,
  { field: string; label: string; offset: number; low: number; high: number; result: string }
> = {
  type: {
    field: 'e_type',
    label: '文件类型',
    offset: 16,
    low: 0x03,
    high: 0x00,
    result: 'ET_DYN',
  },
  machine: {
    field: 'e_machine',
    label: '目标架构',
    offset: 18,
    low: 0x3e,
    high: 0x00,
    result: 'EM_X86_64',
  },
};

const STEPS = ['文件字节', '字节归位', '合并读取'] as const;

export function LittleEndianDemo() {
  const [kind, setKind] = useState<WordKind>('type');
  const [step, setStep] = useState(0);
  const reducedMotion = useReducedMotion();
  const meta = WORD_META[kind];
  const raw = new Uint8Array([meta.low, meta.high]);
  const value = decodeFieldInteger(raw, true);
  const bigEndianValue = decodeFieldInteger(raw, false);
  const transition = { duration: reducedMotion ? 0 : 0.35, ease: 'easeOut' as const };

  const changeKind = (next: WordKind) => {
    setKind(next);
    setStep(0);
  };

  const slots = [
    { id: 'high', bits: 'bits 15–8', label: '高字节', fileIndex: 1, byte: meta.high },
    { id: 'low', bits: 'bits 7–0', label: '低字节', fileIndex: 0, byte: meta.low },
  ];
  const fileBytes = [
    { index: 0, offset: meta.offset, byte: meta.low, role: '低地址 · 低字节' },
    { index: 1, offset: meta.offset + 1, byte: meta.high, role: '高地址 · 高字节' },
  ];

  return (
    <div data-testid="endian-demo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] leading-5 text-muted">
          规范编码示例：{meta.field} = <span className="font-mono text-paper">{meta.result}</span>，
          小端把低位字节排在文件前面。
        </p>
        <div
          className="flex rounded-lg border border-line bg-ink/60 p-0.5"
          role="tablist"
          aria-label="选择演示字段"
        >
          {(Object.keys(WORD_META) as WordKind[]).map((candidate) => (
            <button
              key={candidate}
              type="button"
              role="tab"
              aria-selected={kind === candidate}
              onClick={() => changeKind(candidate)}
              className={clsx(
                'rounded-md px-2.5 py-1 font-mono text-[10.5px] transition-colors',
                kind === candidate ? 'bg-code/15 text-code' : 'text-muted hover:text-paper',
              )}
            >
              {WORD_META[candidate].field}
            </button>
          ))}
        </div>
      </div>

      <LayoutGroup>
        <div
          data-testid="endian-scene"
          className="mt-4 flex h-[286px] flex-col rounded-xl border border-line/80 bg-ink/55 p-3.5"
        >
          <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-muted">
            <span>文件中的字节（低地址 → 高地址）</span>
            <span>
              {meta.field} · 文件偏移 +0x{meta.offset.toString(16)}
            </span>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-3">
            {fileBytes.map((item) => (
              <div
                key={item.index}
                className="min-w-0 rounded-lg border border-line/60 bg-surface/40 px-2.5 py-1.5"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] text-muted">
                  <span>+0x{hexRaw(item.offset, 2)}</span>
                  <span className="truncate">{item.role}</span>
                </div>
                {step === 0 ? (
                  <motion.div
                    layoutId={`endian-byte-${item.index}`}
                    transition={transition}
                    data-testid={`endian-file-byte-${item.index}`}
                    className="mt-1.5 flex h-12 items-center justify-center rounded-md border border-code/35 bg-code/10 font-mono text-[22px] font-semibold text-paper"
                  >
                    0x{hexRaw(item.byte, 2)}
                  </motion.div>
                ) : (
                  <div
                    aria-hidden="true"
                    className="mt-1.5 flex h-12 items-center justify-center rounded-md border border-dashed border-line/70 font-mono text-[10px] text-muted/55"
                  >
                    已移入 16 位值
                  </div>
                )}
              </div>
            ))}
          </div>

          <div
            className="my-2 flex items-center justify-center gap-2 font-mono text-[10px] text-muted"
            aria-hidden="true"
          >
            <span>文件顺序</span>
            <ArrowRight className="h-3.5 w-3.5 rotate-[-90deg] text-code" />
            <span>按小端装入 16 位值</span>
          </div>

          <div className="grid grid-cols-2 gap-3" aria-label="16 位值中的字节位置">
            {slots.map((slot) => (
              <div
                key={slot.id}
                data-testid={`endian-slot-${slot.id}`}
                className={clsx(
                  'min-w-0 rounded-lg border px-2.5 py-1.5 transition-colors',
                  step >= 1
                    ? 'border-rodata/35 bg-rodata/5'
                    : 'border-dashed border-line/70 bg-ink/30',
                )}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] text-muted">
                  <span>{slot.bits}</span>
                  <span>{slot.label}</span>
                </div>
                {step >= 1 ? (
                  <motion.div
                    layoutId={`endian-byte-${slot.fileIndex}`}
                    transition={transition}
                    className={clsx(
                      'mt-1.5 flex h-12 items-center justify-center rounded-md border font-mono text-[22px] font-semibold text-paper',
                      step === 2
                        ? 'border-rodata/50 bg-rodata/15'
                        : 'border-rodata/35 bg-rodata/10',
                    )}
                  >
                    0x{hexRaw(slot.byte, 2)}
                  </motion.div>
                ) : (
                  <div
                    data-testid={`endian-slot-placeholder-${slot.id}`}
                    className="mt-1.5 flex h-12 items-center justify-center rounded-md border border-dashed border-line/60 font-mono text-[18px] text-muted/45"
                  >
                    ?
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex h-[46px] shrink-0 items-center justify-center rounded-lg border border-line/60 bg-surface/45 px-3">
            {step === 2 ? (
              <motion.div
                key={`${kind}-result`}
                initial={{ opacity: 0, scale: reducedMotion ? 1 : 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={transition}
                className="flex items-baseline gap-2 font-mono"
              >
                <span className="text-[10px] uppercase tracking-wider text-muted">
                  16 位读取结果
                </span>
                <span
                  data-testid="endian-result"
                  className="text-[22px] font-semibold leading-7 text-rodata"
                >
                  {hexPad(value, 4)}
                </span>
                <span className="text-[11px] text-paper/80">{meta.result}</span>
              </motion.div>
            ) : (
              <motion.span
                key="pending"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={transition}
                className="font-mono text-[10.5px] text-muted/80"
              >
                完成字节归位后显示 16 位读取结果
              </motion.span>
            )}
          </div>
        </div>
      </LayoutGroup>

      <p
        data-testid="endian-note"
        className="mt-3 rounded-lg border border-line/60 bg-surface/60 px-3 py-2 text-[11.5px] leading-5 text-muted"
      >
        <span className="font-medium text-paper/85">计算备注：</span>
        文件里先读到 <span className="font-mono text-code">
          0x{hexRaw(meta.low, 2)}
        </span> 再读到 <span className="font-mono text-code">0x{hexRaw(meta.high, 2)}</span>
        ；小端把第 0 个字节当作低位字节，
        {meta.field} = 0x{hexRaw(meta.low, 2)}×256<sup>0</sup> + 0x{hexRaw(meta.high, 2)}×256
        <sup>1</sup> = <span className="font-mono text-paper">{hexPad(value, 4)}</span>（
        {value.toString(10)}，{meta.result}）；若误按大端读取会得到{' '}
        <span className="font-mono text-muted">{hexPad(bigEndianValue, 4)}</span>（
        {bigEndianValue.toString(10)}）。
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="小端演示步骤">
          {STEPS.map((label, index) => (
            <button
              key={label}
              type="button"
              aria-current={step === index ? 'step' : undefined}
              onClick={() => setStep(index)}
              className={clsx(
                'rounded-md px-2 py-1 font-mono text-[10px] transition-colors',
                step === index
                  ? 'bg-code/15 text-code'
                  : 'text-muted hover:bg-surface-2 hover:text-paper',
              )}
            >
              {index + 1}. {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStep((current) => Math.max(0, current - 1))}
            disabled={step === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
            上一步
          </button>
          <button
            type="button"
            onClick={() => setStep((current) => (current === 2 ? 0 : current + 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-code/35 bg-code/10 px-2.5 py-1.5 text-[11px] font-medium text-code transition-colors hover:bg-code/15"
          >
            {step === 2 ? (
              <>
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                重播
              </>
            ) : (
              <>
                下一步
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
