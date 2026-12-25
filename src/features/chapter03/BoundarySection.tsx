import { BookOpen, Info, Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SectionHeading } from '../../components/Feedback';
import type { PipelineData } from './usePipelineData';

export function BoundarySection({ data }: { data: PipelineData }) {
  const commands = data.sample.build.commands;
  const gccVersion = data.manifest.baseline.tools.gcc?.split(' ').slice(-1)[0] ?? '13';

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="数据与边界：真实产物、复现命令与边界"
      data-testid="pipeline-boundary"
    >
      <SectionHeading
        eyebrow="05 · 数据与边界"
        title="真实产物、复现命令与边界"
        description="所有 .i / .s / .o 都来自固定 Ubuntu 24.04 容器里真实 GCC 的构建；浏览器只读取并解析这些文件，不在页面里编译 C，也不重新链接 .o。下面把样本来源、共用 .i 的前提和复验命令一次说清。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GCC {gccVersion} · Ubuntu 24.04
          </span>
        }
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="boundary-caveats">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            读这些产物前需要知道的事实
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            <li>
              <span className="text-paper/90">·</span> 这是独立的编译流水线样本：源码是{' '}
              <span className="font-mono text-paper/85">src/pipeline/pipeline.c</span>，产物在{' '}
              <span className="font-mono text-paper/85">pipeline/</span>；第 10 章“Hello 的一生”的主源码是{' '}
              <span className="font-mono text-paper/85">src/hello/hello.c</span>，编译产物是{' '}
              <span className="font-mono text-paper/85">hello/hello.o</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 页面中的 <span className="font-mono text-paper/85">pipeline.i</span>{' '}
              由 <span className="font-mono text-paper/85">gcc -E -fno-pie</span> 生成一次，<span className="font-mono text-paper/85">-O0</span> 与{' '}
              <span className="font-mono text-paper/85">-O2</span> 共用。严格说真实 <span className="font-mono text-paper/85">-O2</span> 预处理还会定义内置宏{' '}
              <span className="font-mono text-paper/85">__OPTIMIZE__</span>，只是 <span className="font-mono text-paper/85">pipeline.c</span> 没有使用它，所以同一份 .i 足以说明两级优化。
            </li>
            <li>
              <span className="text-paper/90">·</span> <span className="font-mono text-paper/85">.s</span> 与{' '}
              <span className="font-mono text-paper/85">.o</span> 分别由 <span className="font-mono text-paper/85">gcc -S</span> 与{' '}
              <span className="font-mono text-paper/85">gcc -c</span> 从同一份源码直接生成（.o 不是页面上的 .s 再汇编而来）；两者指令顺序与 objdump 一一对应。
            </li>
            <li>
              <span className="text-paper/90">·</span> 编译带了 <span className="font-mono text-paper/85">-g</span>：汇编里的{' '}
              <span className="font-mono text-paper/85">.loc</span>、<span className="font-mono text-paper/85">.cfi</span> 与{' '}
              <span className="font-mono text-paper/85">.debug_*</span> 节记录源码行号与调试信息；默认在 03 四栏中折叠，可用开关查看原始全部汇编。
            </li>
            <li>
              <span className="text-paper/90">·</span> 原始 .i 的 linemarkers 保留构建机路径{' '}
              <span className="font-mono text-paper/85">public/samples/src/pipeline/pipeline.c</span>，对应示例包中的{' '}
              <span className="font-mono text-paper/85">src/pipeline/pipeline.c</span>。
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="boundary-elf">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            生成到了哪一步 & 怎么自己复验
          </p>
          <p className="mt-2 text-[12px] leading-6 text-muted">
            编译与汇编停在 <span className="font-mono text-paper/85">.o</span>（<span className="font-mono text-paper/85">ET_REL</span>）：代码、数据、符号与重定位已经在 ELF 节里，但没有程序头、没有最终地址。在{' '}
            <span className="font-mono text-paper/85">-O0</span> 的 <span className="font-mono text-paper/85">.o</span> 里，<span className="font-mono text-paper/85">global_seed</span> 的 RIP 相对访问与{' '}
            <span className="font-mono text-paper/85">call compute</span> 仍是占位 0，旁边标注的{' '}
            <span className="font-mono text-paper/85">R_X86_64_PC32</span> /{' '}
            <span className="font-mono text-paper/85">R_X86_64_PLT32</span> 会在第 4 章由真实 <span className="font-mono text-paper/85">calc</span> 家族的链接实验逐条演示如何按{' '}
            <span className="font-mono text-paper/85">S + A − P</span> 回填（并不是把这里的 pipeline.o 重新链接）。<span className="font-mono text-paper/85">-O2</span> 中{' '}
            <span className="font-mono text-paper/85">call compute</span> 被内联，只剩两条 <span className="font-mono text-paper/85">global_seed</span> 的{' '}
            <span className="font-mono text-paper/85">PC32</span>，占位规则相同。
          </p>
          <div className="mt-3 rounded-xl border border-line/70 bg-ink/60 px-3 py-2.5 font-mono text-[10.5px] leading-5 text-paper/85">
            <p className="text-muted"># 在示例工程根目录 elf-anim-samples/ 下复验</p>
            <p className="mt-1 break-all">readelf -h -S -s -r pipeline/pipeline_O0.o</p>
            <p className="break-all">objdump -dr -M intel pipeline/pipeline_O0.o</p>
            <p className="break-all">readelf -SW pipeline/pipeline_O2.o</p>
          </div>
          <p className="mt-3 text-[12px] leading-6 text-muted">
            在第 2 章文件地图里也能直接打开这两个目标文件，逐项核对节头、符号、重定位与文件字节：
            <Link
              to={`/ch/02?artifact=${encodeURIComponent(data.objects.O0.artifact.path)}`}
              className="ml-1 font-medium text-data hover:underline"
            >
              打开 pipeline_O0.o →
            </Link>
            <Link
              to={`/ch/02?artifact=${encodeURIComponent(data.objects.O2.artifact.path)}`}
              className="ml-2 font-medium text-data hover:underline"
            >
              pipeline_O2.o →
            </Link>
          </p>
        </article>
      </div>

      <details
        className="mt-4 rounded-2xl border border-line/80 bg-ink/50 px-4 py-3"
        data-testid="build-commands"
      >
        <summary className="cursor-pointer text-[12px] font-medium text-paper/90">
          查看真实构建命令（{commands.length} 条）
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
          <span className="font-mono text-paper/80">-ffile-prefix-map</span> 替换成 <span className="font-mono text-paper/80">.</span>，因此调试信息里不会泄露绝对路径。这些是样本清单中记录的原始命令；页面中的 03 四栏直接读取它们的产物，不运行 gcc。
        </p>
      </details>
    </section>
  );
}
