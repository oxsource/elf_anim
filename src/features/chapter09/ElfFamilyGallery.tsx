import { useState } from 'react';
import clsx from 'clsx';
import { RealBadge, SectionHeading } from '../../components/Feedback';
import type { SecArtifactKey, SecData } from './useSecData';

const CATEGORY_TONE: Record<string, string> = {
  ET_REL: 'border-code/35 bg-code/10 text-code',
  ET_EXEC: 'border-data/35 bg-data/10 text-data',
  ET_DYN_PIE: 'border-rodata/35 bg-rodata/10 text-rodata',
  ET_DYN_SO: 'border-dyn/35 bg-dyn/10 text-dyn',
  ET_DYN_DEBUG: 'border-bss/35 bg-bss/10 text-bss',
  OTHER: 'border-line bg-surface text-muted',
};

const EXTENSIONS = [
  {
    id: 'core',
    title: 'ET_CORE · 核心转储',
    body:
      '崩溃时由内核按 core_pattern 写出的 ELF：e_type=4（ET_CORE），核心是 PT_NOTE（NT_PRSTATUS / NT_PRPSINFO / NT_FILE 等）与若干 PT_LOAD 原始内存页。内容包含进程运行时内存与 ASLR 地址，因此本仓库不内置 core 文件，也不在浏览器里伪造一个；可在自己的 Linux 环境用 ulimit -c unlimited 触发崩溃后观察 readelf -h/-l/-n 输出。',
  },
  {
    id: 'ko',
    title: 'Linux 内核模块 · .ko',
    body:
      '内核模块是 e_type=ET_REL 的 ELF，但带 .modinfo、.gnu.linkonce.this_module、__versions 等内核专用节，并依赖内核构建树里的符号与重定位规则。构建它需要目标内核的头文件 / 构建树；本仓库的 Ubuntu 容器不构建内核模块，所以 .ko 只做扩展阅读，不放伪造样本。',
  },
  {
    id: 'ebpf',
    title: 'eBPF ELF · EM_BPF',
    body:
      'BPF 程序通常以 ET_REL ELF 交付：e_machine=247（EM_BPF），包含 BPF 指令节、maps、BTF 调试信息与重定位，由 clang -target bpf 编译后交给内核校验器。它不遵循 x86-64 的装载/调用约定；本仓库没有构建真实 eBPF 产物，这里仅说明它与普通 ELF 的字段差异。',
  },
];

