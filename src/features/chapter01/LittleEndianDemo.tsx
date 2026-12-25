import { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import type { ElfHeader } from '../../core/elf';
import { hexPad, hexRaw } from '../../lib/format';
import { decodeFieldInteger } from './headerFields';

type WordKind = 'type' | 'machine';

const WORD_META: Record<WordKind, { field: string; label: string }> = {
  type: { field: 'e_type', label: '文件类型' },
  machine: { field: 'e_machine', label: '目标架构' },
};

const STEPS = ['原始字节', '拆开权重', '合成结果'] as const;

export function LittleEndianDemo({ header, bytes }: { header: ElfHeader; bytes: Uint8Array }) {
  const [kind, setKind] = useState<WordKind>('type');
  const [step, setStep] = useState(0);
  const reducedMotion = useReducedMotion();
  const meta = WORD_META[kind];
  const offset = kind === 'type' ? 16 : 18;
  const raw = useMemo(() => bytes.subarray(offset, offset + 2), [bytes, offset]);
  const low = raw[0] ?? 0;
  const high = raw[1] ?? 0;
  const value = decodeFieldInteger(raw, true);
  const bigEndianValue = decodeFieldInteger(raw, false);
  const transition = { duration: reducedMotion ? 0 : 0.22, ease: 'easeOut' as const };

  const changeKind = (next: WordKind) => {
    setKind(next);
    setStep(0);
  };

  return (
    <div data-testid="endian-demo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] leading-5 text-muted">
          真实字节 <span className="font-mono text-paper">EI_DATA = {header.ident.data}</span>（
          {header.ident.data === 1 ? '小端' : '大端'}）：低位字节排在文件前面。
        </p>
        <div className="flex rounded-lg border border-line bg-ink/60 p-0.5" role="tablist" aria-label="选择演示字段">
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

      <div className="mt-4 rounded-xl border border-line/80 bg-ink/55 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-paper">{meta.field}</span>
          <span className="font-mono text-[10px] text-muted">{meta.label} · 文件偏移 +0x{offset.toString(16)}</span>
        </div>

        <div className="mt-3 flex flex-wrap items-stretch justify-center gap-3 sm:flex-nowrap">
          {[
            { byte: low, exponent: 0, weight: 1, order: '低地址 / 先出现' },
            { byte: high, exponent: 1, weight: 256, order: '高地址 / 后出现' },
          ].map((item, index) => (
            <motion.div
              key={`${kind}-${index}`}
              layout={!reducedMotion}
              transition={transition}
              className={clsx(
                'min-w-[128px] flex-1 rounded-xl border px-3 py-2.5 text-center',
                step === 1
                  ? 'border-data/45 bg-data/10'
                  : step === 2
                    ? 'border-rodata/40 bg-rodata/10'
                    : 'border-code/30 bg-code/10',
              )}
            >
              <div className="font-mono text-[24px] font-semibold leading-8 text-paper">
                0x{hexRaw(item.byte, 2)}
              </div>
              <div className="mt-1 font-mono text-[10px] text-muted">{item.order}</div>
              <div className="mt-1.5 flex h-[26px] items-center justify-center" data-testid="weight-slot">
                <AnimatePresence initial={false} mode="wait">
                  {step >= 1 && (
                    <motion.div
                      key={`weight-${step}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={transition}
                      className="whitespace-nowrap rounded-md border border-data/25 bg-ink/50 px-2 py-0.5 font-mono text-[10.5px] leading-4 text-data"
                    >
                      × 256^{item.exponent} = × {item.weight}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          ))}
          <div className="flex items-center justify-center px-1 font-mono text-lg text-muted" aria-hidden="true">
            {step >= 1 ? '→' : ''}
          </div>
          <motion.div
            layout={!reducedMotion}
            transition={transition}
            className={clsx(
              'flex min-w-[128px] flex-1 flex-col items-center justify-center rounded-xl border px-3 py-2.5 text-center',
              step === 2 ? 'border-rodata/45 bg-rodata/10' : 'border-dashed border-line bg-surface/50',
            )}
          >
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted">读取结果</div>
            {step === 2 ? (
              <motion.div
                key={`${kind}-result`}
                initial={{ opacity: 0, scale: reducedMotion ? 1 : 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={transition}
                className="mt-1 font-mono text-[22px] font-semibold leading-8 text-rodata"
                data-testid="endian-result"
              >
                {hexPad(value, 4)}
              </motion.div>
            ) : (
              <div className="mt-1 font-mono text-[22px] leading-8 text-muted/60">?</div>
            )}
            <div className="mt-1 font-mono text-[10px] text-muted">
              {kind === 'type'
                ? value === 1n
                  ? 'ET_REL'
                  : value === 2n
                    ? 'ET_EXEC'
                    : value === 3n
                      ? 'ET_DYN'
                      : `type=${value}`
                : value === 0x3en
                  ? 'EM_X86_64'
                  : `machine=${value}`}
            </div>
          </motion.div>
        </div>

        <div
          className="mt-3 h-[66px] overflow-y-auto rounded-lg border border-line/60 bg-surface/60 px-3 py-2 font-mono text-[11px] leading-6 text-paper/90 sm:h-[52px]"
          aria-live="polite"
          data-testid="endian-explanation"
        >
          {step === 0 && (
            <span>
              文件里先读到 <span className="text-code">0x{hexRaw(low, 2)}</span>，再读到{' '}
              <span className="text-code">0x{hexRaw(high, 2)}</span>。先不要急着把它们当成两个独立的数。
            </span>
          )}
          {step === 1 && (
            <span>
              小端规则：第 0 个字节乘 256<sup>0</sup>（1），第 1 个字节乘 256<sup>1</sup>（256）。
              <span className="text-data"> 0x{hexRaw(low, 2)}×1 + 0x{hexRaw(high, 2)}×256</span>
            </span>
          )}
          {step === 2 && (
            <span>
              = 0x{hexRaw(low, 2)} + 0x{hexRaw(high, 2)}00 ={' '}
              <span className="text-rodata">{hexPad(value, 4)}</span>（{value.toString(10)}）。若误按大端读会得到{' '}
              <span className="text-muted">{hexPad(bigEndianValue, 4)}</span>。
            </span>
          )}
        </div>
      </div>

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
