import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Braces, FileSearch, ScanLine, ShieldCheck } from 'lucide-react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel, RealBadge, SectionHeading } from '../../components/Feedback';
import type { ParsedElf } from '../../core/elf';
import type { SampleArtifact, SampleFamily, SamplesManifest } from '../../data/samples';
import { useElfArtifact } from '../../data/useElf';
import { bytesHex, formatFileSize, hexPad } from '../../lib/format';
import { HeaderChallenge, type EntryChallengeState } from './HeaderChallenge';
import {
  HeaderFieldInspector,
  HeaderFieldLayoutMap,
} from './HeaderFieldPanels';
import { HeaderHexViewer } from './HeaderHexViewer';
import {
  computeHeaderFields,
  HEADER_TONE_CLASSES,
  resolveEntry,
  type HeaderField,
  type HeaderTone,
} from './headerFields';
import { LittleEndianDemo } from './LittleEndianDemo';

const SAMPLE_OPTIONS = [
  { path: 'hello/hello_pie', label: 'hello_pie · PIE 可执行文件（ET_DYN）' },
  { path: 'hello/hello_nopie', label: 'hello_nopie · 非 PIE 可执行文件（ET_EXEC）' },
  { path: 'hello/hello.o', label: 'hello.o · 可重定位目标文件（ET_REL）' },
];

const DEFAULT_PATH = SAMPLE_OPTIONS[0].path;

const TONE_LEGEND: Array<{ tone: HeaderTone; label: string }> = [
  { tone: 'ident', label: 'e_ident 身份' },
  { tone: 'amber', label: '类型 / 架构 / 版本' },
  { tone: 'green', label: '入口地址' },
  { tone: 'violet', label: '表偏移' },
  { tone: 'pink', label: '表项大小与数量' },
  { tone: 'pad', label: '保留填充' },
];

