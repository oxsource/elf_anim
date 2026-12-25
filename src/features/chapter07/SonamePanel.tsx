import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { RealBadge, SectionHeading } from '../../components/Feedback';
import { toSamplePackagePath, type SampleExperiment } from '../../data/samples';
import { summarizeDynamic, type DynamicSummary, type DynElfInput } from './dynModel';
import type { DynArtifactKey, DynData } from './useDynData';

type ScenarioKey = 'normal' | 'rpath' | 'nosoname' | 'badrunpath';

type Scenario = {
  key: ScenarioKey;
  label: string;
  binary: DynArtifactKey;
  library: DynArtifactKey;
  blurb: string;
  verdict: string;
  experiments: string[];
};

const SCENARIOS: Scenario[] = [
  {
    key: 'normal',
    label: '正常：SONAME + RUNPATH',
    binary: 'greet_lazy',
    library: 'libgreet.so.1',
    blurb: 'libgreet.so.1 有 SONAME；greet_lazy 记录 DT_NEEDED=libgreet.so.1、DT_RUNPATH=$ORIGIN。',
    verdict:
      'libgreet.so 开发符号链接只参与“链接”这一瞬间：链接器读取 libgreet.so 指向的 libgreet.so.1，把它的 DT_SONAME 写进 greet_lazy 的 DT_NEEDED。运行时 ld.so 不找 -lgreet，也不找 libgreet.so，而是按 DT_NEEDED=libgreet.so.1 查搜索路径；DT_RUNPATH=$ORIGIN 展开为可执行文件所在目录 greet/，命中相邻的 libgreet.so.1。',
    experiments: ['search_greet_lazy_default_nopreload'],
  },
  {
    key: 'rpath',
    label: 'RPATH（--disable-new-dtags）',
    binary: 'greet_rpath',
    library: 'libgreet.so.1',
    blurb: 'DT_RPATH=$ORIGIN 取代 DT_RUNPATH；DT_BIND_NOW + FLAGS_1 NOW 表达 BIND_NOW。',
    verdict:
      'DT_RPATH 与 DT_RUNPATH 的区别不在“写哪个目录”，而在搜索顺序：RPATH 先于 LD_LIBRARY_PATH，RUNPATH 后于 LD_LIBRARY_PATH。因此 LD_LIBRARY_PATH=alt_good 时 greet_rpath 仍加载 $ORIGIN/libgreet.so.1（版本 12），而同样环境下 greet_lazy 会加载 alt_good（版本 777）——见下方搜索实验。',
    experiments: ['search_greet_rpath_default_nopreload', 'search_greet_rpath_alt_good_nopreload'],
  },
  {
    key: 'nosoname',
    label: '未设置 SONAME',
    binary: 'greet_nosoname',
    library: 'libgreet_nosoname.so',
    blurb: '库没有 DT_SONAME；消费者用 -l:libgreet_nosoname.so 链接。',
    verdict:
      '库没有 DT_SONAME 时，链接器没有“正式名字”可写，只能把链接命令行里的文件名 libgreet_nosoname.so 写进消费者的 DT_NEEDED。运行时 ld.so 按这个完整文件名查找（$ORIGIN + 搜索路径），文件名一旦升级成 .so.1 而 DT_NEEDED 还是 .so，就会找不到。因此共享库通常都会设置 -Wl,-soname。',
    experiments: ['nosoname_run'],
  },
  {
    key: 'badrunpath',
    label: '库不在搜索路径',
    binary: 'greet_badrunpath',
    library: 'libgreet.so.1',
    blurb: 'DT_RUNPATH=$ORIGIN/nowhere：库实际仍在同目录，但 RUNPATH 指不到它。',
    verdict:
      'greet_badrunpath 的 DT_NEEDED=libgreet.so.1，但 DT_RUNPATH 指向不存在的 $ORIGIN/nowhere，系统目录里也没有 libgreet.so.1：ld.so 在进入 main 之前就以 “error while loading shared libraries: libgreet.so.1: cannot open shared object file” 退出（exit 127）。设置 LD_LIBRARY_PATH=. 后，LD_LIBRARY_PATH 在 RUNPATH 之前搜索当前目录，程序正常运行。',
    experiments: ['search_greet_badrunpath_default_nopreload', 'search_greet_badrunpath_dot_nopreload'],
  },
];

