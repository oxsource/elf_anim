import { BookOpen, Info, Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SectionHeading } from '../../components/Feedback';
import { toSamplePackagePath } from '../../data/samples';
import { hexPad } from '../../lib/format';
import { buildCalcOutputFacts, compareLayoutSections } from './linkFacts';
import type { PatchResult, RealPatchCheck, TeachingLayout } from './linkerModel';
import type { CalcLinkData } from './useCalcLinkData';

const fmtAddr = (value: bigint) => hexPad(value, 8);
const fmtDelta = (value: bigint) =>
  value === 0n ? '0x0' : `${value > 0n ? '+' : '−'}0x${(value > 0n ? value : -value).toString(16)}`;

export function BoundarySection({
  data,
  layout,
  patches,
  realChecks,
}: {
  data: CalcLinkData;
  layout: TeachingLayout;
  patches: PatchResult[];
  realChecks: RealPatchCheck[];
}) {
  const calc = data.finals.calc;
  const output = buildCalcOutputFacts(calc.elf);
  const sectionRows = compareLayoutSections(layout, calc.elf);
  const dataRow = sectionRows.find((row) => row.name === '.data');
  const bssRow = sectionRows.find((row) => row.name === '.bss');
  const realVerified = realChecks.filter((check) => check.matchesReal).length;
  const teachingMatches = realChecks.filter((check) => check.matchesTeaching).length;
  const commands = data.sample.build.commands;
  const badOrder = data.scenarios.bad_order;
  const duplicate = data.scenarios.duplicate_strong;
  const runResults = [
    ['calc', data.finals.calc.artifact.run?.exitCode],
    ['calc_weak', data.finals.calcWeak.artifact.run?.exitCode],
    ['calc_strong', data.finals.calcStrong.artifact.run?.exitCode],
    ['calc_whole', data.finals.calcWhole.artifact.run?.exitCode],
  ] as const;

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="数据与边界：真实产物、教学模拟与复验命令"
      data-testid="link-boundary"
    >
      <SectionHeading
        eyebrow="07 · 数据与边界"
        title="真实产物、教学模拟与复验命令"
        description="符号、重定位、归档、map、ld 报错与退出码都来自真实 calc 家族产物；归档抽取、强弱决议、教学布局与补丁写入由页内确定性算法计算，并逐项与真实结果对照。下面把来源、边界和复验方式一次说清。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU ld {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42'} · calc
          </span>
        }
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="boundary-truth">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            真实产物与教学模拟的边界
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            <li>
              <span className="text-paper/90">·</span> 这是独立的 <span className="font-mono text-paper/85">calc</span> 家族样本：源码{' '}
              <span className="font-mono text-paper/85">src/calc/*.S|*.c</span> → 对象 <span className="font-mono text-paper/85">calc/*.o</span> 与归档{' '}
              <span className="font-mono text-paper/85">calc/libcalc.a</span> → 可执行 <span className="font-mono text-paper/85">calc</span> /{' '}
              <span className="font-mono text-paper/85">calc_weak</span> / <span className="font-mono text-paper/85">calc_strong</span> /{' '}
              <span className="font-mono text-paper/85">calc_whole</span> 与 <span className="font-mono text-paper/85">calc/calc.map</span>。它不是第 3 章的{' '}
              <span className="font-mono text-paper/85">pipeline.c</span> / <span className="font-mono text-paper/85">pipeline.o</span>，也不重新链接{' '}
              <span className="font-mono text-paper/85">pipeline.o</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 真实产物侧：输入对象字节、符号绑定、重定位条目、最终可执行文件的节与字节、{' '}
              <span className="font-mono text-paper/85">calc.map</span>、真实 ld 报错与程序退出码都直接来自固定 Ubuntu 24.04 容器里的 GCC / GNU ld / ar 产物。
            </li>
            <li>
              <span className="text-paper/90">·</span> 教学模拟侧：归档抽取、强 / 弱符号决议、教学布局与重定位补丁由页内确定性算法计算，并逐项与真实{' '}
              <span className="font-mono text-paper/85">calc.map</span> / 可执行文件 / 退出码对照；教学布局使用固定模拟基址{' '}
              <span className="font-mono text-paper/85">.text {fmtAddr(layout.sectionByName['.text']?.base ?? 0n)}</span> /{' '}
              <span className="font-mono text-paper/85">.rodata {fmtAddr(layout.sectionByName['.rodata']?.base ?? 0n)}</span> /{' '}
              <span className="font-mono text-paper/85">.data {fmtAddr(layout.sectionByName['.data']?.base ?? 0n)}</span>，不是重新运行 GNU ld 得到的布局。
            </li>
            <li>
              <span className="text-paper/90">·</span> 真实 <span className="font-mono text-paper/85">calc</span> 的{' '}
              <span className="font-mono text-paper/85">.data</span> 在 <span className="font-mono text-paper/85">{fmtAddr(dataRow?.realAddr ?? 0n)}</span>、
              <span className="font-mono text-paper/85">.bss</span> 在 <span className="font-mono text-paper/85">{fmtAddr(bssRow?.realAddr ?? 0n)}</span>，比教学布局高{' '}
              <span className="font-mono text-paper/85">{fmtDelta(dataRow?.delta ?? 0n)}</span>；按真实地址与同一公式计算的{' '}
              <span className="font-mono text-paper/85">
                {realVerified} / {realChecks.length}
              </span>{' '}
              条补丁字节全部等于 <span className="font-mono text-paper/85">calc</span> 文件中的真实字节；教学布局{' '}
              <span className="font-mono text-paper/85">
                {teachingMatches} / {realChecks.length}
              </span>{' '}
              条一致，两条引用 <span className="font-mono text-paper/85">.data</span> 的 PC32 相差{' '}
              <span className="font-mono text-paper/85">{fmtDelta(dataRow?.delta ?? 0n)}</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 范围：页内迷你静态链接器只覆盖命令行顺序、归档按需抽取 / <span className="font-mono text-paper/85">--whole-archive</span>、强 / 弱 / 重复强符号、x86-64 的{' '}
              <span className="font-mono text-paper/85">R_X86_64_64</span> / <span className="font-mono text-paper/85">PC32</span> /{' '}
              <span className="font-mono text-paper/85">PLT32</span> 公式；不实现完整 GNU ld（垃圾回收、复杂节合并、符号版本、异常帧等）。链接脚本如何决定基址与段在第 5 章展开，装载在第 6 章。
            </li>
          </ul>
          <p className="mt-3 border-t border-line/50 pt-2.5 text-[12px] leading-6 text-muted">
            直接回看相关章节：
            <Link
              to="/ch/02?artifact=calc%2Fmain.o"
              data-testid="boundary-ch02-link"
              className="ml-1 font-medium text-code hover:underline"
            >
              第 2 章文件地图 · calc/main.o →
            </Link>
            <Link to="/ch/03" className="ml-3 font-medium text-code hover:underline">
              第 3 章编译流水线 →
            </Link>
          </p>
        </article>

        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="boundary-verify">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            怎么自己复验
          </p>
          <div className="mt-2 rounded-xl border border-line/70 bg-ink/60 px-3 py-2.5 font-mono text-[10.5px] leading-5 text-paper/85">
            <p className="text-muted"># 在示例工程根目录 elf-anim-samples/ 下</p>
            <p className="mt-1 break-all">
              readelf -sW calc/calc | grep -E &apos;(_start|main|calc_add|calc_mul|names|calc_accumulator)&apos;
            </p>
            <p className="break-all">readelf -SW calc/calc</p>
            <p className="break-all">readelf -lW calc/calc</p>
            <p className="break-all">objdump -dr -M intel calc/main.o</p>
            <p className="break-all">ar t calc/libcalc.a</p>
            <p className="break-all">grep -nE &apos;Archive member|calc_mul|\.text&apos; calc/calc.map | head</p>
          </div>
          <div className="mt-3 rounded-xl border border-line/70 bg-ink/60 px-3 py-2.5 text-[11.5px] leading-5 text-muted" data-testid="boundary-runs">
            <p className="font-mono text-[10px] tracking-wider text-paper/85">真实运行退出码</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10.5px]">
              {runResults.map(([name, code]) => (
                <span key={name} className="rounded border border-line bg-ink/50 px-1.5 py-0.5 text-paper/85">
                  {name} → {code}
                </span>
              ))}
            </div>
            <p className="mt-1.5">
              calc 的退出码 126 来自 <span className="font-mono text-paper/85">calc_add(40, 2) = 42</span> →{' '}
              <span className="font-mono text-paper/85">calc_mul(42, 3) = 126</span>；calc_weak / calc_strong 分别是弱符号返回 11、强覆盖返回 22。
            </p>
          </div>
          <div className="mt-3 space-y-2 text-[11.5px] leading-5 text-muted" data-testid="boundary-scenarios">
            <p className="font-mono text-[10px] tracking-wider text-paper/85">真实 ld 失败情景（未生成输出文件）</p>
            {badOrder && (
              <div className="rounded-lg border border-danger/25 bg-danger/5 px-2.5 py-2">
                <p className="font-mono text-[10.5px] text-danger">
                  bad_order · 退出码 {badOrder.exitCode} · undefined reference to `calc_mul&apos;
                </p>
                <code className="mt-1 block break-all whitespace-pre-wrap font-mono text-[9.5px] text-muted">
                  $ {toSamplePackagePath(badOrder.command)}
                </code>
              </div>
            )}
            {duplicate && (
              <div className="rounded-lg border border-danger/25 bg-danger/5 px-2.5 py-2">
                <p className="font-mono text-[10.5px] text-danger">
                  duplicate_strong · 退出码 {duplicate.exitCode} · multiple definition of `calc_pick&apos;
                </p>
                <code className="mt-1 block break-all whitespace-pre-wrap font-mono text-[9.5px] text-muted">
                  $ {toSamplePackagePath(duplicate.command)}
                </code>
              </div>
            )}
          </div>
          <p className="mt-3 text-[12px] leading-6 text-muted">
            输出 <span className="font-mono text-paper/85">calc</span> 的真实节：<span className="font-mono text-paper/85">.text {fmtAddr(output.sections.text?.addr ?? 0n)} / {hexPad(output.sections.text?.size ?? 0n)}</span>、
            <span className="font-mono text-paper/85">.rodata {fmtAddr(output.sections.rodata?.addr ?? 0n)} / {hexPad(output.sections.rodata?.size ?? 0n)}</span>、
            <span className="font-mono text-paper/85">.data {fmtAddr(output.sections.data?.addr ?? 0n)} / {hexPad(output.sections.data?.size ?? 0n)}</span>、
            <span className="font-mono text-paper/85">.bss {fmtAddr(output.sections.bss?.addr ?? 0n)} / {hexPad(output.sections.bss?.size ?? 0n)}</span>；共{' '}
            {output.loadSegments.length} 个 <span className="font-mono text-paper/85">PT_LOAD</span>。
          </p>
        </article>
      </div>

      <details className="mt-4 rounded-2xl border border-line/80 bg-ink/50 px-4 py-3" data-testid="build-commands">
        <summary className="cursor-pointer text-[12px] font-medium text-paper/90">
          查看真实构建命令（{commands.length} 条，含链接与失败情景）
        </summary>
        <ol className="mt-3 space-y-2">
          {commands.map((command, index) => (
            <li
              key={command}
              className="flex gap-2 rounded-lg border border-line/60 bg-ink/60 px-3 py-2 font-mono text-[10.5px] leading-5 text-paper/85"
            >
              <span className="shrink-0 select-none text-muted">{index + 1}.</span>
              <code className="min-w-0 break-all whitespace-pre-wrap">{command}</code>
            </li>
          ))}
        </ol>
        <p className="mt-2.5 text-[11.5px] leading-5 text-muted">
          <span className="font-mono text-paper/80">&lt;repo&gt;</span> 是构建机仓库路径占位，构建时通过{' '}
          <span className="font-mono text-paper/80">-ffile-prefix-map</span> 替换成 <span className="font-mono text-paper/80">.</span>。其中{' '}
          {patches.length} 条可写重定位由页内模型从输入对象真实读取并计算；真实字节校验来自{' '}
          <span className="font-mono text-paper/80">calc</span> 文件本身，页面不运行链接器。
        </p>
      </details>
    </section>
  );
}
