import clsx from 'clsx';
import { ShieldCheck } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import type { PatchResult, RealPatchCheck } from './linkerModel';
import type { CalcLinkData } from './useCalcLinkData';

const fmtAddr = (value: bigint) => hexPad(value, 8);
const fmtAddendValue = (value: bigint) =>
  value < 0n ? `(−0x${(-value).toString(16)})` : `+0x${value.toString(16)}`;

const CLASSIC_TYPES: Array<{ type: string; slug: string; label: string }> = [
  { type: 'R_X86_64_PLT32', slug: 'plt32', label: '过程调用（PLT32）' },
  { type: 'R_X86_64_PC32', slug: 'pc32', label: 'PC 相对（PC32）' },
  { type: 'R_X86_64_64', slug: 'abs64', label: '绝对地址（64）' },
];

type RelatedRow = {
  address: bigint;
  bytes: number[];
  asm: string;
  isTarget: boolean;
  patchByteStart?: number;
};

function readI32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)
  );
}

function readU64(bytes: Uint8Array, offset: number): bigint {
  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
  return view.getBigUint64(0, true);
}

function signed8(byte: number): number {
  return byte > 127 ? byte - 256 : byte;
}

function disp(value: number): string {
  const magnitude = Math.abs(value);
  return `${value < 0 ? '-' : '+'}0x${magnitude.toString(16)}`;
}

function decodeAt(
  bytes: Uint8Array,
  fileOffset: number,
  address: bigint,
  symbolAddress: bigint,
  symbolName: string,
): { length: number; asm: string } | undefined {
  const b0 = bytes[fileOffset];
  const b1 = bytes[fileOffset + 1];
  const b2 = bytes[fileOffset + 2];
  if (b0 === undefined) return undefined;

  if (b0 === 0xe8 && fileOffset + 5 <= bytes.length) {
    const target = address + 5n + BigInt(readI32(bytes, fileOffset + 1));
    const sym = target === symbolAddress ? ` <${symbolName}>` : '';
    return { length: 5, asm: `call ${fmtAddr(target)}${sym}` };
  }
  if (b0 === 0x89 && b1 === 0xc7) return { length: 2, asm: 'mov edi,eax' };
  if (b0 === 0xb8 && fileOffset + 5 <= bytes.length) {
    const immediate = readI32(bytes, fileOffset + 1) >>> 0;
    return { length: 5, asm: `mov eax,0x${immediate.toString(16)}` };
  }
  if (b0 === 0x0f && b1 === 0x05) return { length: 2, asm: 'syscall' };
  if (b0 === 0x8b && b1 === 0x45 && fileOffset + 3 <= bytes.length) {
    return { length: 3, asm: `mov eax,DWORD PTR [rbp${disp(signed8(b2 ?? 0))}]` };
  }
  if (b0 === 0x89 && b1 === 0x05 && fileOffset + 6 <= bytes.length) {
    const d = readI32(bytes, fileOffset + 2);
    const target = address + 6n + BigInt(d);
    const sym = target === symbolAddress ? ` <${symbolName}>` : '';
    return {
      length: 6,
      asm: `mov DWORD PTR [rip${disp(d)}],eax${sym ? ` # ${fmtAddr(target)}${sym}` : ''}`,
    };
  }
  if (b0 === 0x48 && b1 === 0x8b && b2 === 0x05 && fileOffset + 7 <= bytes.length) {
    const d = readI32(bytes, fileOffset + 3);
    const target = address + 7n + BigInt(d);
    return {
      length: 7,
      asm: `mov rax,QWORD PTR [rip${disp(d)}] # ${fmtAddr(target)}`,
    };
  }
  if (b0 === 0x0f && b1 === 0xb6 && b2 === 0x00) {
    return { length: 3, asm: 'movzx eax,BYTE PTR [rax]' };
  }
  return { length: 1, asm: `.byte 0x${b0.toString(16).padStart(2, '0')}` };
}

