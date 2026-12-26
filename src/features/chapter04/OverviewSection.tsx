import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CircleDot, FileCode2, Link2 } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { buildCalcOutputFacts } from './linkFacts';
import type { CalcLinkData } from './useCalcLinkData';

const fmtAddr = (value: bigint) => hexPad(value, 8);

export function OverviewSection({ data }: { data: CalcLinkData }) {
  const calc = data.finals.calc;
  const output = useMemo(() => buildCalcOutputFacts(calc.elf), [calc.elf]);
  const rwSegment = output.loadSegments.find((segment) => (segment.flags & 2) !== 0);
  const gcc = data.manifest.baseline.tools.gcc?.split(' ').slice(-1)[0] ?? '13';
  const ld = data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42';
  const calcRun = calc.artifact.run?.exitCode;

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：静态链接如何把多个 .o 与 .a 合成 ELF"
      data-testid="link-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌：链接器如何把多个 .o 与 .a 合成 ELF"
        description="静态链接先决定“用哪些输入对象、每个符号由谁提供”，再把同名节合并成输出节并分配地址，最后按重定位表回填字节。先建立这张地图，再用真实 calc 按 02 模块拼图与 03 源码到 ELF逐项验证。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU ld {ld} · GCC {gcc}
          </span>
        }
      />

      <div
        className="mt-5 rounded-2xl border border-rodata/25 bg-rodata/5 p-4"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 font-mono text-[10px] text-rodata">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 3 章
          </span>
          <RealBadge>真实产物 · calc 家族</RealBadge>
          <DemoBadge>教学模拟 · 链接步骤与补丁</DemoBadge>
          <Link
            to="/ch/03"
            data-testid="overview-ch03-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-rodata hover:underline"
          >
            回看第 3 章 · 编译
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 3 章停在 <span className="font-mono text-paper/85">.o</span>：
          <span className="font-mono text-paper/85">.text</span> 里的指令只有节内偏移，
          <span className="font-mono text-paper/85">.rela.text</span> 里{' '}
          <span className="font-mono text-paper/85">global_seed</span> 的{' '}
          <span className="font-mono text-paper/85">PC32</span>、
          <span className="font-mono text-paper/85">compute</span> 的{' '}
          <span className="font-mono text-paper/85">PLT32</span> 仍是 0 占位。链接器接手后要把多个{' '}
          <span className="font-mono text-paper/85">.o</span> 和{' '}
          <span className="font-mono text-paper/85">.a</span>{' '}
          合成可执行文件：先决定抽哪些归档成员、哪些符号生效，再合并同名节、分配地址，最后回填这些占位字节。
        </p>
        <p className="mt-2 max-w-4xl text-[11.5px] leading-5 text-muted">
          本章用真实 <span className="font-mono text-paper/80">calc</span> 家族（
          <span className="font-mono text-paper/80">src/calc/*.S|*.c</span> →{' '}
          <span className="font-mono text-paper/80">calc/*.o</span> +{' '}
          <span className="font-mono text-paper/80">libcalc.a</span> →{' '}
          <span className="font-mono text-paper/80">calc</span> /{' '}
          <span className="font-mono text-paper/80">calc_weak</span> /{' '}
          <span className="font-mono text-paper/80">calc_strong</span> /{' '}
          <span className="font-mono text-paper/80">calc_whole</span>）做链接实验，不是重新链接第 3
          章的 <span className="font-mono text-paper/80">pipeline.o</span>；重定位规则相同。
          <Link
            to="/ch/02"
            data-testid="overview-ch02-link"
            className="ml-2 font-medium text-rodata hover:underline"
          >
            在第 2 章看节、段与文件地图 →
          </Link>
        </p>
      </div>

      <div className="mt-4">
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-2.5 font-mono text-[10.5px] leading-5 text-muted"
          data-testid="overview-calc-facts"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-rodata">
            <CircleDot className="h-3 w-3" aria-hidden="true" />
            输出 ELF · calc
          </span>
          <span>
            {calc.artifact.size} B · {output.isEtExec ? 'ET_EXEC' : '非 ET_EXEC'} · e_entry{' '}
            {fmtAddr(output.entry)}（{output.entrySymbol?.name ?? '—'}）·{' '}
            {output.programHeaderCount} 个程序头（{output.loadSegments.length} 个 PT_LOAD）·
            运行退出码 {calcRun}
          </span>
          {rwSegment && (
            <span>
              RW PT_LOAD：vaddr {fmtAddr(rwSegment.vaddr)} · filesz {hexPad(rwSegment.filesz)} ·
              memsz {hexPad(rwSegment.memsz)}（.bss {hexPad(rwSegment.memsz - rwSegment.filesz)}{' '}
              仅内存清零）
            </span>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <article
          className="rounded-2xl border border-line/80 bg-ink/50 p-4"
          data-testid="overview-read"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            链接器读什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            <li>
              <span className="text-paper/90">·</span> 输入{' '}
              <span className="font-mono text-paper/85">.o</span> 的节头与节内容：
              <span className="font-mono text-paper/85">.text</span> /{' '}
              <span className="font-mono text-paper/85">.rodata</span> /{' '}
              <span className="font-mono text-paper/85">.data</span> /{' '}
              <span className="font-mono text-paper/85">.bss</span> 以及对齐信息。
            </li>
            <li>
              <span className="text-paper/90">·</span> 输入{' '}
              <span className="font-mono text-paper/85">.symtab</span>
              ：哪些符号已定义、哪些只是未定义引用、绑定是 GLOBAL 还是 WEAK。
            </li>
            <li>
              <span className="text-paper/90">·</span> 输入{' '}
              <span className="font-mono text-paper/85">.rela.*</span>
              ：每条重定位的偏移、类型、符号与加数（如{' '}
              <span className="font-mono text-paper/85">R_X86_64_PLT32 main − 0x4</span>）。
            </li>
            <li>
              <span className="text-paper/90">·</span> 归档{' '}
              <span className="font-mono text-paper/85">.a</span>{' '}
              的成员索引与成员对象；命令行顺序决定何时扫描、抽哪些成员。
            </li>
          </ul>
        </article>
        <article
          className="rounded-2xl border border-line/80 bg-ink/50 p-4"
          data-testid="overview-write"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            链接器写什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            <li>
              <span className="text-paper/90">·</span> 合并后的输出节：
              <span className="font-mono text-paper/85">.text</span> /{' '}
              <span className="font-mono text-paper/85">.rodata</span> /{' '}
              <span className="font-mono text-paper/85">.data</span> /{' '}
              <span className="font-mono text-paper/85">.bss</span>，以及每个输入节的贡献偏移。
            </li>
            <li>
              <span className="text-paper/90">·</span> 已解析的符号表{' '}
              <span className="font-mono text-paper/85">.symtab</span>
              ：每个符号的最终地址、所属节与大小。
            </li>
            <li>
              <span className="text-paper/90">·</span> 回填后的机器码与数据字节：重定位位置不再是
              0，而是按公式写入的小端补丁。
            </li>
            <li>
              <span className="text-paper/90">·</span>{' '}
              <span className="font-mono text-paper/85">e_entry</span> 与程序头（如{' '}
              <span className="font-mono text-paper/85">PT_LOAD</span>
              ）；基址、段与权限由链接脚本决定（第 5 章），装载由内核接手（第 6 章），动态程序的{' '}
              <span className="font-mono text-paper/85">ld.so</span> 在第 7 章展开。
            </li>
          </ul>
        </article>
      </div>
    </section>
  );
}
