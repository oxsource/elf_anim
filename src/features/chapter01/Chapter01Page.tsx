import { useState } from 'react';
import { Braces, FileSearch, ScanLine } from 'lucide-react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { DemoBadge, SectionHeading } from '../../components/Feedback';
import {
  HeaderFieldInspector,
  HeaderFieldLayoutMap,
} from './HeaderFieldPanels';
import { HeaderToTablesSection } from './HeaderToTables';
import {
  ELF64_HEADER_FIELDS,
  ELF64_HEADER_SIZE,
} from './headerFields';
import { LittleEndianDemo } from './LittleEndianDemo';

const HEADER_OVERVIEW = [
  {
    label: 'e_ident',
    value: '16 B',
    sub: '0x00–0x0f · 魔数 / 类别 / 字节序 / 版本 / OSABI / 填充',
  },
  {
    label: 'e_type · e_machine · e_version',
    value: '8 B',
    sub: '0x10–0x17 · 文件类型 / 目标架构 / 格式版本',
  },
  {
    label: 'e_entry',
    value: '8 B',
    sub: '0x18–0x1f · 入口虚拟地址（ELF32 为 4 B）',
  },
  {
    label: 'e_phoff · e_shoff',
    value: '16 B',
    sub: '0x20–0x2f · 程序头表 / 节头表的文件偏移',
  },
  {
    label: 'e_flags … e_shstrndx',
    value: '16 B',
    sub: '0x30–0x3f · 标志、头大小、两张表的项数与索引',
  },
];

const READELF_ROWS: Array<{ line: string; field: string; note: string }> = [
  { line: 'Magic', field: 'e_ident[EI_MAG0..3]', note: '固定为 7f 45 4c 46（\\x7fELF）' },
  { line: 'Class', field: 'e_ident[EI_CLASS]', note: 'ELF32 / ELF64' },
  { line: 'Data', field: 'e_ident[EI_DATA]', note: '小端 / 大端' },
  { line: 'Version', field: 'e_ident[EI_VERSION]', note: '固定 1（current）' },
  { line: 'OS/ABI', field: 'e_ident[EI_OSABI]', note: 'System V / GNU/Linux 等' },
  { line: 'ABI Version', field: 'e_ident[EI_ABIVERSION]', note: 'ABI 次版本' },
  { line: 'Type', field: 'e_type', note: 'ET_REL / ET_EXEC / ET_DYN / ET_CORE' },
  { line: 'Machine', field: 'e_machine', note: '目标架构，如 EM_X86_64' },
  { line: 'Version', field: 'e_version', note: '固定 1（current）' },
  { line: 'Entry point address', field: 'e_entry', note: '入口虚拟地址' },
  { line: 'Start of program headers', field: 'e_phoff', note: '程序头表的文件偏移' },
  { line: 'Start of section headers', field: 'e_shoff', note: '节头表的文件偏移' },
  { line: 'Flags', field: 'e_flags', note: '处理器相关标志' },
  { line: 'Size of this header', field: 'e_ehsize', note: 'ELF64 = 64 B · ELF32 = 52 B' },
  { line: 'Size of program headers', field: 'e_phentsize', note: 'ELF64 = 56 B · ELF32 = 32 B' },
  { line: 'Number of program headers', field: 'e_phnum', note: '0 表示没有程序头表' },
  { line: 'Size of section headers', field: 'e_shentsize', note: 'ELF64 = 64 B · ELF32 = 40 B' },
  { line: 'Number of section headers', field: 'e_shnum', note: '0 时可能用 section[0] 扩展' },
  { line: 'Section header string table index', field: 'e_shstrndx', note: '节名表节索引' },
];