function collectRelatedRows(
  data: CalcLinkData,
  patch: PatchResult,
  check: RealPatchCheck,
): RelatedRow[] {
  const calc = data.finals.calc;
  const section = calc.elf.sections.find(
    (candidate) => candidate.index !== 0 && candidate.name === patch.targetSection,
  );
  if (!section) return [];
  const sectionStart = Number(section.addr);
  const fileStart = Number(section.offset);

  if (patch.targetSection !== '.text') {
    const slotCount = Math.min(4, Math.floor(Number(section.size) / 8));
    const rows: RelatedRow[] = [];
    for (let index = 0; index < slotCount; index += 1) {
      const address = section.addr + BigInt(index * 8);
      const bytes = Array.from(
        calc.bytes.subarray(fileStart + index * 8, fileStart + index * 8 + 8),
      );
      rows.push({
        address,
        bytes,
        asm: `.quad ${fmtAddr(readU64(calc.bytes, fileStart + index * 8))}`,
        isTarget: address === check.realPlace,
        ...(address === check.realPlace ? { patchByteStart: 0 } : {}),
      });
    }
    return rows;
  }

  let startAddress = check.realPlace - 1n;
  if (patch.type === 'R_X86_64_PC32') {
    const guess = check.realPlace - 5n;
    const guessOffset = Number(guess) - sectionStart;
    const bytes = calc.bytes;
    if (bytes[fileStart + guessOffset] === 0x8b && bytes[fileStart + guessOffset + 1] === 0x45) {
      startAddress = guess;
    } else {
      startAddress = check.realPlace - 2n;
    }
  }
  if (startAddress < section.addr) startAddress = section.addr;

  const rows: RelatedRow[] = [];
  let address = startAddress;
  for (let index = 0; index < 4; index += 1) {
    const offset = Number(address) - sectionStart;
    const decoded = decodeAt(
      calc.bytes,
      fileStart + offset,
      address,
      check.realSymbolAddress,
      patch.symbol,
    );
    if (!decoded) break;
    const rowBytes = Array.from(
      calc.bytes.subarray(fileStart + offset, fileStart + offset + decoded.length),
    );
    const isTarget =
      check.realPlace >= address &&
      check.realPlace + BigInt(patch.width) <= address + BigInt(decoded.length);
    rows.push({
      address,
      bytes: rowBytes,
      asm: decoded.asm,
      isTarget,
      ...(isTarget ? { patchByteStart: Number(check.realPlace - address) } : {}),
    });
    address += BigInt(decoded.length);
  }
  return rows;
}

