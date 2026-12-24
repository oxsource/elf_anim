import { useState } from 'react';
import clsx from 'clsx';
import { CheckCircle2, Crosshair, RotateCcw, XCircle } from 'lucide-react';
import type { ElfHeader } from '../../core/elf';
import { describeElfType } from '../../core/elf';
import { hexPad, hexRaw } from '../../lib/format';
import type { HeaderField } from './headerFields';

export type EntryChallengeState = {
  active: boolean;
  outcome: 'correct' | 'wrong' | null;
  clickedOffset: number | null;
  clickedFieldName?: string;
};

const TYPE_OPTIONS = [
  { value: 1, label: 'ET_REL', detail: '可重定位目标文件 (.o)' },
  { value: 2, label: 'ET_EXEC', detail: '固定地址可执行文件' },
  { value: 3, label: 'ET_DYN', detail: 'PIE 可执行文件或共享库' },
] as const;

type HeaderChallengeProps = {
  header: ElfHeader;
  bytes: Uint8Array;
  fields: HeaderField[];
  entryChallenge: EntryChallengeState;
  onStartEntry: () => void;
  onCancelEntry: () => void;
  onResetEntry: () => void;
  onSelectEntry: () => void;
};

export function HeaderChallenge({
  header,
  bytes,
  fields,
  entryChallenge,
  onStartEntry,
  onCancelEntry,
  onResetEntry,
  onSelectEntry,
}: HeaderChallengeProps) {
  const typeBytes = bytes.subarray(16, 18);
  const entryField = fields.find((field) => field.id === 'entry');
  const clickedField = fields.find(
    (field) =>
      entryChallenge.clickedOffset !== null &&
      entryChallenge.clickedOffset >= field.offset &&
      entryChallenge.clickedOffset < field.offset + field.size,
  );
  const [typeChoice, setTypeChoice] = useState<number | null>(null);

  return (
    <div className="space-y-4" data-testid="header-challenge">
      <div className="rounded-xl border border-line/80 bg-ink/50 p-3.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-code">挑战 1 / 2</p>
        <h3 className="mt-1.5 text-[13px] font-semibold text-paper">
          这个文件是 ET_REL、ET_EXEC 还是 ET_DYN？
        </h3>
        <div className="mt-3 grid gap-1.5" role="group" aria-label="选择文件类型">
          {TYPE_OPTIONS.map((option) => {
            const selected = typeChoice === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => setTypeChoice(typeChoice === option.value ? null : option.value)}
                className={clsx(
                  'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                  selected
                    ? 'border-code/50 bg-code/10 text-paper'
                    : 'border-line/70 bg-surface/50 text-muted hover:border-line-strong hover:text-paper',
                )}
              >
                <span>
                  <span className="font-mono text-[11.5px] text-paper">{option.label}</span>
                  <span className="ml-2 text-[11px] text-muted">{option.detail}</span>
                </span>
                <span className="font-mono text-[10px] text-muted">{option.value}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-2.5 min-h-[40px] text-[12px] leading-5" aria-live="polite">
          {typeChoice === null && (
            <p className="text-muted">选一个答案；提示：去偏移 16–17 的 e_type 看真实字节。</p>
          )}
          {typeChoice !== null && typeChoice === header.type && (
            <p className="flex items-start gap-1.5 text-rodata">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                回答正确：e_type 的字节 {Array.from(typeBytes, (b) => hexRaw(b, 2)).join(' ')} 按小端读为{' '}
                <span className="font-mono">{hexPad(header.type, 4)}</span> ={' '}
                {describeElfType(header.type)}。
              </span>
            </p>
          )}
          {typeChoice !== null && typeChoice !== header.type && (
            <p className="flex items-start gap-1.5 text-danger">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                再看一眼偏移 16–17：{Array.from(typeBytes, (b) => hexRaw(b, 2)).join(' ')} 按小端是{' '}
                <span className="font-mono">{hexPad(header.type, 4)}</span>，对应{' '}
                {describeElfType(header.type)}。
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-line/80 bg-ink/50 p-3.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-code">挑战 2 / 2</p>
        <h3 className="mt-1.5 text-[13px] font-semibold text-paper">
          在左侧字节显微镜里点击 e_entry 的起始字节
        </h3>
        <p className="mt-1.5 text-[12px] leading-5 text-muted">
          目标不是找数值，而是找字段在文件里的位置：e_entry 占 {entryField?.size ?? 8} 字节，从偏移{' '}
          {entryField?.offset ?? 24} 开始。
        </p>
        <div className="mt-3 min-h-[44px] rounded-lg border border-line/60 bg-surface/60 px-2.5 py-2 text-[12px] leading-5" aria-live="polite">
          {!entryChallenge.active && entryChallenge.outcome === null && (
            <p className="text-muted">准备好后点击“开始找 e_entry”，再在十六进制区域点一个字节。</p>
          )}
          {entryChallenge.active && (
            <p className="flex items-start gap-1.5 text-code">
              <Crosshair className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>挑战进行中：点击 e_entry 的第 1 个字节（不是数值，是位置）。</span>
            </p>
          )}
          {entryChallenge.outcome === 'correct' && (
            <p className="flex items-start gap-1.5 text-rodata">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                正确！偏移 {entryChallenge.clickedOffset ?? 24}（0x
                {hexRaw(entryChallenge.clickedOffset ?? 24, 4)}）就是 e_entry 的起点；这里存放{' '}
                <span className="font-mono">{hexPad(header.entry, entryField?.size === 8 ? 16 : 8)}</span>。
              </span>
            </p>
          )}
          {entryChallenge.outcome === 'wrong' && (
            <p className="flex items-start gap-1.5 text-danger">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                你点击的是偏移 {entryChallenge.clickedOffset ?? '?'}（
                {clickedField?.name ?? entryChallenge.clickedFieldName ?? '未知字段'}）。{entryChallenge.clickedOffset !== null ? `再往后找：` : ''}
                依次跳过 e_type（16–17）、e_machine（18–19）、e_version（20–23），下一个从偏移{' '}
                {entryField?.offset ?? 24} 开始。
              </span>
            </p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {!entryChallenge.active && entryChallenge.outcome === null && (
            <button
              type="button"
              onClick={onStartEntry}
              className="rounded-lg border border-code/40 bg-code/10 px-3 py-1.5 text-[12px] font-medium text-code transition-colors hover:bg-code/15"
            >
              开始找 e_entry
            </button>
          )}
          {entryChallenge.active && (
            <button
              type="button"
              onClick={onCancelEntry}
              className="rounded-lg border border-line px-3 py-1.5 text-[12px] text-muted transition-colors hover:border-line-strong hover:text-paper"
            >
              取消挑战
            </button>
          )}
          {entryChallenge.outcome !== null && (
            <button
              type="button"
              onClick={onResetEntry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              再试一次
            </button>
          )}
          <button
            type="button"
            onClick={onSelectEntry}
            className="rounded-lg border border-line px-3 py-1.5 text-[12px] text-muted transition-colors hover:border-line-strong hover:text-paper"
          >
            选中 e_entry 查看解析
          </button>
        </div>
      </div>
    </div>
  );
}
