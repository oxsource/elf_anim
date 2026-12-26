import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Crosshair, Database, Layers, Waypoints } from 'lucide-react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel, RealBadge, SectionHeading } from '../../components/Feedback';
import { SourceMap } from '../../components/SourceMap';
import type { ParsedElf } from '../../core/elf';
import { formatProgramFlags } from '../../core/elf';
import {
  allElfArtifacts,
  artifactLabel,
  type SampleArtifact,
  type SampleFamily,
  type SamplesManifest,
} from '../../data/samples';
import { useElfArtifact, useSamplesManifest } from '../../data/useElf';
import { useSampleSource } from '../../data/useSource';
import { formatFileSize, hexPad } from '../../lib/format';
import { BssLab } from './BssLab';
import { Chapter02Summary } from './Chapter02Summary';
import { FileMap } from './FileMap';
import { LensPanel } from './LensPanel';
import { LinkViewWalkthrough } from './LinkViewWalkthrough';
import { LoadViewWalkthrough } from './LoadViewWalkthrough';
import { OverviewSection } from './OverviewSection';
import { SymbolRelocationPanel, type SymbolRef } from './SymbolRelocationPanel';
import { buildChapter02SourceMap, chapter02SourcePath } from './sourceMap';
import {
  programDisplayName,
  resolveSelection,
  sectionDisplayName,
  type LensMode,
  type Selection,
} from './viewModel';

const DEFAULT_ARTIFACT = 'hello/hello_pie';

export function Chapter02Page() {
  const [searchParams, setSearchParams] = useSearchParams();
  const manifestState = useSamplesManifest();
  const requestedArtifact = searchParams.get('artifact');
  const focus = searchParams.get('focus');

  const validPaths =
    manifestState.status === 'ready'
      ? allElfArtifacts(manifestState.manifest).map((item) => item.artifact.path)
      : null;
  const selectedPath =
    validPaths !== null
      ? requestedArtifact && validPaths.includes(requestedArtifact)
        ? requestedArtifact
        : validPaths.includes(DEFAULT_ARTIFACT)
          ? DEFAULT_ARTIFACT
          : (validPaths[0] ?? DEFAULT_ARTIFACT)
      : (requestedArtifact ?? DEFAULT_ARTIFACT);

  const state = useElfArtifact(selectedPath);

  const selectArtifact = (path: string) => {
    setSearchParams({ artifact: path });
  };

  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="02"
        note="先分清节与段分别服务谁，再沿着 ELF 头分别走一遍链接视角与装载视角：每一步都由当前样本的真实字段实时计算，最后在文件地图、视角透镜与符号重定位里自由对照。"
      />

      <section className="panel mt-8 p-4 sm:p-5" aria-label="样本选择">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <label
              htmlFor="ch02-artifact"
              className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted"
            >
              选择真实 ELF 样本（{validPaths ? `${validPaths.length} 个可解析 ELF` : '加载清单…'}）
            </label>
            <select
              id="ch02-artifact"
              value={selectedPath}
              onChange={(event) => selectArtifact(event.target.value)}
              disabled={manifestState.status !== 'ready'}
              className="mt-1.5 w-full min-w-0 rounded-xl border border-line bg-ink/70 px-3 py-2 text-[13px] text-paper outline-none transition-colors hover:border-code/40 focus:border-code disabled:opacity-60 lg:w-auto lg:min-w-[440px]"
            >
              {manifestState.status === 'ready' ? (
                manifestState.manifest.samples.map((sample) => {
                  const artifacts = sample.artifacts.filter((artifact) =>
                    validPaths?.includes(artifact.path),
                  );
                  if (artifacts.length === 0) return null;
                  return (
                    <optgroup key={sample.id} label={`${sample.title}（${sample.id}）`}>
                      {artifacts.map((artifact) => (
                        <option key={artifact.path} value={artifact.path}>
                          {artifact.path} · {artifactLabel(artifact)}
                        </option>
                      ))}
                    </optgroup>
                  );
                })
              ) : (
                <option value={selectedPath}>{selectedPath}</option>
              )}
            </select>
          </div>
          <p className="max-w-md text-[12px] leading-5 text-muted">
            默认 <span className="font-mono text-paper/80">hello_pie</span>（有节、段、动态表与符号表）；
            切到 <span className="font-mono text-paper/80">calc/main.o</span> 或{' '}
            <span className="font-mono text-paper/80">hello.o</span> 可以看 ET_REL 的未定义符号与 .rela.*。
          </p>
        </div>
      </section>

      <div className="mt-5">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取真实 ELF 字节并解析节、段、符号、重定位与动态表…" />
        )}
        {state.status === 'error' && (
          <ErrorPanel
            message={state.message}
            action={
              <button
                type="button"
                onClick={() => setSearchParams({ artifact: DEFAULT_ARTIFACT })}
                className="rounded-lg border border-code/35 bg-code/10 px-3 py-1.5 text-[12px] text-code"
              >
                回到 hello_pie
              </button>
            }
          />
        )}
        {state.status === 'ready' && (
          <Chapter02Lab
            key={`${selectedPath}-${focus ?? ''}`}
            manifest={state.manifest}
            sample={state.sample}
            artifact={state.artifact}
            bytes={state.bytes}
            elf={state.elf}
            focus={focus}
            onClearFocus={() => setSearchParams({ artifact: selectedPath })}
            onSwitchArtifact={selectArtifact}
          />
        )}
      </div>
    </article>
  );
}