const READELF_FORMAT_SAMPLE = `ELF Header:
  Magic:   7f 45 4c 46 <EI_CLASS> <EI_DATA> <EI_VERSION> <EI_OSABI> <EI_ABIVERSION> 00 00 00 00 00 00 00
  Class:                             <ELF32 / ELF64>
  Data:                              <小端 / 大端>
  Version:                           <1 (current)>
  OS/ABI:                            <OS / ABI>
  ABI Version:                       <ABI 版本>
  Type:                              <ET_REL / ET_EXEC / ET_DYN / ET_CORE>
  Machine:                           <目标架构，如 EM_X86_64>
  Version:                           <1 (current)>
  Entry point address:               <e_entry>
  Start of program headers:          <e_phoff>
  Start of section headers:          <e_shoff>
  Flags:                             <e_flags>
  Size of this header:               <e_ehsize>
  Size of program headers:           <e_phentsize>
  Number of program headers:         <e_phnum>
  Size of section headers:           <e_shentsize>
  Number of section headers:         <e_shnum>
  Section header string table index: <e_shstrndx>`;

export function Chapter01Page() {
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="01"
        badgeLabel="规范结构 · System V gABI 4.1"
        note="按 System V gABI 4.1 的 ELF64 定义拆开 64 字节头部：看每个字段的偏移、宽度与用途，理解多字节字段的小端组合方式。"
      />

      <div className="mt-5 space-y-5">
        <HeaderOverview />

        <HeaderLayoutSection />

        <section className="panel p-5 sm:p-6" aria-labelledby="endian-title">
          <SectionHeading
            eyebrow="02 · Little-endian"
            title="小端组合：为什么 03 00 是 3 而不是 768？"
            description="以 e_type = ET_DYN(3) 与 e_machine = EM_X86_64(62) 的规范编码为例，分三步看权重与合并结果。"
            right={<DemoBadge>教学示例 · 规范常量</DemoBadge>}
          />
          <div className="mt-4" id="endian-title">
            <LittleEndianDemo />
          </div>
        </section>

        <ReadelfCrossCheck />

        <HeaderToTablesSection />
      </div>
    </article>
  );
}

