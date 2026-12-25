import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, FileText, Layers } from 'lucide-react';
import type { ElfHeader } from '../../core/elf';
import { SectionHeading } from '../../components/Feedback';
import { SPEC_DOWNLOADS } from '../../data/downloads';

const GABI_SPEC = SPEC_DOWNLOADS.find((spec) => spec.id === 'gabi41');

const SECTION_READERS = ['链接器 ld', '调试器 gdb', 'readelf / objdump'];
const PROGRAM_READERS = ['内核 execve', '动态链接器 ld.so'];

function formatOffset(value: bigint): string {
  return value === 0n ? '0' : `0x${value.toString(16)}`;
}

function OffsetValue({ value }: { value: bigint }) {
  if (value === 0n) return <>0（无）</>;
  return (
    <>
      {formatOffset(value)}
      <span className="text-muted"> ({value.toString()})</span>
    </>
  );
}

export function HeaderToTablesSection({ header, path }: { header: ElfHeader; path: string }) {
  const phTableSize = header.phentsize * header.phnum;
  const shTableSize = header.shentsize * header.shnum;
  const hasProgramHeaders = header.phnum > 0;
  const nextHref = `/ch/02?artifact=${encodeURIComponent(path)}`;

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-labelledby="bridge-title"
      data-testid="header-to-tables"
    >
      <SectionHeading
        eyebrow="05 · From header to tables"
        title="头部之后：为什么还需要程序头表和节头表？"
        description={
          <>
            ELF 头只是文件的“目录页”：<span className="font-mono text-paper/80">e_phoff</span> /{' '}
            <span className="font-mono text-paper/80">e_shoff</span> 指向两张表，
            <span className="font-mono text-paper/80">e_phnum</span> /{' '}
            <span className="font-mono text-paper/80">e_shnum</span> 告诉每张表有多少项。为什么同一份文件需要两张表？System V gABI 的答案是：对象文件同时参与“链接”和“执行”，规范为这两种活动给出了并行视图。
          </>
        }
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            System V gABI 4.1 · Ch.4 / Ch.5
          </span>
        }
      />

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <article
          data-testid="view-linking-card"
          className="flex flex-col rounded-2xl border border-rodata/25 bg-ink/45 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 font-mono text-[10px] text-rodata">
              <Layers className="h-3 w-3" aria-hidden="true" />
              LINKING VIEW · 链接视图
            </span>
            <span className="font-mono text-[10px] text-muted">给链接器 / 调试器</span>
          </div>
          <h3 className="mt-3 text-[15px] font-semibold text-paper">
            节头表：按“节”描述内容与链接关系
          </h3>
          <p className="mt-2 text-[12.5px] leading-6 text-muted">
            节承载链接所需的主体信息：指令、数据、符号表、重定位与调试信息等。e_shoff
            指向的节头表逐项记录每个节的名称、类型、地址、大小和关联节。
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {SECTION_READERS.map((reader) => (
              <span
                key={reader}
                className="rounded-md border border-line/80 bg-surface/50 px-2 py-0.5 font-mono text-[10px] text-muted"
              >
                {reader}
              </span>
            ))}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-line/70 bg-ink/50 px-2.5 py-2">
              <dt className="font-mono text-[9.5px] uppercase tracking-wider text-muted">e_shoff</dt>
              <dd className="mt-1 break-all font-mono text-[11px] text-paper">
                <OffsetValue value={header.shoff} />
              </dd>
            </div>
            <div className="rounded-lg border border-line/70 bg-ink/50 px-2.5 py-2">
              <dt className="font-mono text-[9.5px] uppercase tracking-wider text-muted">
                e_shentsize × e_shnum
              </dt>
              <dd className="mt-1 break-all font-mono text-[11px] text-paper">
                {header.shentsize} B × {header.shnum} = {shTableSize.toLocaleString('en-US')} B
              </dd>
            </div>
            <div className="rounded-lg border border-line/70 bg-ink/50 px-2.5 py-2">
              <dt className="font-mono text-[9.5px] uppercase tracking-wider text-muted">
                e_shstrndx
              </dt>
              <dd className="mt-1 break-all font-mono text-[11px] text-paper">
                [{header.shstrndx}] <span className="text-muted">节名表索引</span>
              </dd>
            </div>
          </dl>
          <p className="mt-auto pt-3 text-[11px] leading-5 text-muted">
            接下来会用到：第 2 章读节、符号与重定位 · 第 4 章把多个 .o 合并成可执行文件 · 第 5
            章让链接脚本决定输出节布局 · 第 9 章用 strip 与调试节观察符号信息。
          </p>
        </article>

        <article
          data-testid="view-execution-card"
          className="flex flex-col rounded-2xl border border-data/25 bg-ink/45 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-data/35 bg-data/10 px-2 py-0.5 font-mono text-[10px] text-data">
              <Layers className="h-3 w-3" aria-hidden="true" />
              EXECUTION VIEW · 执行视图
            </span>
            <span className="font-mono text-[10px] text-muted">给内核 / 装载器</span>
          </div>
          <h3 className="mt-3 text-[15px] font-semibold text-paper">
            程序头表：按“段”告诉系统如何创建进程镜像
          </h3>
          <p className="mt-2 text-[12.5px] leading-6 text-muted">
            程序头表把文件重新组织成段（segment）：PT_LOAD 指定映射到内存的字节范围、虚拟地址与权限；PT_INTERP
            指向动态加载器；PT_DYNAMIC 指向动态表。
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {PROGRAM_READERS.map((reader) => (
              <span
                key={reader}
                className="rounded-md border border-line/80 bg-surface/50 px-2 py-0.5 font-mono text-[10px] text-muted"
              >
                {reader}
              </span>
            ))}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-line/70 bg-ink/50 px-2.5 py-2">
              <dt className="font-mono text-[9.5px] uppercase tracking-wider text-muted">e_phoff</dt>
              <dd className="mt-1 break-all font-mono text-[11px] text-paper">
                <OffsetValue value={header.phoff} />
              </dd>
            </div>
            <div className="rounded-lg border border-line/70 bg-ink/50 px-2.5 py-2">
              <dt className="font-mono text-[9.5px] uppercase tracking-wider text-muted">
                e_phentsize × e_phnum
              </dt>
              <dd className="mt-1 break-all font-mono text-[11px] text-paper">
                {header.phentsize} B × {header.phnum} = {phTableSize.toLocaleString('en-US')} B
              </dd>
            </div>
            <div className="rounded-lg border border-line/70 bg-ink/50 px-2.5 py-2">
              <dt className="font-mono text-[9.5px] uppercase tracking-wider text-muted">e_phnum</dt>
              <dd className="mt-1 break-all font-mono text-[11px] text-paper">{header.phnum} 项</dd>
            </div>
          </dl>
          {hasProgramHeaders ? (
            <p className="mt-3 text-[11px] leading-5 text-muted">
              当前样本的 {header.phnum}{' '}
              个程序头，就是第 6 章装载时间线要逐项读取的段描述。
            </p>
          ) : (
            <p
              data-testid="no-program-headers-note"
              className="mt-3 rounded-lg border border-data/25 bg-data/5 px-2.5 py-2 text-[11.5px] leading-5 text-data/90"
            >
              当前样本是 ET_REL（.o）：e_phoff = 0、e_phnum = 0，没有程序头表——目标文件还没有被链接成可直接执行的进程镜像。
            </p>
          )}
          <p className="mt-auto pt-3 text-[11px] leading-5 text-muted">
            接下来会用到：第 2 章对照段与节 · 第 6 章按 PT_LOAD 装载并映射内存 · 第 7
            章由 PT_DYNAMIC 进入动态链接。
          </p>
        </article>
      </div>

      <div
        className="mt-4 rounded-2xl border border-line/80 bg-ink/50 p-4"
        data-testid="spec-quotes"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <BookOpen className="h-4 w-4 text-code" aria-hidden="true" />
            <h3 className="text-[13.5px] font-semibold text-paper">规范原文：两种并行视图</h3>
            <span className="font-mono text-[10px] text-muted">System V gABI 4.1 · 节选</span>
          </div>
          <a
            href={GABI_SPEC?.href ?? './downloads/specs/system-v-abi-gabi4.1.pdf'}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1.5 text-[11px] text-code transition-colors hover:underline"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            打开 gABI 4.1 PDF（序章可下载）
          </a>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <blockquote className="rounded-xl border border-line/70 bg-surface/40 p-3 md:col-span-2">
            <p className="text-[12px] leading-6 text-paper/90">
              “For convenience and efficiency, the object file format provides parallel views of a
              file’s contents, reflecting the differing needs of these activities.”
            </p>
            <p className="mt-1.5 text-[11.5px] leading-5 text-muted">
              为了同时服务链接与执行，ELF 为同一份文件内容提供两张并行的视图。
            </p>
            <footer className="mt-1.5 font-mono text-[9.5px] text-muted/80">
              — System V gABI 4.1, Chapter 4 · Object Files
            </footer>
          </blockquote>

          <blockquote className="rounded-xl border border-code/20 bg-code/5 p-3">
            <p className="text-[12px] leading-6 text-paper/90">
              “An executable or shared object file’s program header table is an array of structures,
              each describing a segment or other information the system needs to prepare the program
              for execution.”
            </p>
            <p className="mt-1.5 text-[11.5px] leading-5 text-muted">
              程序头表逐项描述“段”：系统准备执行程序时需要的映射与信息。
            </p>
            <footer className="mt-1.5 font-mono text-[9.5px] text-muted/80">
              — System V gABI 4.1, Chapter 5 · Program Header
            </footer>
          </blockquote>

          <blockquote className="rounded-xl border border-rodata/20 bg-rodata/5 p-3">
            <p className="text-[12px] leading-6 text-paper/90">
              “A program header table, if present, tells the system how to create a process image.
              Files used to build a process image (execute a program) must have a program header
              table; relocatable files do not need one. A section header table contains information
              describing the file’s sections. … Files used during linking must have a section header
              table; other object files may or may not have one.”
            </p>
            <p className="mt-1.5 text-[11.5px] leading-5 text-muted">
              程序头表负责“创建进程镜像”，可执行 / 共享对象必须有；节头表描述各节，参与链接的文件必须有，其他文件可以没有。
            </p>
            <footer className="mt-1.5 font-mono text-[9.5px] text-muted/80">
              — System V gABI 4.1, Chapter 4 · Object Files
            </footer>
          </blockquote>

          <blockquote className="rounded-xl border border-line/70 bg-surface/40 p-3 md:col-span-2">
            <p className="text-[12px] leading-6 text-paper/90">
              “Although the figure shows the program header table immediately after the ELF header,
              and the section header table following the sections, actual files may differ.
              Moreover, sections and segments have no specified order. Only the ELF header has a
              fixed position in the file.”
            </p>
            <p className="mt-1.5 text-[11.5px] leading-5 text-muted">
              两张表与节、段在文件中的先后并不固定，只有 ELF 头永远在偏移 0；它们的真实位置要靠 e_phoff / e_shoff 去找。
            </p>
            <footer className="mt-1.5 font-mono text-[9.5px] text-muted/80">
              — System V gABI 4.1, Chapter 4 · Object Files
            </footer>
          </blockquote>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-code/25 bg-code/5 px-4 py-3.5">
        <p className="max-w-2xl text-[12.5px] leading-6 text-paper/90">
          一句话总结：ELF 头不描述代码或数据本身，它只告诉你两张表在哪里、各有多少项。下一章就打开这两张表，把同一个文件按“节”和“段”两种读法对照起来。
        </p>
        <Link
          to={nextHref}
          data-testid="bridge-to-ch02"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          继续第 2 章：节、段与符号
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
