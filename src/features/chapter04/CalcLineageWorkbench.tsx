import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import clsx from 'clsx';
import { BookOpen, MousePointerClick } from 'lucide-react';
import { hexPad } from '../../lib/format';
import {
  formatLineageAddend,
  formatLineageValue,
  type CalcLineage,
  type CalcLineageItem,
} from './calcLineage';

const TONE_CHIP: Record<CalcLineageItem['tone'], string> = {
  code: 'border-code/35 bg-code/10 text-code',
  rodata: 'border-rodata/35 bg-rodata/10 text-rodata',
  data: 'border-data/35 bg-data/10 text-data',
  bss: 'border-dashed border-bss/45 bg-bss/10 text-bss',
  dyn: 'border-dyn/35 bg-dyn/10 text-dyn',
  symbols: 'border-line-strong bg-surface-2 text-paper/85',
  debug: 'border-line bg-ink/60 text-muted',
};

const INPUT_KIND_LABEL: Record<CalcLineageItem['inputKind'], string> = {
  direct: 'direct',
  extracted: 'extracted',
  skipped: 'skipped',
};

function formatDelta(delta: bigint): string {
  if (delta === 0n) return 'Δ 0x0';
  return `Δ ${delta > 0n ? '+' : '−'}0x${(delta > 0n ? delta : -delta).toString(16)}`;
}

function formatSize(size: bigint): string {
  return `${hexPad(size)}（${size.toString()} B）`;
}

const SECTION_ACCENT: Record<string, string> = {
  '.text': 'border-l-code/70',
  '.rodata': 'border-l-rodata/70',
  '.data': 'border-l-data/70',
  '.bss': 'border-l-bss/70',
};

function sectionAccent(name?: string): string {
  return (name && SECTION_ACCENT[name]) || 'border-l-line-strong';
}

function SymbolNames({ names }: { names: string[] }) {
  if (names.length === 0) return <>—</>;
  return (
    <>
      {names.map((name, index) => (
        <span key={name}>
          {index > 0 && ' / '}
          <span className="rounded border border-code/35 bg-code/10 px-1 text-code">{name}</span>
        </span>
      ))}
    </>
  );
}

type Field = [label: string, value: ReactNode];