function HeaderOverview() {
  return (
    <section className="panel p-5 sm:p-6" aria-label="ELF64 头总览">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mono-chip">System V gABI 4.1 · ELF64</span>
        <span className="rounded-full border border-line bg-ink/60 px-2.5 py-1 font-mono text-[10px] text-muted">
          规范定义 · 不含具体文件值
        </span>
      </div>
      <p className="mt-3 max-w-4xl text-[13.5px] leading-6 text-muted">
        ELF64 头固定 {ELF64_HEADER_SIZE} 字节：前 16 字节{' '}
        <span className="font-mono text-paper/80">e_ident</span>{' '}
        说明文件身份与字节序，后 48 字节给出文件类型、目标架构、入口虚拟地址，以及程序头表 / 节头表的位置与规模。
      </p>
      <dl className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {HEADER_OVERVIEW.map((item) => (
          <div key={item.label} className="rounded-xl border border-line/80 bg-ink/45 px-3 py-2.5">
            <dt className="truncate font-mono text-[10px] uppercase tracking-wider text-muted" title={item.label}>
              {item.label}
            </dt>
            <dd className="mt-1 font-mono text-[14px] font-semibold text-paper">{item.value}</dd>
            <dd className="mt-0.5 break-words font-mono text-[10px] leading-4 text-muted">{item.sub}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function HeaderLayoutSection() {
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>('entry');
  const [hoverFieldId, setHoverFieldId] = useState<string | null>(null);
  const fields = ELF64_HEADER_FIELDS;

  const activeFieldId = hoverFieldId ?? selectedFieldId;
  const activeField = fields.find((field) => field.id === activeFieldId) ?? null;

  const selectField = (fieldId: string) => {
    setSelectedFieldId(fieldId);
    setHoverFieldId(null);
  };

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="layout-title">
      <SectionHeading
        eyebrow="01 · Header layout & decode"
        title="头部内存排布：点字段，立即看清规范定义"
        description={
          <>
            宽屏按真实偏移排成 8 列字节地图：一行 8 字节，每列 1 字节，块宽等于字段字节数；小屏自动改为按偏移分组的紧凑块列表，不会横向滚动。点击任意字段块，或用同一面板里的
            <span className="font-mono text-paper/80">字段选择器</span>
            与上 / 下一个按钮，下方解码面板会同步显示字段的宽度、字节位置、取值含义与用途，面板高度保持固定、不会来回跳动。
          </>
        }
        right={
          <>
            <span className="mono-chip hidden md:inline-flex">1 列 = 1 字节</span>
            <span className="mono-chip md:hidden">按偏移分组</span>
          </>
        }
      />
      <div
        className="mt-5 grid items-start gap-5 min-[1360px]:grid-cols-[minmax(0,1.16fr)_minmax(0,0.84fr)]"
        id="layout-title"
      >
        <div className="min-w-0">
          <HeaderFieldLayoutMap
            fields={fields}
            byteCount={ELF64_HEADER_SIZE}
            selectedFieldId={selectedFieldId}
            activeFieldId={activeFieldId}
            onHoverField={setHoverFieldId}
            onSelectField={selectField}
          />
        </div>
        <div className="min-w-0 min-[1360px]:sticky min-[1360px]:top-20">
          <div
            className="flex h-[708px] flex-col rounded-xl border border-line/70 bg-ink/45 p-4"
            data-testid="bits-decode-panel"
          >
            <HeaderFieldInspector
              field={activeField}
              isHovered={hoverFieldId !== null && hoverFieldId !== selectedFieldId}
              fields={fields}
              selectedFieldId={selectedFieldId}
              onSelectField={selectField}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function ReadelfCrossCheck() {
  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="readelf-title">
      <SectionHeading
        eyebrow="03 · Readelf cross-check"
        title="readelf -h 的输出行对应哪个字段"
        description="GNU readelf 的 ELF Header 区块按固定行打印字段；左侧是输出格式示意（尖括号表示随文件变化的值），右侧把每一行对应回 ELF 头字段与规范含义。"
        right={<span className="mono-chip">参考格式 · GNU readelf</span>}
      />
      <div className="mt-5 grid gap-4 lg:grid-cols-2" id="readelf-title">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted">
            <FileSearch className="h-3.5 w-3.5 text-code" aria-hidden="true" />
            <span>$ readelf -hW &lt;file&gt;</span>
            <span className="rounded-full border border-line bg-ink/60 px-2 py-0.5 text-[9.5px]">
              格式示意 · 非某个文件的真实输出
            </span>
          </div>
          <pre className="max-h-[500px] overflow-auto rounded-xl border border-line/80 bg-ink/70 p-3.5 font-mono text-[11px] leading-5 text-paper/90">
            {READELF_FORMAT_SAMPLE}
          </pre>
        </div>
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2 font-mono text-[10px] text-muted">
            <Braces className="h-3.5 w-3.5 text-rodata" aria-hidden="true" />
            output 行 ↔ ELF 头字段
          </div>
          <div className="max-h-[500px] overflow-auto rounded-xl border border-line/80 bg-ink/70">
            <table className="w-full border-collapse text-left font-mono text-[11px]" data-testid="readelf-field-map">
              <thead className="sticky top-0 z-10 bg-surface-2 text-[10px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">readelf 行</th>
                  <th className="px-3 py-2 font-medium">ELF 头字段</th>
                  <th className="px-3 py-2 font-medium">含义</th>
                </tr>
              </thead>
              <tbody>
                {READELF_ROWS.map((row, index) => (
                  <tr key={`${row.line}-${row.field}-${index}`} className="border-t border-line/50 align-top">
                    <td className="px-3 py-1.5 text-paper/90">{row.line}</td>
                    <td className="px-3 py-1.5 text-code">{row.field}</td>
                    <td className="px-3 py-1.5 text-muted">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-rodata/25 bg-rodata/5 px-3.5 py-2.5 font-mono text-[10.5px] text-muted">
        <span className="inline-flex items-center gap-1.5 text-rodata">
          <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
          规范结构
        </span>
        <span>
          本章只描述 ELF64 头的字段定义与编码规则；真实文件的字节、readelf 原文与源码落点，从第 2 章起逐项对照。
        </span>
      </div>
    </section>
  );
}