export function Chapter01Page() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('artifact');
  const selectedPath = SAMPLE_OPTIONS.some((option) => option.path === requested)
    ? (requested as string)
    : DEFAULT_PATH;
  const state = useElfArtifact(selectedPath);

  const selectArtifact = (path: string) => {
    setSearchParams({ artifact: path });
  };

  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="01"
        note="用真实 hello 样本的原始字节驱动：浏览器里的解析器逐字节解码，并与 readelf -h 的 golden 输出对照。"
      />

      <section className="panel mt-8 p-4 sm:p-5" aria-label="样本选择">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <label
              htmlFor="ch01-artifact"
              className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted"
            >
              选择真实样本
            </label>
            <select
              id="ch01-artifact"
              value={selectedPath}
              onChange={(event) => selectArtifact(event.target.value)}
              className="mt-1.5 w-full min-w-0 rounded-xl border border-line bg-ink/70 px-3 py-2 text-[13px] text-paper outline-none transition-colors hover:border-code/40 focus:border-code sm:w-auto sm:min-w-[360px]"
            >
              {SAMPLE_OPTIONS.map((option) => (
                <option key={option.path} value={option.path}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <p className="max-w-md text-[12px] leading-5 text-muted">
            切换样本后，URL 会记录选择（<span className="font-mono">?artifact=hello%2F…</span>），方便直接分享到某个真实文件。
          </p>
        </div>
      </section>

      <div className="mt-5">
        {state.status === 'loading' && <LoadingPanel message="正在读取真实 ELF 字节并解析头部…" />}
        {state.status === 'error' && (
          <ErrorPanel
            message={state.message}
            action={
              <button
                type="button"
                onClick={() => setSearchParams({ artifact: DEFAULT_PATH })}
                className="rounded-lg border border-code/35 bg-code/10 px-3 py-1.5 text-[12px] text-code"
              >
                回到 hello_pie
              </button>
            }
          />
        )}
        {state.status === 'ready' && (
          <HeaderLab
            key={selectedPath}
            manifest={state.manifest}
            sample={state.sample}
            artifact={state.artifact}
            bytes={state.bytes}
            elf={state.elf}
            path={selectedPath}
          />
        )}
      </div>
    </article>
  );
}

function HeaderLab({
  manifest,
  sample,
  artifact,
  bytes,
  elf,
  path,
}: {
  manifest: SamplesManifest;
  sample: SampleFamily;
  artifact: SampleArtifact;
  bytes: Uint8Array;
  elf: ParsedElf;
  path: string;
}) {
  const fields = useMemo(() => computeHeaderFields(elf.header, bytes), [elf.header, bytes]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>('entry');
  const [hoverFieldId, setHoverFieldId] = useState<string | null>(null);
  const [entryChallenge, setEntryChallenge] = useState<EntryChallengeState>({
    active: false,
    outcome: null,
    clickedOffset: null,
  });

  const activeFieldId = hoverFieldId ?? selectedFieldId;
  const activeField = fields.find((field) => field.id === activeFieldId) ?? null;
  const selectedField = fields.find((field) => field.id === selectedFieldId) ?? null;
  const entryField = fields.find((field) => field.id === 'entry');
  const entryResolution = useMemo(
    () => resolveEntry(elf.header, elf.programHeaders, elf.sections),
    [elf.header, elf.programHeaders, elf.sections],
  );

  const selectField = (fieldId: string) => {
    setSelectedFieldId(fieldId);
    setHoverFieldId(null);
  };

  const handleActivateOffset = (offset: number, field: HeaderField) => {
    if (entryChallenge.active && entryField) {
      const correct = offset === entryField.offset;
      setEntryChallenge({
        active: false,
        outcome: correct ? 'correct' : 'wrong',
        clickedOffset: offset,
        clickedFieldName: field.name,
      });
      setSelectedFieldId(correct ? 'entry' : field.id);
      return;
    }
    setSelectedFieldId(field.id);
    setHoverFieldId(null);
  };

  const startEntryChallenge = () => {
    setSelectedFieldId(null);
    setHoverFieldId(null);
    setEntryChallenge({ active: true, outcome: null, clickedOffset: null });
  };

  const resetEntryChallenge = () => {
    setSelectedFieldId(null);
    setHoverFieldId(null);
    setEntryChallenge({ active: false, outcome: null, clickedOffset: null });
  };

  const header = elf.header;
  const hexCount = header.expectedHeaderSize;
  const summaryStats = [
    { label: '文件', value: artifact.path.split('/').pop() ?? artifact.path, sub: formatFileSize(artifact.size) },
    {
      label: '类型',
      value: header.classLabel,
      sub: header.type === 1 ? 'ET_REL' : header.type === 2 ? 'ET_EXEC' : header.type === 3 ? 'ET_DYN' : `type ${header.type}`,
    },
    { label: '入口 e_entry', value: hexPad(header.entry, 16), sub: header.entry === 0n ? '未链接 / 共享库' : '虚拟地址' },
    {
      label: '字节序',
      value: header.littleEndian ? '小端 LSB' : '大端 MSB',
      sub: `EI_DATA = ${header.ident.data}`,
    },
    {
      label: '表',
      value: `${header.phnum} 程序头 · ${header.shnum} 节头`,
      sub: `e_phoff ${hexPad(header.phoff)} · e_shoff ${hexPad(header.shoff)}`,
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
            {manifest.baseline.tools.gcc?.match(/[\d.]+/)?.[0] ? `GCC ${manifest.baseline.tools.gcc.match(/[\d.]+/)?.[0]} · GNU readelf` : 'GNU readelf'}
          </span>
        </div>
        <p className="mt-3 max-w-4xl text-[13.5px] leading-6 text-muted">
          {artifact.description}。文件共 {artifact.size} 字节，SHA-256 前 12 位{' '}
          <span className="font-mono text-paper/80">{artifact.sha256.slice(0, 12)}</span>；下面显示的是文件真实的前{' '}
          {hexCount} 字节，由浏览器端 <span className="font-mono text-paper/80">parseElfHeader()</span> 实时解析。
        </p>
        <dl className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {summaryStats.map((item) => (
            <div key={item.label} className="rounded-xl border border-line/80 bg-ink/45 px-3 py-2.5">
              <dt className="font-mono text-[10px] uppercase tracking-wider text-muted">{item.label}</dt>
              <dd className="mt-1 truncate font-mono text-[13px] font-semibold text-paper" title={item.value}>
                {item.value}
              </dd>
              <dd className="mt-0.5 truncate font-mono text-[10px] text-muted">{item.sub}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="panel p-5 sm:p-6" aria-labelledby="microscope-title">
        <SectionHeading
          eyebrow="01 · Byte microscope"
          title="前 64 字节：十六进制、偏移与 ASCII"
          description={
            <>
              悬停或点击任意字节或下方排布图里的字段块，十六进制、字节排布与解码面板会同步高亮。十六进制区支持方向键移动、Enter 或空格选中。
            </>
          }
          right={<RealBadge>真实字节</RealBadge>}
        />
        <div className="mt-3 flex flex-wrap gap-2" aria-label="字段颜色图例">
          {TONE_LEGEND.map((item) => (
            <span
              key={item.tone}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px]',
                HEADER_TONE_CLASSES[item.tone].chip,
              )}
            >
              <span className={clsx('h-1.5 w-1.5 rounded-full', HEADER_TONE_CLASSES[item.tone].swatch)} aria-hidden="true" />
              {item.label}
            </span>
          ))}
        </div>
        <div className="mt-4 rounded-xl border border-line/70 bg-ink/45 p-3" id="microscope-title">
          <HeaderHexViewer
            bytes={bytes}
            byteCount={hexCount}
            fields={fields}
            selectedFieldId={selectedFieldId}
            activeFieldId={activeFieldId}
            onHoverField={setHoverFieldId}
            onActivateOffset={handleActivateOffset}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-muted">
          <span>
            已解析：{hexCount} 字节 = e_ident(16) + {header.classLabel === 'ELF64' ? 'ELF64 头余下 48 字节' : 'ELF32 头余下 36 字节'}
          </span>
          <span>
            选中：<span className="text-paper">{selectedField?.name ?? '未固定'}</span>
            {hoverFieldId && hoverFieldId !== selectedFieldId && (
              <span className="text-code"> · 悬停：{activeField?.name}</span>
            )}
          </span>
        </div>
      </section>

      <section className="panel p-5 sm:p-6" aria-labelledby="layout-title">
        <SectionHeading
          eyebrow="02 · Header layout & decode"
          title="头部内存排布：点字段，立即解码"
          description={
            <>
              按真实偏移把头部排成字节地图：一行 8 字节，每列 1 字节，块宽等于字段字节数。点击任意字段块，或用同一面板里的
              <span className="font-mono text-paper/80">字段选择器</span>
              与上 / 下一个按钮，二进制位和解码结果会同步更新，不用来回滚动。
            </>
          }
          right={<span className="mono-chip">1 列 = 1 字节</span>}
        />
        <div
          className="mt-5 grid items-start gap-5 min-[1360px]:grid-cols-[minmax(0,1.16fr)_minmax(0,0.84fr)]"
          id="layout-title"
        >
          <div className="min-w-0">
            <HeaderFieldLayoutMap
              fields={fields}
              byteCount={hexCount}
              selectedFieldId={selectedFieldId}
              activeFieldId={activeFieldId}
              onHoverField={setHoverFieldId}
              onSelectField={selectField}
            />
          </div>
          <div className="min-w-0 min-[1360px]:sticky min-[1360px]:top-20">
            <div
              className="rounded-xl border border-line/70 bg-ink/45 p-4"
              data-testid="bits-decode-panel"
            >
              <HeaderFieldInspector
                header={header}
                bytes={bytes}
                field={activeField}
                isHovered={hoverFieldId !== null && hoverFieldId !== selectedFieldId}
                entryResolution={entryResolution}
                artifactPath={path}
                fields={fields}
                selectedFieldId={selectedFieldId}
                onSelectField={selectField}
              />
            </div>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <section className="panel p-5 sm:p-6" aria-labelledby="endian-title">
          <SectionHeading
            eyebrow="03 · Little-endian"
            title="小端组合：为什么 03 00 是 3 而不是 768？"
            description="用当前样本真实的 e_type 与 e_machine 字节，分三步看权重与合并结果。"
            right={<span className="mono-chip">e_ident[EI_DATA] = {header.ident.data}</span>}
          />
          <div className="mt-4" id="endian-title">
            <LittleEndianDemo header={header} bytes={bytes} />
          </div>
        </section>

        <section className="panel p-5 sm:p-6" aria-labelledby="challenge-title">
          <SectionHeading
            eyebrow="04 · Check yourself"
            title="两道小挑战"
            description="答案都藏在当前文件的真实字节里；答错会给出定位提示，可以重试。"
          />
          <div className="mt-4" id="challenge-title">
            <HeaderChallenge
              header={header}
              bytes={bytes}
              fields={fields}
              entryChallenge={entryChallenge}
              onStartEntry={startEntryChallenge}
              onCancelEntry={() => {
                setEntryChallenge({ active: false, outcome: null, clickedOffset: null });
              }}
              onResetEntry={resetEntryChallenge}
              onSelectEntry={() => {
                setEntryChallenge({ active: false, outcome: null, clickedOffset: null });
                selectField('entry');
              }}
            />
          </div>
        </section>
      </div>

      <section className="panel p-5 sm:p-6" aria-labelledby="readelf-title">
        <SectionHeading
          eyebrow="05 · Readelf cross-check"
          title="与 GNU readelf -h 的真实输出对照"
          description={
            <>
              左侧是构建机在 Ubuntu 24.04 容器里运行 GNU readelf 2.42 的原始输出；右侧是浏览器解析器实时算出的字段表。两者来自同一份真实 ELF，golden 测试会逐字段比对。
            </>
          }
          right={<RealBadge>readelf -hW</RealBadge>}
        />
        <div className="mt-5 grid gap-4 lg:grid-cols-2" id="readelf-title">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 font-mono text-[10px] text-muted">
              <FileSearch className="h-3.5 w-3.5 text-code" aria-hidden="true" />
              $ readelf -hW {path}
            </div>
            <pre className="max-h-[500px] overflow-auto rounded-xl border border-line/80 bg-ink/70 p-3.5 font-mono text-[11px] leading-5 text-paper/90">
              {artifact.readelf?.header.trimEnd()}
            </pre>
          </div>
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 font-mono text-[10px] text-muted">
              <Braces className="h-3.5 w-3.5 text-rodata" aria-hidden="true" />
              浏览器端 parseElfHeader() 实时解析
            </div>
            <div className="max-h-[500px] overflow-auto rounded-xl border border-line/80 bg-ink/70">
              <table className="w-full border-collapse text-left font-mono text-[11px]">
                <thead className="sticky top-0 z-10 bg-surface-2 text-[10px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">字段</th>
                    <th className="px-3 py-2 font-medium">原始字节</th>
                    <th className="px-3 py-2 font-medium">解析值</th>
                  </tr>
                </thead>
                <tbody>
                  {fields.map((field) => (
                    <tr
                      key={field.id}
                      className={clsx(
                        'border-t border-line/50 align-top transition-colors',
                        activeFieldId === field.id && 'bg-code/10',
                      )}
                    >
                      <td className="px-3 py-1.5 text-code">{field.name}</td>
                      <td className="break-all px-3 py-1.5 text-muted">
                        {field.id === 'ident-pad' ? `${field.bytes[0]} … (7B)` : field.bytes.join(' ')}
                      </td>
                      <td className="px-3 py-1.5 text-paper/90">{field.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-rodata/25 bg-rodata/5 px-3.5 py-2.5 font-mono text-[10.5px] text-muted">
          <span className="inline-flex items-center gap-1.5 text-rodata">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            数据与边界
          </span>
          <span>全部字段来自真实 ELF 的字节与解析器结果，没有硬编码头部值；不模拟编译器或链接器。</span>
          <span className="ml-auto inline-flex items-center gap-1.5">
            <ScanLine className="h-3.5 w-3.5 text-code" aria-hidden="true" />
            原始字节示例：{bytesHex(bytes.subarray(0, 8))}
          </span>
        </div>
      </section>
    </div>
  );
}