function ElfFields({
  title,
  subtitle,
  fields,
  testId,
  accentClass,
}: {
  title: string;
  subtitle?: string;
  fields: Field[];
  testId?: string;
  accentClass?: string;
}) {
  return (
    <div
      className={clsx(
        'overflow-hidden rounded-lg border border-line/70 bg-ink/45',
        accentClass && clsx('border-l-2', accentClass),
      )}
      data-testid={testId}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-line/55 bg-surface-2/60 px-2 py-1">
        <p className="font-mono text-[9.5px] font-semibold text-paper/90">{title}</p>
        {subtitle && (
          <span className="min-w-0 break-all font-mono text-[8.5px] text-muted">{subtitle}</span>
        )}
      </div>
      <dl className="grid grid-cols-[68px_minmax(0,1fr)] font-mono text-[9px] leading-[1.45]">
        {fields.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="border-t border-line/35 px-2 py-[2px] text-muted">{label}</dt>
            <dd className="min-w-0 break-all border-t border-line/35 px-2 py-[2px] text-paper/85">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function CalcLineageWorkbench({ lineage }: { lineage: CalcLineage }) {
  const defaultItem =
    lineage.files.find((file) => file.id === 'main')?.items[0] ?? lineage.files[0]?.items[0];
  const [selectedId, setSelectedId] = useState(defaultItem?.id ?? '');
  const selected = useMemo(() => {
    for (const file of lineage.files) {
      const item = file.items.find((candidate) => candidate.id === selectedId);
      if (item) return item;
    }
    return defaultItem;
  }, [defaultItem, lineage.files, selectedId]);
  const activeFileId = selected?.fileId ?? lineage.files[0]?.id ?? '';
  const activeFile = lineage.files.find((file) => file.id === activeFileId) ?? lineage.files[0];
  if (!selected || !activeFile) return null;

  const sourceLines = activeFile.source.split('\n');
  const itemForLine = (lineNumber: number) =>
    activeFile.items.find((item) => lineNumber >= item.lineStart && lineNumber <= item.lineEnd);
  const chooseFile = (fileId: string) => {
    const file = lineage.files.find((candidate) => candidate.id === fileId);
    const first = file?.items[0];
    if (first) setSelectedId(first.id);
  };

  const inputSymbol = selected.primarySymbol
    ? selected.definedSymbols.find((symbol) => symbol.name === selected.primarySymbol)
    : undefined;
  const inputSymbols = inputSymbol ? [inputSymbol] : selected.definedSymbols;
  const archive = selected.archive;
  const archiveFields: Field[] = [
    ['archive', archive.archivePath ?? '—（直接输入对象）'],
    ['member', archive.member ?? '—'],
    ['action', INPUT_KIND_LABEL[archive.action]],
    ...(archive.satisfies ? ([['satisfies', archive.satisfies.join('、')]] as Field[]) : []),
    ...(archive.referencedBy
      ? ([['referenced_by', archive.referencedBy.join('、')]] as Field[])
      : []),
    ...(archive.skippedSymbols
      ? ([['unused', archive.skippedSymbols.join(' / ')]] as Field[])
      : []),
  ];

  return (
    <div className="mt-4" data-testid="calc-lineage-workbench">
      <p
        className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line/70 bg-ink/50 px-3 py-2 font-mono text-[10.5px] leading-5 text-muted"
        data-testid="calc-lineage-current"
      >
        <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-code" aria-hidden="true" />
        <span className="text-paper/85">{selected.title}</span>
        <span className="text-muted">
          · {selected.filePath} L{selected.lineStart}
          {selected.lineEnd > selected.lineStart ? `–${selected.lineEnd}` : ''} →{' '}
          {selected.objectId}
        </span>
        <span
          className={clsx('rounded border px-1.5 py-0.5 text-[9.5px]', TONE_CHIP[selected.tone])}
        >
          {INPUT_KIND_LABEL[selected.inputKind]}
        </span>
      </p>

      <div
        className="mt-2 flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="calc 源文件"
      >
        <span className="font-mono text-[9.5px] uppercase tracking-wider text-muted">源文件</span>
        {lineage.files.map((file) => {
          const fileName = file.path.split('/').pop() ?? file.path;
          return (
            <button
              key={file.id}
              type="button"
              data-calc-file={file.id}
              aria-pressed={file.id === activeFileId}
              onClick={() => chooseFile(file.id)}
              className={clsx(
                'rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] transition-colors',
                file.id === activeFileId
                  ? 'border-code/45 bg-code/10 text-code'
                  : 'border-line bg-ink/50 text-muted hover:border-line-strong hover:text-paper',
              )}
            >
              {fileName}
            </button>
          );
        })}
        <span className="ml-auto hidden font-mono text-[9.5px] text-muted sm:inline">
          {activeFile.path}
        </span>
      </div>

      <div className="mt-2.5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <section
          className="panel flex min-w-0 flex-col overflow-hidden"
          data-testid="lineage-col-source"
          aria-label="01 源码与输入对象"
        >
          <header className="flex items-center justify-between gap-2 border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">
              01 · 源码与输入对象
            </p>
            <span
              className="truncate rounded border border-line bg-ink/60 px-1.5 py-0.5 font-mono text-[9.5px] text-muted"
              title={activeFile.path}
            >
              {activeFile.path.split('/').pop()}
            </span>
          </header>
          <div className="max-h-[340px] overflow-auto px-1.5 py-1.5 font-mono text-[11px] leading-[1.6]">
            {sourceLines.map((line, index) => {
              const lineNumber = index + 1;
              const mapped = itemForLine(lineNumber);
              const active = mapped?.id === selected.id;
              const className = clsx(
                'flex w-full items-start gap-2 rounded-md px-1.5 py-0.5 text-left transition-colors',
                active
                  ? 'bg-code/15 ring-1 ring-inset ring-code/45'
                  : mapped
                    ? 'hover:bg-surface-2/70'
                    : 'opacity-60',
              );
              const content = (
                <>
                  <span className="w-6 shrink-0 select-none text-right text-[10px] text-muted/80">
                    {lineNumber}
                  </span>
                  <span
                    className={clsx(
                      'min-w-0 flex-1 whitespace-pre-wrap break-words',
                      active ? 'text-paper' : 'text-paper/85',
                    )}
                  >
                    {line.length > 0 ? line : ' '}
                  </span>
                </>
              );
              return mapped ? (
                <button
                  key={lineNumber}
                  type="button"
                  data-calc-source-line={lineNumber}
                  data-calc-item={mapped.id}
                  data-active={active ? 'true' : undefined}
                  onClick={() => setSelectedId(mapped.id)}
                  className={className}
                >
                  {content}
                </button>
              ) : (
                <div key={lineNumber} data-calc-source-line={lineNumber} className={className}>
                  {content}
                </div>
              );
            })}
          </div>
          <footer className="border-t border-line/60 px-3 py-2 font-mono text-[10px] leading-5 text-muted">
            <span className="text-paper/85">{selected.objectPath}</span>
            <span> · {INPUT_KIND_LABEL[selected.inputKind]}</span>
            <span
              className="block truncate"
              title={selected.definedSymbols.map((symbol) => symbol.name).join('、') || '无'}
            >
              定义：{selected.definedSymbols.map((symbol) => symbol.name).join('、') || '—'}
            </span>
            <span className="block truncate" title={selected.undefinedSymbols.join('、') || '无'}>
              引用：{selected.undefinedSymbols.join('、') || '—'}
            </span>
          </footer>
        </section>

        <section
          className="panel flex min-w-0 flex-col overflow-hidden"
          data-testid="lineage-col-resolve"
          aria-label="02 归档与符号决议"
        >
          <header className="flex items-center justify-between gap-2 border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-data">
              02 · 归档与符号决议
            </p>
            <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 font-mono text-[9.5px] text-muted">
              {selected.objectId}
            </span>
          </header>
          <div className="flex-1 space-y-2 p-2.5">
            <ElfFields title="ar · libcalc.a" fields={archiveFields} testId="resolve-archive" />
            <div className="space-y-2">
              <ElfFields
                title={`Elf64_Sym · ${selected.objectPath}`}
                subtitle="输入 .symtab"
                testId="resolve-input-sym"
                fields={[
                  ['st_name', <SymbolNames names={inputSymbols.map((symbol) => symbol.name)} />],
                  [
                    'st_info',
                    inputSymbols
                      .map((symbol) => `${symbol.stInfo}（${symbol.bindName} ${symbol.typeName}）`)
                      .join(' / ') || '—',
                  ],
                  [
                    'st_shndx',
                    inputSymbols
                      .map((symbol) =>
                        symbol.sectionName
                          ? `${symbol.sectionName}${symbol.sectionIndex !== undefined ? ` #${symbol.sectionIndex}` : ''}`
                          : 'UND',
                      )
                      .join(' / ') || '—',
                  ],
                  [
                    'st_value',
                    inputSymbols.map((symbol) => formatLineageValue(symbol.value)).join(' / ') ||
                      '—',
                  ],
                  [
                    'st_size',
                    inputSymbols.map((symbol) => formatSize(symbol.size)).join(' / ') || '—',
                  ],
                ]}
              />
              {selected.outputSymbol ? (
                <ElfFields
                  title="Elf64_Sym · calc/.symtab"
                  subtitle="输出"
                  testId="resolve-output-sym"
                  fields={[
                    ['st_name', <SymbolNames names={[selected.outputSymbol.name]} />],
                    [
                      'st_info',
                      `${selected.outputSymbol.stInfo}（${selected.outputSymbol.bindName} ${selected.outputSymbol.typeName}）`,
                    ],
                    [
                      'st_shndx',
                      `${selected.outputSymbol.sectionName ?? '—'}${
                        selected.outputSymbol.sectionIndex !== undefined
                          ? ` #${selected.outputSymbol.sectionIndex}`
                          : ''
                      }`,
                    ],
                    ['st_value', formatLineageValue(selected.outputSymbol.value)],
                    ['st_size', formatSize(selected.outputSymbol.size)],
                    ['defined_in', selected.provider?.objectPath ?? selected.objectPath],
                    ['reloc_from', selected.referencedBy.join('、') || '—'],
                  ]}
                />
              ) : (
                <ElfFields
                  title="Elf64_Sym · calc/.symtab"
                  subtitle="输出"
                  testId="resolve-output-sym"
                  fields={[
                    ['st_name', '—'],
                    ['link_status', '未进入 calc（归档成员未抽取）'],
                  ]}
                />
              )}
            </div>
          </div>
        </section>

        <section
          className="panel flex min-w-0 flex-col overflow-hidden"
          data-testid="lineage-col-layout"
          aria-label="03 合并输入节与布局"
        >
          <header className="flex items-center justify-between gap-2 border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-rodata">
              03 · 合并输入节与布局
            </p>
            <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 font-mono text-[9.5px] text-muted">
              calc
            </span>
          </header>
          <div className="flex-1 space-y-2 p-2.5" data-testid="layout-structs">
            {selected.sections.length > 0 ? (
              selected.sections.map((section) => (
                <div key={section.name}>
                  <ElfFields
                    title={`Elf64_Shdr · ${section.name}`}
                    subtitle={
                      section.teachingBase !== undefined
                        ? `#${section.sectionIndex ?? '—'} · 教学 ${formatLineageValue(section.teachingBase)}${
                            section.delta !== undefined ? ` · ${formatDelta(section.delta)}` : ''
                          }`
                        : `#${section.sectionIndex ?? '—'}`
                    }
                    testId={`layout-shdr-${section.name.slice(1)}`}
                    accentClass={sectionAccent(section.name)}
                    fields={[
                      [
                        'sh_type',
                        `${section.typeName ?? '—'}${
                          section.typeCode !== undefined ? `（${section.typeCode}）` : ''
                        }`,
                      ],
                      [
                        'sh_flags',
                        `${section.flagsRaw !== undefined ? hexPad(section.flagsRaw) : '—'} · ${
                          section.flags?.map((flag) => flag.replace(/^SHF_/, '')).join(' | ') || '—'
                        }`,
                      ],
                      [
                        'sh_addr',
                        section.realAddr !== undefined ? formatLineageValue(section.realAddr) : '—',
                      ],
                      ['sh_offset', section.offset !== undefined ? hexPad(section.offset, 8) : '—'],
                      [
                        'sh_size',
                        section.realSize !== undefined
                          ? `${hexPad(section.realSize, 8)}（${section.realSize.toString()} B）`
                          : '—',
                      ],
                      [
                        'sh_addralign',
                        section.addralign !== undefined ? hexPad(section.addralign) : '—',
                      ],
                    ]}
                  />
                  {(section.program || section.contribution) && (
                    <div className="mt-1.5 space-y-1.5">
                      {section.program && (
                        <ElfFields
                          title={`Elf64_Phdr · ${section.program.typeName}[${section.program.index}]`}
                          subtitle={`p_align ${hexPad(section.program.align)}`}
                          testId={`layout-phdr-${section.name.slice(1)}`}
                          accentClass={sectionAccent(section.name)}
                          fields={[
                            ['p_offset', hexPad(section.program.offset, 8)],
                            ['p_vaddr', formatLineageValue(section.program.vaddr)],
                            [
                              'p_filesz',
                              `${hexPad(section.program.filesz, 8)}（${section.program.filesz.toString()} B）`,
                            ],
                            [
                              'p_memsz',
                              `${hexPad(section.program.memsz, 8)}（${section.program.memsz.toString()} B）`,
                            ],
                            [
                              'p_flags',
                              `0x${section.program.flagsRaw.toString(16)} · ${section.program.flags}`,
                            ],
                          ]}
                        />
                      )}
                      {section.contribution && (
                        <p className="rounded-md border border-line/60 bg-ink/45 px-2 py-1 font-mono text-[9px] leading-4 text-muted">
                          {`calc.map · ${section.contribution.objectFile} @ +0x${section.contribution.offsetFromBase.toString(16)} · ${formatSize(section.contribution.size)}${
                            section.contribution.archive ? ` · ${section.contribution.archive}` : ''
                          }`}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <ElfFields
                title="Elf64_Shdr · —"
                testId="layout-empty"
                fields={[
                  ['sh_name', '—（归档跳过，未合并）'],
                  ['link_status', 'libcalc.a(log.o) skipped'],
                ]}
              />
            )}
          </div>
        </section>

        <section
          className="panel flex min-w-0 flex-col overflow-hidden"
          data-testid="lineage-col-output"
          aria-label="04 应用重定位"
        >
          <header className="flex items-center justify-between gap-2 border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-dyn">
              04 · 应用重定位
            </p>
            <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 font-mono text-[9.5px] text-muted">
              {selected.linked ? '进入 calc' : '未链接'}
            </span>
          </header>
          <div className="flex-1 space-y-2 p-2.5" data-testid="output-structs">
            {selected.outputSymbol ? (
              selected.outputSymbol.bytesHex ? (
                <ElfFields
                  title={`calc ${selected.outputSymbol.sectionName ?? '—'} · ${selected.outputSymbol.name}`}
                  subtitle={`file_offset ${hexPad(selected.outputSymbol.bytesOffset ?? 0, 8)}`}
                  testId="output-bytes"
                  accentClass={sectionAccent(selected.outputSymbol.sectionName)}
                  fields={[
                    ['st_value', formatLineageValue(selected.outputSymbol.value)],
                    [
                      'bytes',
                      <span className="break-all text-data">{selected.outputSymbol.bytesHex}</span>,
                    ],
                    [
                      'size',
                      `${selected.outputSymbol.bytesNote ?? '—'}${
                        selected.outputSymbol.bytesTruncated ? ' · 截取前 16 B' : ''
                      }`,
                    ],
                  ]}
                />
              ) : (
                <ElfFields
                  title={`calc ${selected.outputSymbol.sectionName ?? '—'} · ${selected.outputSymbol.name}`}
                  testId="output-bytes"
                  accentClass={sectionAccent(selected.outputSymbol.sectionName)}
                  fields={[
                    ['st_value', formatLineageValue(selected.outputSymbol.value)],
                    ['sh_type', 'SHT_NOBITS'],
                    ['file_bytes', '—（仅在内存清零，无文件字节）'],
                  ]}
                />
              )
            ) : (
              <ElfFields
                title="calc 输出 · —"
                testId="output-bytes"
                fields={[['link_status', '未进入 calc（归档成员未抽取）']]}
              />
            )}

            {selected.patches.length > 0 ? (
              selected.patches.map((patch) => (
                <ElfFields
                  key={patch.key}
                  title={`Elf64_Rela · ${patch.relocationSection}[${patch.relocationIndex}]`}
                  subtitle={`${patch.type} · 目标 ${patch.targetSection}`}
                  testId={`output-rela-${patch.relocationIndex}`}
                  accentClass={sectionAccent(patch.targetSection)}
                  fields={[
                    [
                      'r_offset',
                      `${hexPad(patch.offset, 8)}${
                        patch.realPlace !== undefined
                          ? ` · P ${formatLineageValue(patch.realPlace)}`
                          : ''
                      }`,
                    ],
                    [
                      'r_info',
                      `${patch.info !== undefined ? hexPad(patch.info, 16) : '—'}${
                        patch.symbolIndex !== undefined
                          ? ` → #${patch.symbolIndex} ${patch.symbol}`
                          : ''
                      } ${patch.type}`,
                    ],
                    ['r_addend', patch.addend === 0n ? '0x0' : formatLineageAddend(patch.addend)],
                    ['placeholder', patch.placeholderHex],
                    ['teaching', patch.teachingHex],
                    [
                      'real',
                      patch.realHex
                        ? `${patch.realHex}${
                            patch.matchesReal === false
                              ? ' ✗'
                              : patch.matchesTeaching === false
                                ? `（${formatDelta(patch.deltaFromTeaching ?? 0n)}）`
                                : ' ✓'
                          }`
                        : '—',
                    ],
                  ]}
                />
              ))
            ) : (
              <ElfFields
                title="Elf64_Rela · 0 条"
                testId="output-empty-rela"
                fields={[['link_status', selected.linked ? '无直接重定位' : '未进入 calc']]}
              />
            )}
          </div>
        </section>
      </div>

      <p
        className="mt-2.5 flex items-start gap-2 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-2.5 text-[12px] leading-6 text-muted"
        data-testid="calc-lineage-note"
      >
        <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-code" aria-hidden="true" />
        <span>{selected.note}</span>
      </p>
    </div>
  );
}