export function RelocationFlow({
  data,
  patches,
  realChecks,
}: {
  data: CalcLinkData;
  patches: PatchResult[];
  realChecks: RealPatchCheck[];
}) {
  const realVerified = realChecks.filter((check) => check.matchesReal).length;
  const examples = CLASSIC_TYPES.map((spec) => {
    const patch = patches.find((candidate) => candidate.type === spec.type);
    const check = patch
      ? realChecks.find((candidate) => candidate.patchKey === patch.key)
      : undefined;
    return patch && check ? { ...spec, patch, check } : undefined;
  }).filter((example): example is NonNullable<typeof example> => Boolean(example));

  return (
    <section className="panel p-5 sm:p-6" aria-label="重定位打补丁" data-testid="patch-section">
      <SectionHeading
        eyebrow="05 · Relocation"
        title="重定位的过程：三种经典类型怎样写入字节"
        description="从真实 calc 的重定位表各取一个经典类型：条目显示相关汇编，代入公式按 S / A / P 规则计算结果；顶部汇总真实文件字节校验。"
        right={
          <span className="mono-chip">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            {patches.length} 条可写重定位 · 真实字节 {realVerified} / {realChecks.length}
          </span>
        }
      />

      <div
        className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-rodata/25 bg-rodata/5 px-3.5 py-2.5 text-[12px] leading-5 text-muted"
        data-testid="patch-summary"
      >
        <span className="inline-flex items-center gap-1.5 text-rodata">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          真实 calc 字节校验：
          <span className="font-mono">
            {realVerified} / {realChecks.length}
          </span>
        </span>
        <span>
          .rela.text 5 条 + .rela.data 3 条；下面以 PLT32 / PC32 / R_X86_64_64 各一条为例。
        </span>
        <span className="font-mono text-[10px] text-muted">
          S = 符号地址 · A = 加数 · P = 补丁位置
        </span>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3" data-testid="relocation-flow">
        {examples.map(({ patch, check, slug, label, type }) => {
          const rows = collectRelatedRows(data, patch, check);
          const isData = patch.targetSection !== '.text';
          return (
            <article
              key={slug}
              className="flex min-w-0 flex-col rounded-2xl border border-line/80 bg-ink/45 p-3"
              data-testid={`relocation-${slug}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-mono text-[11px] font-semibold text-dyn">{type}</p>
                  <p className="text-[10.5px] text-muted">{label}</p>
                </div>
                <span className="shrink-0 rounded-md border border-line/80 bg-surface-2/70 px-1.5 py-0.5 font-mono text-[9.5px] text-paper/85">
                  {patch.width} B
                </span>
              </div>

              <div
                className="mt-2.5 rounded-xl border border-line/70 bg-ink/50 p-2.5"
                data-testid={`relocation-entry-${slug}`}
              >
                <p className="font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
                  汇编片段
                </p>
                <div className="mt-1.5 space-y-0.5 font-mono text-[9px] leading-4">
                  {rows.map((row, index) => (
                    <div
                      key={String(row.address)}
                      data-testid={`relocation-instruction-${slug}-${index}`}
                      data-target={row.isTarget ? 'true' : undefined}
                      className={clsx(
                        'rounded-md px-1.5 py-0.5',
                        row.isTarget
                          ? isData
                            ? 'bg-data/10 ring-1 ring-inset ring-data/40'
                            : 'bg-code/10 ring-1 ring-inset ring-code/40'
                          : 'bg-ink/35',
                      )}
                    >
                      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                        <span className="shrink-0 text-[8.5px] text-muted/70">
                          {hexPad(row.address, 8)}
                        </span>
                        <span className="inline-flex shrink-0 flex-wrap gap-0.5 text-[8.5px]">
                          {row.bytes.map((byte, byteIndex) => {
                            const inPatch =
                              row.patchByteStart !== undefined &&
                              byteIndex >= row.patchByteStart &&
                              byteIndex < row.patchByteStart + patch.width;
                            return (
                              <span
                                key={byteIndex}
                                data-target-byte={inPatch ? 'true' : undefined}
                                className={clsx(
                                  'rounded border px-0.5 py-px',
                                  inPatch
                                    ? isData
                                      ? 'border-data/40 bg-data/15 text-data'
                                      : 'border-code/40 bg-code/15 text-code'
                                    : 'border-line/50 bg-ink/45 text-muted',
                                )}
                              >
                                {byte.toString(16).padStart(2, '0')}
                              </span>
                            );
                          })}
                        </span>
                        <span className="min-w-0 break-words text-paper/90">{row.asm}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="mt-2.5 rounded-xl border border-line/70 bg-ink/50 p-2.5"
                data-testid={`relocation-formula-${slug}`}
              >
                <p className="font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
                  代入公式
                </p>
                <p className="mt-1.5 font-mono text-[10px] font-semibold leading-4 text-paper/85">
                  {patch.formula === 'pc32' ? 'S + A − P' : 'S + A'}
                </p>
                <p className="mt-1 break-all font-mono text-[10px] leading-5 text-paper/85">
                  {fmtAddr(check.realSymbolAddress)} + {fmtAddendValue(patch.addend)}
                  {patch.formula === 'pc32' && <> − {fmtAddr(check.realPlace)}</>}
                  {' = '}
                  <span
                    data-testid={`relocation-result-${slug}`}
                    className="font-semibold text-rodata"
                  >
                    {fmtAddr(check.realValue)}
                  </span>
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
