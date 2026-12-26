import { BookOpen, Info, Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SectionHeading } from '../../components/Feedback';
import { toSamplePackagePath } from '../../data/samples';
import { hexPad } from '../../lib/format';
import {
  PRESETS,
  compareSimulationWithReal,
  parseLdOverflow,
  simulateLayout,
} from './sandboxModel';
import {
  findRealSection,
  findTinyTextRelocation,
  realLoadForSection,
  realLoadSegments,
  tinyRelocationExpression,
  tinyTextPatchHex,
} from './tinyFacts';
import type { TinyScriptData } from './useTinyScriptData';

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

export function BoundarySection({ data }: { data: TinyScriptData }) {
  const flat = data.reals.flat;
  const merge = data.reals.merge;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatDataLoad = realLoadForSection(flat.facts, '.data');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const overflow = data.overflowScenario ? parseLdOverflow(data.overflowScenario.stderr) : null;
  const mergeWarning = merge.artifact.linkWarnings?.[0];
  const comparison = compareSimulationWithReal(
    simulateLayout(PRESETS.flat, data.input),
    flat.facts,
  );
  const buildCommands = data.sample.build.commands.filter(
    (command) =>
      command.includes('-o public/samples/tiny/tiny.o') ||
      command.includes('-o public/samples/tiny/tiny_flat'),
  );

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="数据与边界：真实产物、教学模拟与复验命令"
      data-testid="layout-boundary"
    >
      <SectionHeading
        eyebrow="05 · 数据与边界"
        title="真实产物、教学模拟与复验命令"
        description="本章只用一组真实案例：tiny.S + tiny.o + link_flat.ld → tiny_flat。源码、脚本、产物、运行输出与 readelf 记录都来自固定 Ubuntu 24.04 容器里的真实构建；布局沙盘按教学子集预测，并逐字段与真实 readelf -S -l 对照。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU ld {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42'} · tiny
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
              <span className="text-paper/90">·</span> 独立 <span className="font-mono text-paper/85">tiny</span> 家族：
              <span className="font-mono text-paper/85">src/tiny/tiny.S</span> →{' '}
              <span className="font-mono text-paper/85">tiny/tiny.o</span> +{' '}
              <span className="font-mono text-paper/85">src/tiny/link_flat.ld</span> →{' '}
              <span className="font-mono text-paper/85">tiny/tiny_flat</span>；它不是第 4 章的{' '}
              <span className="font-mono text-paper/85">calc</span>，也不重新链接{' '}
              <span className="font-mono text-paper/85">calc</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 真实产物侧：源码与脚本原文、tiny.o 的节与重定位、tiny_flat
              的节头 / 程序头 / 符号表、真实运行输出（<span className="font-mono text-paper/85">hello from tiny</span>，退出码 0）与 readelf 原文。
            </li>
            <li>
              <span className="text-paper/90">·</span> 教学模拟侧：布局沙盘按{' '}
              <span className="font-mono text-paper/85">MEMORY / SECTIONS / PHDRS / . / ALIGN / NOLOAD</span>{' '}
              的教学子集预测节地址、文件偏移、段合并与权限；与真实 tiny_flat readelf -S -l 逐字段一致（
              <span className="font-mono text-paper/85">
                {comparison.matched} / {comparison.total}
              </span>
              ，含 Section to Segment 映射）。页面不在浏览器里运行 GNU ld。
            </li>
            <li>
              <span className="text-paper/90">·</span> 范围：沙盘不实现完整 GNU ld（垃圾回收、符号版本、异常帧等）；示例包还包含{' '}
              <span className="font-mono text-paper/85">tiny_default / tiny_lma / tiny_merge</span> 与其他脚本、以及{' '}
              <span className="font-mono text-paper/85">link_overflow.ld</span> 失败情景，正文只展开 link_flat.ld，其余可按同样方法用 readelf
              自行对照。内核如何按 <span className="font-mono text-paper/85">PT_LOAD</span> 建立进程内存由第 6 章接手。
            </li>
          </ul>
          <p className="mt-3 border-t border-line/50 pt-2.5 text-[12px] leading-6 text-muted">
            直接回看相关章节：
            <Link
              to="/ch/02?artifact=tiny%2Ftiny_flat"
              data-testid="boundary-ch02-link"
              className="ml-1 font-medium text-code hover:underline"
            >
              第 2 章文件地图 · tiny/tiny_flat →
            </Link>
            <Link to="/ch/04" className="ml-3 font-medium text-code hover:underline">
              第 4 章静态链接 →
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
            <p className="mt-1 break-all">readelf -SW tiny/tiny.o</p>
            <p className="break-all">readelf -SW tiny/tiny_flat</p>
            <p className="break-all">readelf -lW tiny/tiny_flat</p>
            <p className="break-all">objdump -dr -M intel tiny/tiny.o</p>
            <p className="break-all">./tiny/tiny_flat</p>
          </div>
          <div className="mt-3 rounded-xl border border-line/70 bg-ink/60 px-3 py-2.5 text-[11.5px] leading-5 text-muted" data-testid="boundary-runs">
            <p className="font-mono text-[10px] tracking-wider text-paper/85">真实运行结果</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10.5px]">
              <span className="rounded border border-line bg-ink/50 px-1.5 py-0.5 text-paper/85">
                tiny_flat → 退出码 {flat.artifact.run?.exitCode ?? '—'}
              </span>
            </div>
            <p className="mt-1.5">
              stdout：<span className="font-mono text-paper/85">&quot;{flat.artifact.run?.stdout.trim() ?? '—'}&quot;</span>
            </p>
          </div>
          <div className="mt-3 space-y-2 text-[11.5px] leading-5 text-muted" data-testid="boundary-scenarios">
            <details className="rounded-lg border border-line/70 bg-ink/60 px-2.5 py-2">
              <summary className="cursor-pointer select-none font-mono text-[10.5px] text-paper/85">
                示例包里的其他真实构建记录（tiny_merge RWX 警告 / link_overflow 失败）
              </summary>
              {mergeWarning && (
                <div className="mt-2 rounded-lg border border-data/25 bg-data/5 px-2.5 py-1.5">
                  <p className="font-mono text-[10px] text-data">link_merge.ld · RWX 警告</p>
                  <code className="mt-1 block break-all whitespace-pre-wrap font-mono text-[9.5px] text-muted">
                    {mergeWarning}
                  </code>
                </div>
              )}
              {data.overflowScenario && overflow && (
                <div className="mt-2 rounded-lg border border-danger/25 bg-danger/5 px-2.5 py-1.5">
                  <p className="font-mono text-[10px] text-danger">
                    link_overflow.ld · 退出码 {data.overflowScenario.exitCode} · region `{overflow.region}&apos; overflowed by{' '}
                    {overflow.overflowBytes} bytes
                  </p>
                  <code className="mt-1 block break-all whitespace-pre-wrap font-mono text-[9px] text-muted">
                    $ {toSamplePackagePath(data.overflowScenario.command)}
                  </code>
                  <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[9px] leading-4 text-muted">
                    {data.overflowScenario.stderr.trim()}
                  </pre>
                </div>
              )}
            </details>
          </div>
          <p className="mt-3 text-[12px] leading-6 text-muted">
            真实 <span className="font-mono text-paper/85">tiny_flat</span>：.text{' '}
            <span className="font-mono text-paper/85">{fmtAddr(flatText?.addr ?? 0)} / {hexPad(flatText?.size ?? 0)}</span>、.rodata{' '}
            <span className="font-mono text-paper/85">{fmtAddr(flatRodata?.addr ?? 0)} / {hexPad(flatRodata?.size ?? 0)}</span>、.data{' '}
            <span className="font-mono text-paper/85">{fmtAddr(flatData?.addr ?? 0)} / {hexPad(flatData?.size ?? 0)}</span>、.bss{' '}
            <span className="font-mono text-paper/85">{fmtAddr(flatBss?.addr ?? 0)} / {hexPad(flatBss?.size ?? 0)}</span>；共{' '}
            {flatLoads.length} 个 <span className="font-mono text-paper/85">PT_LOAD</span>。同一输入重定位{' '}
            {inputReloc ? tinyRelocationExpression(inputReloc) : 'PC32'} 写入{' '}
            <span className="font-mono text-paper/85">{flatPatch}</span>；RW LOAD filesz{' '}
            <span className="font-mono text-paper/85">{hexPad(flatDataLoad?.filesz ?? 0)}</span> / memsz{' '}
            <span className="font-mono text-paper/85">{hexPad(flatDataLoad?.memsz ?? 0)}</span>。
          </p>
        </article>
      </div>

      <details className="mt-4 rounded-2xl border border-line/80 bg-ink/50 px-4 py-3" data-testid="build-commands">
        <summary className="cursor-pointer text-[12px] font-medium text-paper/90">
          查看真实构建命令（{buildCommands.length} 条：编译 tiny.o + 用 link_flat.ld 链接 tiny_flat）
        </summary>
        <ol className="mt-3 space-y-2">
          {buildCommands.map((command, index) => (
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
          构建在固定 Ubuntu 24.04 容器里完成，命令中的 <span className="font-mono text-paper/80">public/samples/</span>{' '}
          对应示例包根目录；<span className="font-mono text-paper/80">-ffile-prefix-map=&lt;repo&gt;=.</span>{' '}
          用于规范化调试信息中的路径。其他 tiny 变体的命令见示例包 README。
        </p>
      </details>
    </section>
  );
}
