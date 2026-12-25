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
  realLoadForSection,
  realLoadSegments,
  tinyTextPatchHex,
  findTinyTextRelocation,
} from './tinyFacts';
import type { TinyPresetId, TinyScriptData } from './useTinyScriptData';

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

export function BoundarySection({ data }: { data: TinyScriptData }) {
  const flat = data.reals.flat;
  const lma = data.reals.lma;
  const merge = data.reals.merge;
  const defaultReal = data.reals.default;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const lmaData = findRealSection(lma.facts, '.data');
  const lmaDataLoad = realLoadForSection(lma.facts, '.data');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const mergePatch = inputReloc ? tinyTextPatchHex(merge, Number(inputReloc.offset)) : '—';
  const overflow = data.overflowScenario ? parseLdOverflow(data.overflowScenario.stderr) : null;
  const mergeWarning = merge.artifact.linkWarnings?.[0];

  const presets: TinyPresetId[] = ['default', 'flat', 'lma', 'merge'];
  const checks = presets.map((preset) => {
    const real = data.reals[preset];
    const comparison = compareSimulationWithReal(simulateLayout(PRESETS[preset], data.input), real.facts);
    return { preset, artifact: real.artifact, comparison };
  });
  const checkLabel = checks
    .map((entry) => `${entry.preset} ${entry.comparison.matched} / ${entry.comparison.total}`)
    .join(' · ');

  const runResults = [
    ['tiny_default', defaultReal.artifact.run?.exitCode],
    ['tiny_flat', flat.artifact.run?.exitCode],
    ['tiny_merge', merge.artifact.run?.exitCode],
  ] as const;

  const buildCommands = [
    ...data.sample.build.commands,
    ...(data.overflowScenario ? [data.overflowScenario.command] : []),
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="数据与边界：真实产物、教学模拟与复验命令"
      data-testid="layout-boundary"
    >
      <SectionHeading
        eyebrow="05 · 数据与边界"
        title="真实产物、教学模拟与复验命令"
        description="tiny.o、四个真实产物、四个脚本文件、运行输出、ld 警告与溢出诊断都来自固定 Ubuntu 24.04 容器里的真实构建；布局沙盘按 MEMORY / SECTIONS / PHDRS / AT> 的教学子集预测，并逐字段与真实 readelf -S -l 对照。下面把来源、边界和复验方式一次说清。"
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
              <span className="text-paper/90">·</span> 这是独立的 <span className="font-mono text-paper/85">tiny</span> 家族样本：源码{' '}
              <span className="font-mono text-paper/85">src/tiny/tiny.S</span> → 目标文件{' '}
              <span className="font-mono text-paper/85">tiny/tiny.o</span> → 真实输出{' '}
              <span className="font-mono text-paper/85">tiny_default</span> /{' '}
              <span className="font-mono text-paper/85">tiny_flat</span> /{' '}
              <span className="font-mono text-paper/85">tiny_lma</span> /{' '}
              <span className="font-mono text-paper/85">tiny_merge</span>，脚本是{' '}
              <span className="font-mono text-paper/85">src/tiny/link_*.ld</span>；失败情景{' '}
              <span className="font-mono text-paper/85">link_overflow.ld</span> 不产生输出文件。它不是第 4 章的{' '}
              <span className="font-mono text-paper/85">calc</span>，也不重新链接{' '}
              <span className="font-mono text-paper/85">calc</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 真实产物侧：输入 <span className="font-mono text-paper/85">tiny.o</span> 的节与重定位、
              四个产物的节头 / 程序头 / 符号表、三个可运行文件的真实输出（
              <span className="font-mono text-paper/85">hello from tiny</span>，退出码 0）、
              <span className="font-mono text-paper/85">link_merge.ld</span> 的真实 RWX 警告，以及{' '}
              <span className="font-mono text-paper/85">link_overflow.ld</span> 的真实 ld stderr（退出码{' '}
              {data.overflowScenario?.exitCode ?? 1}）。
            </li>
            <li>
              <span className="text-paper/90">·</span> 教学模拟侧：布局沙盘按 MEMORY / SECTIONS / PHDRS / AT&gt;
              的教学子集预测输出节地址、文件偏移、段合并与区域溢出；四个预设分别与真实 readelf -S -l 逐字段一致（
              <span className="font-mono text-paper/85">{checkLabel}</span>，含 Section to Segment 映射）。自定义开关结果仅作预测，
              不会在浏览器里调用 GNU ld。
            </li>
            <li>
              <span className="text-paper/90">·</span> 默认脚本卡片里的脚本片段是 GNU ld 内置脚本的参考节选（结构示意），不是完整脚本原文；
              真实脚本文件是 <span className="font-mono text-paper/85">link_flat.ld</span> /{' '}
              <span className="font-mono text-paper/85">link_lma.ld</span> /{' '}
              <span className="font-mono text-paper/85">link_merge.ld</span> /{' '}
              <span className="font-mono text-paper/85">link_overflow.ld</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 范围：沙盘不实现完整 GNU ld（复杂节合并、垃圾回收、符号版本、异常帧等）；
              <span className="font-mono text-paper/85">tiny_lma</span> 仅用于观察 VMA / LMA 分离，不在 Linux 上运行，Linux
              装载器按 <span className="font-mono text-paper/85">p_vaddr</span> / <span className="font-mono text-paper/85">p_offset</span>{' '}
              映射。脚本如何决定地址与段在本章收束，内核如何按 <span className="font-mono text-paper/85">PT_LOAD</span> 建立进程内存由第 6 章用 <span className="font-mono text-paper/85">tiny_flat</span> / <span className="font-mono text-paper/85">tiny_merge</span> 等样本接手。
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
            <p className="mt-1 break-all">readelf -SW tiny/tiny_flat</p>
            <p className="break-all">readelf -lW tiny/tiny_flat</p>
            <p className="break-all">readelf -lW tiny/tiny_default</p>
            <p className="break-all">readelf -lW tiny/tiny_lma</p>
            <p className="break-all">readelf -lW tiny/tiny_merge</p>
            <p className="break-all">readelf -SW tiny/tiny.o</p>
            <p className="break-all">objdump -dr -M intel tiny/tiny.o</p>
            <p className="break-all">./tiny/tiny_flat</p>
          </div>
          <div className="mt-3 rounded-xl border border-line/70 bg-ink/60 px-3 py-2.5 text-[11.5px] leading-5 text-muted" data-testid="boundary-runs">
            <p className="font-mono text-[10px] tracking-wider text-paper/85">真实运行结果</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10.5px]">
              {runResults.map(([name, code]) => (
                <span key={name} className="rounded border border-line bg-ink/50 px-1.5 py-0.5 text-paper/85">
                  {name} → 退出码 {code}
                </span>
              ))}
            </div>
            <p className="mt-1.5">
              三个可运行产物都输出 <span className="font-mono text-paper/85">hello from tiny</span>；
              <span className="font-mono text-paper/85">tiny_lma</span> 只用于布局观察，不在 Linux 上运行（没有运行记录）。
            </p>
          </div>
          <div className="mt-3 space-y-2 text-[11.5px] leading-5 text-muted" data-testid="boundary-scenarios">
            <p className="font-mono text-[10px] tracking-wider text-paper/85">真实 ld 诊断（构建时记录）</p>
            {mergeWarning && (
              <div className="rounded-lg border border-data/25 bg-data/5 px-2.5 py-2">
                <p className="font-mono text-[10.5px] text-data">link_merge.ld · RWX 警告</p>
                <code className="mt-1 block break-all whitespace-pre-wrap font-mono text-[9.5px] text-muted">
                  {mergeWarning}
                </code>
              </div>
            )}
            {data.overflowScenario && overflow && (
              <div className="rounded-lg border border-danger/25 bg-danger/5 px-2.5 py-2">
                <p className="font-mono text-[10.5px] text-danger">
                  link_overflow.ld · 退出码 {data.overflowScenario.exitCode} · region `{overflow.region}&apos; overflowed by{' '}
                  {overflow.overflowBytes} bytes
                </p>
                <code className="mt-1 block break-all whitespace-pre-wrap font-mono text-[9.5px] text-muted">
                  $ {toSamplePackagePath(data.overflowScenario.command)}
                </code>
                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[9.5px] leading-4 text-muted">
                  {data.overflowScenario.stderr.trim()}
                </pre>
              </div>
            )}
          </div>
          <p className="mt-3 text-[12px] leading-6 text-muted">
            真实 <span className="font-mono text-paper/85">tiny_flat</span>：.text{' '}
            <span className="font-mono text-paper/85">{fmtAddr(flatText?.addr ?? 0)} / {hexPad(flatText?.size ?? 0)}</span>、.rodata{' '}
            <span className="font-mono text-paper/85">{fmtAddr(flatRodata?.addr ?? 0)} / {hexPad(flatRodata?.size ?? 0)}</span>、.data{' '}
            <span className="font-mono text-paper/85">{fmtAddr(flatData?.addr ?? 0)} / {hexPad(flatData?.size ?? 0)}</span>、.bss{' '}
            <span className="font-mono text-paper/85">{fmtAddr(flatBss?.addr ?? 0)} / {hexPad(flatBss?.size ?? 0)}</span>；共{' '}
            {flatLoads.length} 个 <span className="font-mono text-paper/85">PT_LOAD</span>。同一输入重定位在 tiny_flat 写入{' '}
            <span className="font-mono text-paper/85">{flatPatch}</span>，在 tiny_merge 写入{' '}
            <span className="font-mono text-paper/85">{mergePatch}</span>；tiny_lma 的 .data VMA{' '}
            <span className="font-mono text-paper/85">{fmtAddr(lmaData?.addr ?? 0)}</span> / LMA{' '}
            <span className="font-mono text-paper/85">{fmtAddr(lmaDataLoad?.paddr ?? 0)}</span>。
          </p>
        </article>
      </div>

      <details className="mt-4 rounded-2xl border border-line/80 bg-ink/50 px-4 py-3" data-testid="build-commands">
        <summary className="cursor-pointer text-[12px] font-medium text-paper/90">
          查看真实构建命令（{buildCommands.length} 条，含失败情景）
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
          对应示例包根目录；<span className="font-mono text-paper/80">-ffile-prefix-map=&lt;repo&gt;=.</span> 用于规范化调试信息中的路径。
          第 1 条生成真实 <span className="font-mono text-paper/80">tiny.o</span>，第 2–5 条分别用默认脚本与 link_flat /
          link_lma / link_merge 链接，最后一条是失败情景 link_overflow.ld（不产生输出文件）。
        </p>
      </details>
    </section>
  );
}
