import { useState } from 'react';
import clsx from 'clsx';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { toSamplePackagePath } from '../../data/samples';
import type { SecArtifactKey, SecData } from './useSecData';

const VARIANT_LABELS: Record<string, string> = {
  runtime: 'runtime（未剥离，-g）',
  runtime_stripped: 'runtime_stripped（strip --strip-all）',
  runtime_debuglink: 'runtime_debuglink（--strip-debug + .gnu_debuglink）',
  'runtime.debug': 'runtime.debug（objcopy --only-keep-debug）',
};

export function StripLab({ data }: { data: SecData }) {
  const [selectedId, setSelectedId] = useState<string>('runtime');
  const variants = data.stripLab.variants;
  const variant = variants.find((candidate) => candidate.id === selectedId) ?? variants[0];
  const runOutput = data.artifacts[variant.id as SecArtifactKey]?.run?.stdout;

  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="strip-lab" aria-label="strip 实验室">
      <SectionHeading
        eyebrow="Strip lab"
        title="strip 实验室：.symtab/.debug_* 消失或外置，.dynsym 仍留下"
        description="四个文件来自同一个 runtime 二进制：strip --strip-all 删掉符号表与调试节；objcopy --only-keep-debug 把调试信息抽成 runtime.debug；strip --strip-debug 后由 objcopy --add-gnu-debuglink 写入文件名 + 补齐 + CRC32。三者运行输出都与原版一致。"
        right={
          <>
            <RealBadge>真实产物 · 四个 runtime 变体 + 真实 binutils 命令</RealBadge>
            <DemoBadge>参考实现 · GDB 查找 debuglink 的顺序</DemoBadge>
          </>
        }
      />

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label="选择 runtime 变体">
        {variants.map((item) => {
          const active = item.id === variant.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`strip-variant-${item.id}`}
              aria-pressed={active}
              onClick={() => setSelectedId(item.id)}
              className={clsx(
                'rounded-xl border px-3 py-2 text-left transition-colors',
                active
                  ? 'border-code/55 bg-code/10'
                  : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
              )}
            >
              <span className={clsx('block font-mono text-[11.5px] font-semibold', active ? 'text-code' : 'text-paper')}>
                {VARIANT_LABELS[item.id] ?? item.label}
              </span>
              <span className="mt-1 block font-mono text-[10px] text-muted">
                {item.size} B · .symtab {item.symtabEntries ?? '无'} · .debug_* {item.debugSections.length}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-line/80 bg-ink/45" data-testid="strip-table">
        <table className="w-full min-w-[720px] border-collapse text-left text-[12px]">
          <thead>
            <tr className="border-b border-line/80 font-mono text-[10px] uppercase tracking-wider text-muted">
              <th scope="col" className="px-3 py-2 font-medium">变体</th>
              <th scope="col" className="px-3 py-2 font-medium">.symtab</th>
              <th scope="col" className="px-3 py-2 font-medium">.dynsym</th>
              <th scope="col" className="px-3 py-2 font-medium">.debug_*</th>
              <th scope="col" className="px-3 py-2 font-medium">.gnu_debuglink</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">文件大小</th>
            </tr>
          </thead>
          <tbody>
            {variants.map((item) => (
              <tr
                key={item.id}
                data-testid={`strip-row-${item.id}`}
                onClick={() => setSelectedId(item.id)}
                className={clsx(
                  'cursor-pointer border-b border-line/50 last:border-b-0',
                  item.id === variant.id ? 'bg-code/10' : 'hover:bg-surface/50',
                )}
              >
                <th scope="row" className="whitespace-nowrap px-3 py-2 font-mono text-[11px] font-medium text-paper/90">
                  {item.id}
                </th>
                <td className="px-3 py-2 font-mono text-[11px]">
                  {item.symtabEntries === null ? (
                    <span className="text-data">不存在</span>
                  ) : (
                    <span className="text-rodata">{item.symtabEntries} 项</span>
                  )}
                </td>
                <td className="px-3 py-2 font-mono text-[11px] text-paper/85">
                  {item.dynsymEntries} 项{item.dynsymFileBacked ? '' : '（NOBITS，无内容）'}
                </td>
                <td className="px-3 py-2 font-mono text-[11px]">
                  {item.debugSections.length === 0 ? (
                    <span className="text-data">0 个</span>
                  ) : (
                    <span className="text-rodata">{item.debugSections.length} 个</span>
                  )}
                </td>
                <td className="px-3 py-2 font-mono text-[11px]">
                  {item.hasDebuglinkSection ? (
                    <span className="text-rodata">有（{item.debuglink?.sectionSize} B）</span>
                  ) : (
                    <span className="text-muted">无</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right font-mono text-[11px] text-muted">{item.size} B</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div className="rounded-2xl border border-line bg-ink/45 p-4" data-testid="strip-detail">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11.5px] font-semibold text-code">{VARIANT_LABELS[variant.id] ?? variant.label}</p>
            <span className="mono-chip">{variant.path}</span>
          </div>
          <p className="mt-2 text-[12px] leading-6 text-paper/85">{variant.description}</p>

          <dl className="mt-3 grid gap-1.5 sm:grid-cols-3">
            <div className="rounded-xl border border-line/70 bg-surface/55 px-3 py-2">
              <dt className="font-mono text-[10px] text-muted">.symtab</dt>
              <dd className="mt-0.5 font-mono text-[12px] text-paper" data-testid="strip-symtab">
                {variant.symtabEntries === null ? '不存在（已剥离）' : `${variant.symtabEntries} 项`}
              </dd>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface/55 px-3 py-2">
              <dt className="font-mono text-[10px] text-muted">.dynsym（动态链接必需）</dt>
              <dd className="mt-0.5 font-mono text-[12px] text-paper" data-testid="strip-dynsym-count">
                {variant.dynsymEntries} 项{variant.dynsymFileBacked ? ' · 文件中有内容' : ' · NOBITS，无文件内容'}
              </dd>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface/55 px-3 py-2">
              <dt className="font-mono text-[10px] text-muted">.debug_* 节</dt>
              <dd className="mt-0.5 font-mono text-[12px] text-paper" data-testid="strip-debug-count">
                {variant.debugSections.length} 个
              </dd>
            </div>
          </dl>

          <div className="mt-3 rounded-xl border border-line/75 bg-surface/55 p-3" data-testid="strip-sections">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">.debug_* 节清单</p>
            {variant.debugSections.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {variant.debugSections.map((name) => (
                  <span key={name} className="rounded-md border border-code/25 bg-code/10 px-1.5 py-0.5 font-mono text-[10px] text-code">
                    {name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted">没有 .debug_* 节（调试信息已被删除或外置到 runtime.debug）。</p>
            )}
          </div>

          <div className="mt-3 rounded-xl border border-line/75 bg-surface/55 p-3" data-testid="strip-dynsym">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">.dynsym 里保留下来的动态符号</p>
            {variant.preservedDynsym.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {variant.preservedDynsym.map((name) => (
                  <span key={name} className="rounded-md border border-rodata/25 bg-rodata/10 px-1.5 py-0.5 font-mono text-[10px] text-rodata">
                    {name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted">
                runtime.debug 的 .dynsym 节头仍然是 NOBITS（9 项占位），文件里没有可读的动态符号内容；装载节全部变为 NOBITS，仅保留调试节、.symtab、.comment 与 notes。
              </p>
            )}
          </div>

          {runOutput && (
            <div className="mt-3 rounded-xl border border-rodata/25 bg-rodata/5 p-3" data-testid="strip-run">
              <p className="font-mono text-[10px] text-muted">真实运行输出（strip 后行为不变）</p>
              <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-paper/85">
                {runOutput.trimEnd()}
              </pre>
            </div>
          )}
        </div>

        <div className="space-y-3">
          {variant.debuglink && (
            <div className="rounded-2xl border border-rodata/35 bg-rodata/5 p-4" data-testid="strip-debuglink" data-crc={variant.debuglink.crcMatches ? 'match' : 'mismatch'}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[11.5px] font-semibold text-rodata">.gnu_debuglink 校验（真实字节）</p>
                <span
                  className={clsx(
                    'rounded-full border px-2.5 py-0.5 font-mono text-[10px]',
                    variant.debuglink.crcMatches
                      ? 'border-rodata/40 bg-rodata/10 text-rodata'
                      : 'border-danger/40 bg-danger/10 text-danger',
                  )}
                >
                  {variant.debuglink.crcMatches ? 'CRC32 匹配 ✓' : 'CRC32 不匹配'}
                </span>
              </div>
              <dl className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                <div className="rounded-lg border border-line/70 bg-ink/55 px-2.5 py-1.5">
                  <dt className="font-mono text-[10px] text-muted">存储的文件名 / 补齐</dt>
                  <dd className="font-mono text-[11.5px] text-paper">
                    {variant.debuglink.fileName} · {variant.debuglink.paddingBytes} 字节补齐
                  </dd>
                </div>
                <div className="rounded-lg border border-line/70 bg-ink/55 px-2.5 py-1.5">
                  <dt className="font-mono text-[10px] text-muted">节位置 / 大小</dt>
                  <dd className="font-mono text-[11.5px] text-paper">
                    文件偏移 {variant.debuglink.sectionOffset.toString(16)}h · {variant.debuglink.sectionSize} B
                  </dd>
                </div>
                <div className="rounded-lg border border-line/70 bg-ink/55 px-2.5 py-1.5">
                  <dt className="font-mono text-[10px] text-muted">.gnu_debuglink 存储的 CRC32（小端）</dt>
                  <dd className="font-mono text-[11.5px] text-paper">
                    {variant.debuglink.storedCrcText} · 字节 {variant.debuglink.storedCrcBytesHex}
                  </dd>
                </div>
                <div className="rounded-lg border border-line/70 bg-ink/55 px-2.5 py-1.5">
                  <dt className="font-mono text-[10px] text-muted">对 {variant.debuglink.debugFileName}（{variant.debuglink.debugFileSize} B）实算 CRC32</dt>
                  <dd className="font-mono text-[11.5px] text-paper">
                    {variant.debuglink.computedCrcText} · 字节 {variant.debuglink.computedCrcBytesHex}
                  </dd>
                </div>
              </dl>
              <p className="mt-2 font-mono text-[10px] text-muted">.gnu_debuglink 原始字节（{variant.debuglink.sectionSize} B）</p>
              <p className="mt-1 break-all rounded-lg border border-line/70 bg-ink/70 px-2.5 py-2 font-mono text-[10.5px] leading-5 text-paper/85" data-testid="strip-debuglink-raw">
                {variant.debuglink.rawBytes}
              </p>
              <p className="mt-2 text-[11.5px] leading-5 text-muted">
                结构：文件名（以 NUL 结尾）+ 补齐到 4 字节边界的 0 + 4 字节小端 CRC32（对该调试文件完整内容计算）。GDB 按“可执行文件同目录 → .debug/ 子目录 → 全局 debug 目录”查找这个文件名（参考实现），找到后校验 CRC32；分离调试文件不受 strip 影响，仍带完整 .symtab 与 .debug_*。
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-line/80 bg-ink/45 p-4" data-testid="strip-commands">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">真实构建命令（manifest · runtime.build.commands）</p>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-paper/85">
              {data.stripCommands.map((command) => `$ ${toSamplePackagePath(command)}`).join('\n')}
            </pre>
            <p className="mt-2 text-[11.5px] leading-5 text-muted">
              这些命令都在固定 Ubuntu 24.04 容器内真实执行；strip 与 objcopy 的输出可确定性重建（连续两次构建文件哈希一致）。注意：strip 删掉的是符号与调试信息，不改变代码与运行行为；.dynsym 不能删，因为 ld.so 仍要用它解析 puts/printf/__libc_start_main 等动态符号。
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