export function ElfFamilyGallery({ data }: { data: SecData }) {
  const [selectedId, setSelectedId] = useState<string>('greet');
  const selectedCard = data.familyCards.find((card) => card.id === selectedId);
  const archiveSelected = selectedId === 'libcalc.a';
  const selectedArtifact = selectedCard ? data.artifacts[selectedCard.id as SecArtifactKey] : undefined;
  const headerExcerpt = selectedArtifact?.readelf?.header
    .split('\n')
    .filter((line) => /Class:|Data:|Type:|Machine:|Entry point|program headers|section headers|Flags:/.test(line))
    .slice(0, 8)
    .join('\n');

  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="family-gallery" aria-label="ELF 家族图鉴">
      <SectionHeading
        eyebrow="ELF family"
        title="ELF 家族图鉴：同一个 0x7F 'ELF'，不同的 e_type 身份"
        description="真实 .o、静态 EXEC、动态 no-PIE、PIE、共享库、独立调试信息文件与静态归档并排对比 e_type / e_machine / e_entry / e_phoff / e_shoff；没有真实样本的 ET_CORE、.ko、eBPF 只做扩展阅读，绝不放伪造文件。"
        right={<RealBadge>真实产物 · {data.familyCards.length} 个 ELF + 1 个 ar 归档</RealBadge>}
      />

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3" role="group" aria-label="ELF 家族卡片">
        {data.familyCards.map((card) => {
          const active = card.id === selectedId;
          return (
            <button
              key={card.id}
              type="button"
              data-testid={`family-card-${card.id}`}
              aria-pressed={active}
              onClick={() => setSelectedId(card.id)}
              className={clsx(
                'rounded-xl border p-3 text-left transition-colors',
                active
                  ? 'border-code/55 bg-code/10'
                  : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/55',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[12px] font-semibold text-paper">{card.path}</span>
                <span className={clsx('rounded-full border px-2 py-0.5 font-mono text-[9.5px]', CATEGORY_TONE[card.category])}>
                  {card.categoryLabel}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-5 text-muted">{card.caption}</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[10.5px]">
                <div>
                  <dt className="text-muted">e_type</dt>
                  <dd className="text-paper/85">
                    {card.typeValue} · {card.typeName}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">e_machine</dt>
                  <dd className="text-paper/85">{card.machineValue} · EM_X86_64</dd>
                </div>
                <div>
                  <dt className="text-muted">e_entry</dt>
                  <dd className="text-paper/85">{card.entry}</dd>
                </div>
                <div>
                  <dt className="text-muted">e_phoff / e_shoff</dt>
                  <dd className="text-paper/85">
                    {card.phoff} / {card.shoff}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">phnum / shnum</dt>
                  <dd className="text-paper/85">
                    {card.phnum} / {card.shnum}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">PT_INTERP / SONAME</dt>
                  <dd className="truncate text-paper/85">{card.interp ?? card.soname ?? '—'}</dd>
                </div>
              </dl>
            </button>
          );
        })}

        <button
          type="button"
          data-testid="family-card-libcalc.a"
          aria-pressed={archiveSelected}
          onClick={() => setSelectedId('libcalc.a')}
          className={clsx(
            'rounded-xl border p-3 text-left transition-colors',
            archiveSelected
              ? 'border-code/55 bg-code/10'
              : 'border-dashed border-line-strong bg-ink/45 hover:border-code/40 hover:bg-surface-2/55',
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[12px] font-semibold text-paper">{data.archive.path}</span>
            <span className="rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[9.5px] text-muted">
              ar 静态归档（不是 ELF）
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-5 text-muted">
            链接器按需抽取成员的归档文件：用 !&lt;arch&gt; 成员表与 nm -s 符号索引组织 .o，本身没有 ELF 头与 program header。
          </p>
          <p className="mt-2 font-mono text-[10.5px] leading-5 text-paper/80">
            成员：{data.archive.members.trim().split('\n').filter(Boolean).join('、') || '—'}
          </p>
        </button>
      </div>

      <div className="mt-4 rounded-2xl border border-line bg-ink/45 p-4" data-testid="family-detail">
        {selectedCard ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[13px] font-semibold text-paper" data-testid="family-detail-title">
                {selectedCard.path}
              </h3>
              <span className={clsx('rounded-full border px-2.5 py-0.5 font-mono text-[10px]', CATEGORY_TONE[selectedCard.category])}>
                {selectedCard.categoryLabel}
              </span>
            </div>
            <p className="mt-1.5 text-[12px] leading-6 text-muted">{selectedCard.caption}</p>
            <dl className="mt-3 grid gap-1.5 font-mono text-[11px] sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
                <dt className="text-[10px] text-muted">e_type（数值 + 名称）</dt>
                <dd className="text-paper/90" data-testid="family-detail-type">
                  {selectedCard.typeValue} · {selectedCard.typeName}
                </dd>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
                <dt className="text-[10px] text-muted">e_machine</dt>
                <dd className="text-paper/90">
                  {selectedCard.machineValue} · {selectedCard.machineName}
                </dd>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
                <dt className="text-[10px] text-muted">e_entry</dt>
                <dd className="text-paper/90">{selectedCard.entry}</dd>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
                <dt className="text-[10px] text-muted">e_phoff / e_shoff</dt>
                <dd className="text-paper/90">
                  {selectedCard.phoff} / {selectedCard.shoff}
                </dd>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
                <dt className="text-[10px] text-muted">e_phnum / e_shnum / e_flags</dt>
                <dd className="text-paper/90">
                  {selectedCard.phnum} / {selectedCard.shnum} / {selectedCard.flags}
                </dd>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
                <dt className="text-[10px] text-muted">PT_INTERP</dt>
                <dd className="break-all text-paper/90">{selectedCard.interp ?? '—'}</dd>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
                <dt className="text-[10px] text-muted">DT_SONAME</dt>
                <dd className="break-all text-paper/90">{selectedCard.soname ?? '—'}</dd>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
                <dt className="text-[10px] text-muted">DT_NEEDED</dt>
                <dd className="break-all text-paper/90">{selectedCard.needed.join('、') || '—'}</dd>
              </div>
            </dl>
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-line/75 bg-ink/70 p-3">
                <p className="font-mono text-[10px] text-muted">前 16 字节（e_ident + e_type + e_machine）</p>
                <p className="mt-1.5 break-all font-mono text-[11px] leading-5 text-paper/90" data-testid="family-detail-bytes">
                  {selectedCard.first16Hex}
                </p>
                <p className="mt-1.5 font-mono text-[10px] text-muted">
                  程序头类型：{selectedCard.programTypes.join('、') || '无（e_phnum = 0）'}
                </p>
              </div>
              <div className="rounded-xl border border-code/25 bg-code/5 p-3">
                <p className="font-mono text-[10px] text-code">readelf -h 摘录（{selectedArtifact?.path ?? selectedCard.path}）</p>
                <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-paper/85" data-testid="family-detail-readelf">
                  {headerExcerpt ?? '（无 readelf 摘录）'}
                </pre>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[13px] font-semibold text-paper" data-testid="family-detail-title">
                {data.archive.path}
              </h3>
              <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-[10px] text-muted">
                ar 静态归档（不是 ELF）
              </span>
            </div>
            <p className="mt-1.5 text-[12px] leading-6 text-muted">
              libcalc.a 是 GNU ar 归档，不是 ELF 文件：它没有 ELF 头和程序头，而是由成员 .o 与符号索引组成；
              <span className="font-mono"> ar t</span> 列出成员，<span className="font-mono">nm -s</span> 打印符号索引。链接器只在需要解析未定义符号时才按需抽取成员（见第 4 章）。
            </p>
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-line/75 bg-ink/70 p-3">
                <p className="font-mono text-[10px] text-muted">ar t 成员列表（真实输出）</p>
                <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-paper/90" data-testid="family-archive-members">
                  {data.archive.members.trimEnd()}
                </pre>
              </div>
              <div className="rounded-xl border border-line/75 bg-ink/70 p-3">
                <p className="font-mono text-[10px] text-muted">nm -s 符号索引（真实输出）</p>
                <pre className="mt-1.5 max-h-44 overflow-auto whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-paper/85" data-testid="family-archive-symbols">
                  {data.archive.symbolIndex.trimEnd()}
                </pre>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="mt-4">
        <p className="font-mono text-[10px] uppercase tracking-wider text-muted">扩展阅读 · 以下类别没有提供真实样本</p>
        <div className="mt-2 grid gap-2.5 lg:grid-cols-3">
          {EXTENSIONS.map((item) => (
            <div
              key={item.id}
              data-testid={`family-ext-${item.id}`}
              className="rounded-xl border border-dashed border-line-strong bg-ink/40 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[11.5px] font-semibold text-paper">{item.title}</p>
                <span className="rounded-full border border-data/30 bg-data/10 px-2 py-0.5 font-mono text-[9.5px] text-data">
                  扩展阅读 · 无真实样本
                </span>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-6 text-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