function Chapter02Lab({
  manifest,
  sample,
  artifact,
  bytes,
  elf,
  focus,
  onClearFocus,
  onSwitchArtifact,
}: {
  manifest: SamplesManifest;
  sample: SampleFamily;
  artifact: SampleArtifact;
  bytes: Uint8Array;
  elf: ParsedElf;
  focus: string | null;
  onClearFocus: () => void;
  onSwitchArtifact: (path: string) => void;
}) {
  const fileSize = bytes.length;
  const sourcePath = chapter02SourcePath(artifact.path);
  const sourceState = useSampleSource(sourcePath);
  const sourceFile = useMemo(
    () =>
      sourceState.status === 'ready'
        ? buildChapter02SourceMap(artifact.path, elf, sourceState.text)
        : null,
    [artifact.path, elf, sourceState],
  );
  const entryTracking = focus === 'entry';
  const entrySection = useMemo(() => {
    if (!entryTracking || elf.header.entry === 0n) return undefined;
    return elf.sections.find(
      (section) =>
        section.index !== 0 &&
        (section.flags & 0x2n) !== 0n &&
        section.size > 0n &&
        elf.header.entry >= section.addr &&
        elf.header.entry < section.addr + section.size,
    );
  }, [elf, entryTracking]);
  const entryProgram = useMemo(() => {
    if (!entryTracking || elf.header.entry === 0n) return undefined;
    return elf.programHeaders.find(
      (program) =>
        program.type === 1 &&
        elf.header.entry >= program.vaddr &&
        elf.header.entry < program.vaddr + program.memsz,
    );
  }, [elf, entryTracking]);

  const defaultSection = useMemo(() => {
    return (
      entrySection ??
      elf.sections.find((section) => section.name === '.text') ??
      elf.sections.find((section) => section.index !== 0 && section.size > 0n) ??
      elf.sections[1]
    );
  }, [elf.sections, entrySection]);

  const [selection, setSelection] = useState<Selection>(() => ({
    kind: 'section',
    index: defaultSection?.index ?? 1,
  }));
  const [lensMode, setLensMode] = useState<LensMode>(
    entryTracking && entrySection ? 'segment' : 'file',
  );
  const [hoveredSymbol, setHoveredSymbol] = useState<SymbolRef | null>(null);

  const handleSelect = (next: Selection) => {
    setHoveredSymbol(null);
    setSelection(next);
  };

  const selectSectionFromWalkthrough = (index: number) => {
    handleSelect({ kind: 'section', index });
    setLensMode('section');
  };

  const selectSegmentFromWalkthrough = (index: number) => {
    handleSelect({ kind: 'segment', index });
    setLensMode('segment');
  };

  const resolved = useMemo(() => resolveSelection(elf, selection), [elf, selection]);

  const symbolHighlight = useMemo(() => {
    const activeSymbolRef: SymbolRef | null =
      hoveredSymbol ??
      (selection.kind === 'symbol'
        ? { tableSectionIndex: selection.tableSectionIndex, symbolIndex: selection.symbolIndex }
        : null);
    if (!activeSymbolRef) return null;
    const table = elf.symbolTables.find(
      (candidate) => candidate.sectionIndex === activeSymbolRef.tableSectionIndex,
    );
    const symbol = table?.entries[activeSymbolRef.symbolIndex];
    if (!table || !symbol) return null;
    const defSectionIndex =
      symbol.sectionIndex > 0 && symbol.sectionIndex < elf.sections.length
        ? symbol.sectionIndex
        : undefined;
    if (symbol.nameByteLength === 0 && defSectionIndex === undefined) return null;
    return {
      ...(symbol.nameByteLength > 0
        ? {
            nameRange: {
              offset: symbol.nameFileOffset,
              size: symbol.nameByteLength + 1,
            },
          }
        : {}),
      stringTableIndex: table.stringTableIndex,
      ...(defSectionIndex !== undefined ? { defSectionIndex } : {}),
      label: `${table.sectionName} #${symbol.index} ${symbol.displayName || '(空)'}`,
    };
  }, [elf, hoveredSymbol, selection]);

  const relocationCount = elf.relocations.reduce(
    (sum, section) => sum + section.entries.length,
    0,
  );
  const symbolCount = elf.symbolTables.reduce((sum, table) => sum + table.entries.length, 0);
  const stats = [
    { label: '文件', value: artifact.path.split('/').pop() ?? artifact.path, sub: formatFileSize(artifact.size) },
    {
      label: 'ELF 类型',
      value:
        elf.header.type === 1
          ? 'ET_REL'
          : elf.header.type === 2
            ? 'ET_EXEC'
            : elf.header.type === 3
              ? 'ET_DYN'
              : `type ${elf.header.type}`,
      sub: `${elf.header.classLabel} · ${elf.header.littleEndian ? '小端' : '大端'}`,
    },
    {
      label: '节 / 段',
      value: `${Math.max(0, elf.sections.length - 1)} 节 · ${elf.programHeaders.length} 程序头`,
      sub: `e_shoff ${hexPad(elf.header.shoff)} · e_phoff ${hexPad(elf.header.phoff)}`,
    },
    {
      label: '符号 / 重定位',
      value: `${symbolCount} 符号 · ${relocationCount} 重定位`,
      sub: elf.symbolTables.map((table) => table.sectionName).join(' / ') || '—',
    },
    {
      label: '动态 / 注释',
      value: `${elf.dynamic?.entries.length ?? 0} 动态项 · ${elf.notes.reduce((sum, note) => sum + note.entries.length, 0)} notes`,
      sub: elf.dynamic
        ? `SONAME? ${elf.dynamic.entries.find((entry) => entry.tag === 14)?.string ?? '无'}`
        : elf.header.type === 1
          ? 'ET_REL 无 .dynamic'
          : '无 .dynamic（静态）',
    },
  ];

  return (
    <div className="space-y-5">
      <section className="panel overflow-hidden p-5 sm:p-6" aria-label="样本摘要">
        <div className="flex flex-wrap items-center gap-2">
          <RealBadge>真实产物 · {artifact.id}</RealBadge>
          <span className="rounded-full border border-line bg-ink/60 px-2.5 py-1 font-mono text-[10px] text-muted">
            {sample.title}
          </span>
          <span className="rounded-full border border-code/25 bg-code/10 px-2.5 py-1 font-mono text-[10px] text-code">
            {manifest.baseline.distro} · {manifest.baseline.tools.ld?.split(' ').slice(0, 3).join(' ')}
          </span>
          <span className="rounded-full border border-line bg-ink/60 px-2.5 py-1 font-mono text-[10px] text-muted">
            SHA-256 {artifact.sha256.slice(0, 12)}…
          </span>
        </div>
        <p className="mt-3 max-w-4xl text-[13.5px] leading-6 text-muted">
          {artifact.description}。所有数字都由浏览器端 <span className="font-mono text-paper/80">parseElf()</span>{' '}
          从下面这 {artifact.size} 字节真实文件里实时解析，并把节、段、符号、重定位、动态项、注释与版本表逐项与 readelf 对照。
        </p>
        <dl className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {stats.map((item) => (
            <div key={item.label} className="rounded-xl border border-line/80 bg-ink/45 px-3 py-2.5">
              <dt className="font-mono text-[10px] uppercase tracking-wider text-muted">{item.label}</dt>
              <dd className="mt-1 truncate font-mono text-[12.5px] font-semibold text-paper" title={item.value}>
                {item.value}
              </dd>
              <dd className="mt-0.5 truncate font-mono text-[10px] text-muted" title={item.sub}>
                {item.sub}
              </dd>
            </div>
          ))}
        </dl>

        {entryTracking && (
          <div
            data-testid="entry-focus-banner"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rodata/30 bg-rodata/5 px-3.5 py-2.5"
          >
            <p className="flex items-start gap-2 text-[12px] leading-5 text-paper/90">
              <Crosshair className="mt-0.5 h-4 w-4 shrink-0 text-rodata" aria-hidden="true" />
              {elf.header.entry === 0n ? (
                <span>
                  当前样本的 e_entry = 0（ET_REL 目标文件或共享库），没有可直接追踪的入口代码；已定位到{' '}
                  {defaultSection?.name ?? '第一个节'}。
                </span>
              ) : entrySection ? (
                <span>
                  正在追踪 e_entry = <span className="font-mono">{hexPad(elf.header.entry, 16)}</span> → 落在{' '}
                  <span className="font-mono text-rodata">{sectionDisplayName(entrySection)}</span>
                  {entryProgram && (
                    <>
                      ，由 <span className="font-mono text-rodata">{programDisplayName(entryProgram)}</span>
                      （{formatProgramFlags(entryProgram.flags).trim()}）映射
                    </>
                  )}
                  。视角透镜已切到 Segment，展示它覆盖的段与节。
                </span>
              ) : (
                <span>正在追踪 e_entry = {hexPad(elf.header.entry, 16)}；没有找到覆盖它的已分配节。</span>
              )}
            </p>
            <button
              type="button"
              onClick={onClearFocus}
              className="rounded-lg border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-paper"
            >
              清除入口追踪
            </button>
          </div>
        )}
      </section>

      {sourceFile && (
        <SourceMap
          eyebrow="源码去向"
          title="案例源码 → 节 → 段：源码里的东西去了哪里"
          description="显示与当前样本对应的真实源码；点击彩色源码行或右侧卡片，对照该段内容被汇编 / 链接到哪个节、落在哪个地址与段。切换上方样本时，这里的地址与段关系同步更新。"
          files={[sourceFile]}
          testId="ch02-source-map"
        />
      )}

      <OverviewSection elf={elf} artifactName={artifact.id} />

      <LinkViewWalkthrough
        elf={elf}
        bytes={bytes}
        onSelectSection={selectSectionFromWalkthrough}
      />

      <LoadViewWalkthrough
        elf={elf}
        bytes={bytes}
        onSelectSegment={selectSegmentFromWalkthrough}
        onSwitchArtifact={onSwitchArtifact}
      />

      <section className="panel p-5 sm:p-6" aria-labelledby="ch02-map-title">
        <SectionHeading
          eyebrow="04 · File map"
          title="文件地图：节、对齐空隙与 PT_LOAD 叠层"
          description={
            <>
              色块按真实文件偏移与大小定位。点击任意色块、节列表行或 PT_LOAD 叠层条，选中对象会在下方视角透镜、符号追踪中保持联动。悬停符号表时，这里只高亮该符号的{' '}
              <span className="font-mono text-paper/80">st_name</span> 字符串字节与定义节。
            </>
          }
          right={<span className="mono-chip">当前选择：{resolved.title}</span>}
        />
        <div className="mt-5" id="ch02-map-title">
          <FileMap
            elf={elf}
            fileSize={fileSize}
            resolved={resolved}
            onSelect={handleSelect}
            symbolHighlight={symbolHighlight}
          />
        </div>
      </section>

      <LensPanel
        elf={elf}
        bytes={bytes}
        fileSize={fileSize}
        resolved={resolved}
        mode={lensMode}
        onModeChange={setLensMode}
        onSelect={handleSelect}
      />

      <section className="panel p-5 sm:p-6" aria-labelledby="ch02-bss-title">
        <SectionHeading
          eyebrow="06 · .bss"
          title="文件里不存内容的数据段：.bss 的来历与作用"
          description=".bss 占内存地址，却不在文件里存一个字节。下面用当前样本的真实数字说明它的名字从哪里来、为什么这样设计，以及装载器如何为它预留并清零内存。"
          right={<Database className="h-4 w-4 text-bss" aria-hidden="true" />}
        />
        <div className="mt-4" id="ch02-bss-title">
          <BssLab elf={elf} fileSize={fileSize} />
        </div>
      </section>

      <section className="panel p-5 sm:p-6" aria-labelledby="ch02-symbols-title">
        <SectionHeading
          eyebrow="07 · Symbols & relocations"
          title="符号表与重定位：名字在哪里，补丁打向哪里"
          description="左侧先看 .dynsym / .symtab：悬停一行只追踪它的 st_name 字符串字节与定义节；点击固定后，右侧追踪卡片会列出引用它的重定位条目。符号表与重定位节通过 sh_link 关联——所以 .symtab 与 .dynsym 的同名符号是两条独立记录。"
          right={
            <span className="mono-chip">
              <Waypoints className="h-3 w-3" aria-hidden="true" />
              {elf.symbolTables.length} 符号表 · {elf.relocations.length} 重定位节
            </span>
          }
        />
        <div className="mt-5" id="ch02-symbols-title">
          <SymbolRelocationPanel
            elf={elf}
            bytes={bytes}
            selection={selection}
            hoveredSymbol={hoveredSymbol}
            onHoverSymbol={setHoveredSymbol}
            onSelect={handleSelect}
          />
        </div>
      </section>

      <section className="rounded-2xl border border-rodata/25 bg-rodata/5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] leading-6 text-muted">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-rodata">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            数据与边界
          </span>
          <span className="max-w-4xl">
            本页的链接 / 装载走查每一步都由当前样本的 ELF 头、节头表与程序头表实时计算；文件地图、视角透镜、符号与重定位都来自真实 ELF 字节，关联由真实地址与偏移推导，不硬编码映射。.bss 一节只读取真实节与程序头数据，不修改样本。重定位“打补丁”的计算过程在第 4 章，装载时间线与运行时基址在第 6 章，动态链接器如何解析 PLT/GOT 与 SONAME 链在第 7 章。
          </span>
        </div>
      </section>

      <Chapter02Summary />
    </div>
  );
}