function DynamicTagsTable({
  title,
  testId,
  summary,
  highlight,
}: {
  title: string;
  testId: string;
  summary: DynamicSummary;
  highlight: string[];
}) {
  const rows = summary.entries.filter((entry) =>
    ['NEEDED', 'SONAME', 'RUNPATH', 'RPATH', 'FLAGS', 'FLAGS_1', 'BIND_NOW', 'PLTGOT', 'JMPREL'].includes(entry.tagName),
  );
  return (
    <div className="min-w-0" data-testid={testId}>
      <h4 className="text-[12.5px] font-semibold text-paper">{title}</h4>
      <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
        <table className="w-full min-w-[420px] border-collapse text-left font-mono text-[10.5px]">
          <thead className="bg-surface-2/60 text-[9.5px] uppercase tracking-wider text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">d_tag</th>
              <th className="px-3 py-2 font-medium">d_val / 字符串</th>
              <th className="px-3 py-2 font-medium">文件偏移</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((entry, index) => {
              const hit = highlight.includes(entry.tagName);
              return (
                <tr
                  key={`${entry.tagName}-${index}`}
                  className={clsx('border-t border-line/40', hit ? 'bg-dyn/10' : '')}
                >
                  <td className={clsx('px-3 py-1.5', hit ? 'text-dyn' : 'text-muted')}>{entry.tagName}</td>
                  <td className="px-3 py-1.5 text-paper/90">
                    {entry.string !== undefined
                      ? `[${entry.string}]`
                      : entry.tagName === 'FLAGS' || entry.tagName === 'FLAGS_1'
                        ? entry.flagTokens.join(' ') || '0'
                        : entry.tagName === 'BIND_NOW'
                          ? '（无 d_val）'
                          : `0x${(entry.value ?? 0n).toString(16)}`}
                  </td>
                  <td className="px-3 py-1.5 text-muted">0x{entry.fileOffset.toString(16)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ExperimentLine({ experiment, testId }: { experiment?: SampleExperiment; testId: string }) {
  if (!experiment) return null;
  const ok = experiment.exitCode === 0;
  return (
    <div className="rounded-xl border border-line/70 bg-ink/45 p-3" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10px] text-muted">$ {experiment.command}</span>
        <span
          className={clsx(
            'rounded-md border px-1.5 py-0.5 font-mono text-[10px]',
            ok ? 'border-rodata/35 bg-rodata/10 text-rodata' : 'border-danger/35 bg-danger/10 text-danger',
          )}
        >
          exit {experiment.exitCode}
        </span>
      </div>
      {experiment.stdout && (
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-[10.5px] leading-5 text-paper/85">
          {experiment.stdout}
        </pre>
      )}
      {experiment.stderr && (
        <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap font-mono text-[10.5px] leading-5 text-danger">
          {experiment.stderr}
        </pre>
      )}
    </div>
  );
}

function chainTone(kind: 'soname' | 'runpath' | 'needed' | 'neutral'): string {
  if (kind === 'runpath') return 'border-code/45 bg-code/10 text-code';
  if (kind === 'soname') return 'border-dyn/45 bg-dyn/10 text-dyn';
  if (kind === 'needed') return 'border-rodata/45 bg-rodata/10 text-rodata';
  return 'border-line bg-ink/50 text-muted';
}

export function SonamePanel({ data }: { data: DynData }) {
  const [scenarioKey, setScenarioKey] = useState<ScenarioKey>('normal');
  const scenario = SCENARIOS.find((item) => item.key === scenarioKey) ?? SCENARIOS[0];
  const consumerInput: DynElfInput = data.inputs[scenario.binary];
  const libraryInput: DynElfInput = data.inputs[scenario.library];
  const consumerSummary = useMemo(() => summarizeDynamic(consumerInput.elf), [consumerInput]);
  const librarySummary = useMemo(() => summarizeDynamic(libraryInput.elf), [libraryInput]);
  const experiments = useMemo(
    () => new Map(data.experiments.map((item) => [item.id, item])),
    [data.experiments],
  );
  const buildLines = data.sample.build.commands.filter(
    (command) => command.includes('soname') || command.includes('ln -sf') || command.includes('rm public/samples/greet/libgreet.so'),
  );
  const consumerNeeded = consumerSummary.needed;
  const libraryNeeded = librarySummary.needed;

  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="soname-panel" aria-label="SONAME 档案链">
      <SectionHeading
        eyebrow="SONAME archive chain"
        title="SONAME 档案链：构建期命中的符号链接，不等于运行期加载的库"
        description="链接器 -L… -lgreet 找的是开发符号链接 libgreet.so；它读取库里的 DT_SONAME，把 SONAME 写进消费者的 DT_NEEDED。运行期 ld.so 只认 DT_NEEDED 字符串。"
        right={<RealBadge>真实产物 · readelf -d / ELF 字节 / 真实运行</RealBadge>}
      />

      {/* Build-time chain */}
      <div className="mt-4 rounded-2xl border border-line/70 bg-ink/45 p-4" data-testid="soname-build-chain">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">构建期（link time）</p>
        <div className="mt-3 grid gap-2 lg:grid-cols-[1fr_auto_1.05fr_auto_1fr] lg:items-stretch">
          <div className="rounded-xl border border-dyn/35 bg-dyn/5 p-3">
            <p className="font-mono text-[11px] text-dyn">① 生成共享库</p>
            <p className="mt-1.5 text-[12px] leading-5 text-paper/90">
              <span className="font-mono">gcc -shared -fPIC libgreet.c</span>
              <br />
              <span className="font-mono text-[10.5px] text-muted">-Wl,-soname,libgreet.so.1 --version-script=greet.map</span>
            </p>
            <p className="mt-1.5 text-[11px] leading-5 text-muted">
              写入 <span className="font-mono text-dyn">DT_SONAME=libgreet.so.1</span>；版本脚本导出 GREET_1.0。
            </p>
          </div>
          <div className="hidden items-center justify-center font-mono text-muted lg:flex">→</div>
          <div className="rounded-xl border border-rodata/35 bg-rodata/5 p-3">
            <p className="font-mono text-[11px] text-rodata">② 开发符号链接（临时）</p>
            <p className="mt-1.5 font-mono text-[11px] leading-5 text-paper/90">
              ln -sf libgreet.so.1 libgreet.so
            </p>
            <p className="mt-1.5 text-[11px] leading-5 text-muted">
              <span className="font-mono">-lgreet</span> 按惯例查找 <span className="font-mono">libgreet.so</span>。它只是构建期“档案入口”，构建结束即删除（build.mjs 里确有 ln 与 rm 两条命令）。
            </p>
          </div>
          <div className="hidden items-center justify-center font-mono text-muted lg:flex">→</div>
          <div className="rounded-xl border border-code/35 bg-code/5 p-3">
            <p className="font-mono text-[11px] text-code">③ 链接消费者</p>
            <p className="mt-1.5 text-[12px] leading-5 text-paper/90">
              <span className="font-mono">gcc greet.c -L… -lgreet</span>
            </p>
            <p className="mt-1.5 text-[11px] leading-5 text-muted">
              链接器打开 libgreet.so，读到 SONAME，于是把{' '}
              <span className="font-mono text-code">DT_NEEDED=libgreet.so.1</span> 写入 greet_lazy，而不是 “-lgreet” 或 “libgreet.so”。
            </p>
          </div>
        </div>
        <details className="mt-3 rounded-xl border border-line/60 bg-surface/60 px-3 py-2">
          <summary className="cursor-pointer font-mono text-[10.5px] text-muted">
            manifest 中记录的真实构建命令（SONAME / 符号链接 / 清理）
          </summary>
          <pre className="mt-2 overflow-x-auto font-mono text-[10px] leading-5 text-paper/80">
            {buildLines.map(toSamplePackagePath).join('\n')}
          </pre>
        </details>
        <p className="mt-3 text-[11.5px] leading-5 text-muted">
          <span className="font-mono text-paper/85">-lgreet</span> 是“按惯例查找”：链接器依次尝试 <span className="font-mono">libgreet.so</span>（开发符号链接）与归档等；
          <span className="font-mono text-paper/85">-l:libgreet.so.1</span> 带冒号时按精确文件名查找，不做 lib 前缀与 .so/.a 后缀展开；样本里的{' '}
          <span className="font-mono">greet_nosoname</span> 就用 <span className="font-mono">-l:libgreet_nosoname.so</span> 链接无 SONAME 的库。无论哪种写法，只要被链接的库设有{' '}
          <span className="font-mono">DT_SONAME</span>，写入消费者的 DT_NEEDED 就是 SONAME；没有 SONAME 时才退化为命令行上的文件名。
        </p>
      </div>

      {/* Scenario tabs */}
      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label="SONAME 情景">
        {SCENARIOS.map((item) => {
          const active = item.key === scenarioKey;
          return (
            <button
              key={item.key}
              type="button"
              data-testid={`soname-scenario-${item.key}`}
              aria-pressed={active}
              onClick={() => setScenarioKey(item.key)}
              className={clsx(
                'rounded-xl border px-3 py-2.5 text-left transition-colors',
                active ? 'border-dyn/55 bg-dyn/10' : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
              )}
            >
              <span className={clsx('block text-[12px] font-semibold', active ? 'text-dyn' : 'text-paper')}>
                {item.label}
              </span>
              <span className="mt-1 block text-[11px] leading-4 text-muted">{item.blurb}</span>
            </button>
          );
        })}
      </div>

      {/* Runtime chain */}
      <div className="mt-4 rounded-2xl border border-line/70 bg-ink/45 p-4" data-testid="soname-chain">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">运行期（load time）· ld.so 看到的链</p>
        <div className="mt-3 flex flex-wrap items-stretch gap-2">
          <div className="min-w-[190px] flex-1 rounded-xl border border-code/35 bg-code/5 p-3">
            <p className="font-mono text-[10px] text-muted">可执行文件</p>
            <p className="mt-0.5 font-mono text-[12.5px] font-semibold text-paper">{scenario.binary}</p>
            <div className="mt-2 space-y-1 font-mono text-[10.5px]">
              {consumerNeeded.map((name, index) => (
                <div key={name} className={clsx('rounded-md border px-2 py-1', chainTone(index === 0 ? 'needed' : 'neutral'))}>
                  DT_NEEDED [{index}] = {name}
                </div>
              ))}
              {(consumerSummary.runpath || consumerSummary.rpath) && (
                <div className={clsx('rounded-md border px-2 py-1', chainTone('runpath'))}>
                  {consumerSummary.runpath ? 'DT_RUNPATH' : 'DT_RPATH'} ={' '}
                  {consumerSummary.runpath ?? consumerSummary.rpath}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center px-1 font-mono text-lg text-muted">→</div>
          <div className="min-w-[210px] flex-1 rounded-xl border border-dyn/35 bg-dyn/5 p-3">
            <p className="font-mono text-[10px] text-muted">DT_NEEDED[0] 指向的库文件</p>
            <p className="mt-0.5 font-mono text-[12.5px] font-semibold text-paper">{scenario.library}</p>
            <div className="mt-2 space-y-1 font-mono text-[10.5px]">
              <div className={clsx('rounded-md border px-2 py-1', chainTone('soname'))}>
                DT_SONAME = {librarySummary.soname ?? '（未设置）'}
              </div>
              {libraryNeeded.map((name) => (
                <div key={name} className="rounded-md border border-line bg-ink/50 px-2 py-1 text-muted">
                  DT_NEEDED = {name}
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center px-1 font-mono text-lg text-muted">→</div>
          <div className="min-w-[150px] flex-1 rounded-xl border border-line/70 bg-surface/60 p-3">
            <p className="font-mono text-[10px] text-muted">递归依赖</p>
            <p className="mt-0.5 font-mono text-[12.5px] font-semibold text-paper">{libraryNeeded[0] ?? '—'}</p>
            <p className="mt-2 text-[11px] leading-5 text-muted">
              libc 自身还依赖 ld-linux-x86-64.so.2；这里只展开 libgreet 这一层。
            </p>
          </div>
        </div>
        <p className="mt-3 text-[12.5px] leading-6 text-paper/90" data-testid="soname-verdict">
          {scenario.verdict}
        </p>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <DynamicTagsTable
          title={`消费者 ${scenario.binary} 的动态段（真实解析）`}
          testId="soname-consumer-tags"
          summary={consumerSummary}
          highlight={['NEEDED', 'RUNPATH', 'RPATH']}
        />
        <DynamicTagsTable
          title={`库 ${scenario.library} 的动态段（真实解析）`}
          testId="soname-library-tags"
          summary={librarySummary}
          highlight={['SONAME', 'NEEDED']}
        />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {scenario.experiments.map((id) => (
          <ExperimentLine key={id} experiment={experiments.get(id)} testId={`soname-exp-${id}`} />
        ))}
      </div>
      <details className="mt-3 rounded-xl border border-line/70 bg-ink/40 px-3 py-2">
        <summary className="cursor-pointer text-[12px] font-medium text-paper">
          真实 readelf -dW 原文摘录（{scenario.binary} 与 {scenario.library}）
        </summary>
        <div className="mt-2 grid gap-3 lg:grid-cols-2">
          <pre className="max-h-72 overflow-auto rounded-lg bg-surface p-3 font-mono text-[10px] leading-5 text-paper/85">
            {data.artifacts[scenario.binary].readelf?.dynamic ?? '（无 dynamic）'}
          </pre>
          <pre className="max-h-72 overflow-auto rounded-lg bg-surface p-3 font-mono text-[10px] leading-5 text-paper/85">
            {data.artifacts[scenario.library].readelf?.dynamic ?? '（无 dynamic）'}
          </pre>
        </div>
      </details>
      {consumerNeeded.length > 1 && (
        <p className="mt-2 text-[11px] leading-5 text-muted">
          {consumerNeeded[0]} 由上面的场景解释；{consumerNeeded.slice(1).join('、')} 由 glibc 默认搜索路径（ld.so.cache
          与系统目录）解析，{libraryNeeded[0] ?? 'libc.so.6'} 同理。
        </p>
      )}
    </section>
  );
}
