import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, Link2, ShieldCheck, Terminal } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { toSamplePackagePath } from '../../data/samples';
import {
  dynVersionRows,
  evaluateVersionMatch,
  exportedVersionNodes,
  requiredVersionsFor,
  versionDefs,
  versionNeeds,
} from './dynModel';
import type { GreetPltFlow } from './greetModel';
import type { DynData } from './useDynData';

const fmt = (value: number | bigint) => hexPad(value);

function ChainArrow() {
  return (
    <div className="flex items-center justify-center py-0.5" aria-hidden="true">
      <ArrowRight className="hidden h-4 w-4 text-muted xl:block" />
      <ArrowDown className="h-4 w-4 text-muted xl:hidden" />
    </div>
  );
}

type SearchState = 'hit' | 'skip';

function SearchRow({
  id,
  label,
  detail,
  state,
  note,
  reference,
}: {
  id: string;
  label: string;
  detail: string;
  state: SearchState;
  note: string;
  reference?: boolean;
}) {
  const hit = state === 'hit';
  return (
    <div
      data-testid={`search-step-${id}`}
      className={`rounded-xl border px-3 py-2 ${
        hit ? 'border-rodata/45 bg-rodata/10' : 'border-line/60 bg-ink/45'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`font-mono text-[11px] ${hit ? 'text-rodata' : 'text-muted'}`}>
          {label}
        </span>
        <span className="font-mono text-[9.5px] text-muted">
          {hit ? '当前命中' : '跳过'}
          {reference ? ' · 参考实现' : ''}
        </span>
      </div>
      <p className="mt-0.5 break-words font-mono text-[10px] leading-4 text-paper/85">{detail}</p>
      <p className="mt-0.5 break-words text-[11px] leading-5 text-muted">{note}</p>
    </div>
  );
}

export function NeededVersionSection({ data, flow }: { data: DynData; flow: GreetPltFlow }) {
  const consumer = flow.consumer;
  const library = flow.library;
  const needs = versionNeeds(consumer.elf);
  const defs = versionDefs(library.elf);
  const required = requiredVersionsFor(consumer.elf, 'libgreet.so.1');
  const exportedNodes = exportedVersionNodes(library.elf);
  const match = evaluateVersionMatch(required, library.elf);
  const versionRows = dynVersionRows(consumer.elf).filter(
    (row) => row.kindLabel === 'verneed' || row.kindLabel === 'verdef',
  );
  const greetExport = flow.libraryExports.greet;
  const versionExport = flow.libraryExports.greet_version;
  const libNeeds = versionNeeds(library.elf);
  const libraryName = flow.libraryDynamic.soname ?? library.artifact.id;
  const libraryFirstNeeded = flow.libraryDynamic.needed[0] ?? 'libc.so.6';
  const consumerRunpath = flow.dynamic.runpath;
  const runStdout = data.run.stdout.trim();
  const buildLines = data.buildCommands.map(toSamplePackagePath);
  const ldDebug = data.ldDebugExcerpt.replaceAll('public/samples/', '').trim();
  const grepDir = library.artifact.path.split('/').slice(0, -1).join('/');
  const matchOk = match.status === 'match';

  return (
    <section
      className="panel overflow-hidden p-5 sm:p-6"
      data-testid="soname-version-panel"
      aria-label="SONAME 链与符号版本"
    >
      <SectionHeading
        eyebrow="03 · SONAME & versions"
        title="DT_NEEDED"
        description="构建期 SONAME 决定写进 consumer 的 DT_NEEDED 字符串；运行期 DT_RUNPATH 决定去哪里找它；找到后 VERNEED 与 VERDEF 核对版本。下面三条链都围绕同一组真实样本 greet_lazy + libgreet.so.1。"
        right={
          <>
            <RealBadge>真实产物 · DT_NEEDED / SONAME / RUNPATH / VERNEED / VERDEF</RealBadge>
            <DemoBadge>参考实现 · 搜索顺序 / 默认目录 / 版本检查流程</DemoBadge>
          </>
        }
      />

      <div
        className="mt-4 rounded-2xl border border-line/70 bg-ink/45 p-3.5"
        data-testid="soname-build-chain"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
            构建期（link time）· SONAME 写进 DT_NEEDED
          </p>
          <span className="mono-chip">libgreet.so.1 ← -lgreet ← greet_lazy</span>
        </div>
        <div className="mt-3 grid gap-2 xl:grid-cols-[minmax(0,1fr)_24px_minmax(0,1fr)_24px_minmax(0,1fr)] xl:items-stretch">
          <article className="min-w-0 rounded-xl border border-dyn/35 bg-dyn/5 p-3">
            <p className="font-mono text-[10.5px] font-semibold text-dyn">
              ① 生成共享库 libgreet.so.1
            </p>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/90">
              关键选项：gcc -shared -fPIC -Wl,-soname,{libraryName} libgreet.c
            </p>
            <p className="mt-1.5 break-words text-[11px] leading-5 text-muted">
              ELF 的 .dynamic 写入{' '}
              <span className="font-mono text-dyn">DT_SONAME = {libraryName}</span>
              ；版本脚本只导出 GREET_1.0 的 greet / greet_version。
            </p>
          </article>
          <ChainArrow />
          <article className="min-w-0 rounded-xl border border-code/35 bg-code/5 p-3">
            <p className="font-mono text-[10.5px] font-semibold text-code">
              ② 开发符号链接（链接期）
            </p>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/90">
              ln -sf {libraryName} {libraryName.replace(/\.so\.1$/, '.so')}
            </p>
            <p className="mt-1.5 break-words text-[11px] leading-5 text-muted">
              <span className="font-mono">-lgreet</span> 按惯例查找{' '}
              <span className="font-mono">libgreet.so</span>。它只是链接器读取 SONAME
              与符号的入口；链接完成后清理，运行期不靠它。
            </p>
          </article>
          <ChainArrow />
          <article className="min-w-0 rounded-xl border border-rodata/35 bg-rodata/5 p-3">
            <p className="font-mono text-[10.5px] font-semibold text-rodata">
              ③ 链接 consumer greet_lazy
            </p>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/90">
              关键选项：gcc -fPIE -pie greet.c -L{grepDir} -lgreet -o greet_lazy
            </p>
            <p className="mt-1.5 break-words text-[11px] leading-5 text-muted">
              链接器读取库的 <span className="font-mono text-dyn">DT_SONAME</span>，把{' '}
              <span className="font-mono text-rodata">
                DT_NEEDED[0] = {flow.dynamic.needed[0] ?? '—'}
              </span>{' '}
              写进 consumer；
              <span className="font-mono text-rodata">
                DT_NEEDED[1] = {flow.dynamic.needed[1] ?? '—'}
              </span>{' '}
              是第二个依赖。
            </p>
          </article>
        </div>
        <p className="mt-3 text-[11px] leading-5 text-muted">
          <span className="font-mono text-paper/85">-lgreet</span> 会展开为 libgreet.so 等候选；没有
          DT_SONAME 的库才会让链接器退回到命令行文件名。这里设置 SONAME 后，运行期 ld.so 只认
          consumer 的 DT_NEEDED 字符串，不读取构建期符号链接。
        </p>
        <details className="mt-2 rounded-xl border border-line/60 bg-surface/60 px-3 py-2">
          <summary className="cursor-pointer font-mono text-[10.5px] text-muted">
            真实构建命令（{buildLines.length} 条，来自 greet 样本）
          </summary>
          <ol className="mt-2 space-y-1">
            {buildLines.map((command, index) => (
              <li
                key={command}
                className="flex gap-2 rounded-lg border border-line/60 bg-ink/60 px-2.5 py-1.5 font-mono text-[10px] leading-5 text-paper/85"
              >
                <span className="shrink-0 select-none text-muted">{index + 1}.</span>
                <code className="min-w-0 break-all whitespace-pre-wrap">{command}</code>
              </li>
            ))}
          </ol>
        </details>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div
          className="min-w-0 rounded-2xl border border-line/70 bg-ink/45 p-3.5"
          data-testid="soname-runtime-chain"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              <Link2 className="h-3.5 w-3.5 text-code" aria-hidden="true" />
              运行期（load time）· 搜索路径
            </p>
            <span className="mono-chip">DT_NEEDED[0] → {libraryName}</span>
          </div>
          <p className="mt-2 break-words text-[11.5px] leading-5 text-muted">
            <span className="font-mono text-paper/85">greet_lazy</span> 的{' '}
            <span className="font-mono text-code">DT_RUNPATH = {consumerRunpath ?? '（无）'}</span>{' '}
            展开为可执行文件目录 <span className="font-mono">{grepDir}/</span>，在那里找到{' '}
            <span className="font-mono">{library.artifact.path}</span>；库的 SONAME 正好是{' '}
            <span className="font-mono text-dyn">{libraryName}</span>。
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
            <span className="rounded-md border border-line/60 bg-ink/60 px-2 py-1 text-paper/85">
              PT_INTERP {flow.interp ?? '—'}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            <span className="rounded-md border border-code/35 bg-code/10 px-2 py-1 text-code">
              DT_RUNPATH {consumerRunpath ?? '—'}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            <span className="rounded-md border border-dyn/35 bg-dyn/10 px-2 py-1 text-dyn">
              {library.artifact.path}
            </span>
          </div>

          <div className="mt-3 space-y-1.5">
            <SearchRow
              id="preload"
              label="LD_PRELOAD"
              detail="未设置"
              state="skip"
              note="当前真实运行没有抢占库；若设置会先进入全局符号作用域（参考实现）。"
            />
            <SearchRow
              id="rpath"
              label="DT_RPATH"
              detail="不存在（DT_RUNPATH 存在）"
              state="skip"
              note="DT_RPATH 与 DT_RUNPATH 的搜索次序不同：本样本只写 DT_RUNPATH。"
            />
            <SearchRow
              id="ldpath"
              label="LD_LIBRARY_PATH"
              detail="未设置"
              state="skip"
              note="未设置环境变量时直接进入 DT_RUNPATH。"
            />
            <SearchRow
              id="runpath"
              label="DT_RUNPATH"
              detail={`${consumerRunpath ?? '$ORIGIN'} → ${library.artifact.path}`}
              state="hit"
              note="在当前真实运行中命中相邻目录的 libgreet.so.1；无需继续搜索缓存或默认目录。"
            />
            <SearchRow
              id="cache"
              label="ld.so.cache / 默认目录"
              detail="/lib/x86_64-linux-gnu、/usr/lib/x86_64-linux-gnu 等"
              state="skip"
              note="前面已命中，不再搜索；缓存与目录内容随发行版变化。"
              reference
            />
          </div>

          <div
            className="mt-3 rounded-xl border border-line/60 bg-ink/60 p-3"
            data-testid="search-run"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] text-muted">$ {data.run.command}</span>
              <span className="rounded-md border border-rodata/35 bg-rodata/10 px-1.5 py-0.5 font-mono text-[10px] text-rodata">
                exit {data.run.exitCode}
              </span>
            </div>
            <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-paper/85">
              {runStdout || '（无 stdout）'}
            </pre>
            {data.run.stderr && (
              <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[10px] leading-5 text-danger">
                {data.run.stderr}
              </pre>
            )}
          </div>

          <details
            className="mt-3 rounded-xl border border-line/70 bg-ink/40 px-3 py-2"
            data-testid="ld-debug-details"
          >
            <summary className="cursor-pointer text-[11.5px] font-medium text-paper">
              LD_DEBUG=bindings ./greet_lazy ELF · 真实节选
            </summary>
            <pre
              data-testid="ld-debug-excerpt"
              className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-ink/65 p-3 font-mono text-[9.5px] leading-5 text-rodata"
            >
              {ldDebug}
            </pre>
            <p className="mt-1.5 text-[10.5px] leading-5 text-muted">
              节选去掉 PID 前缀与仓库路径；可以看到 greet_lazy 对 libgreet.so.1 的 greet /
              greet_version 与 libc.so.6 的 printf 绑定。
            </p>
          </details>
        </div>

        <div
          className="min-w-0 rounded-2xl border border-line/70 bg-ink/45 p-3.5"
          data-testid="version-match"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-rodata" aria-hidden="true" />
              运行期 · VERNEED 与 VERDEF 核对
            </p>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                matchOk
                  ? 'border-rodata/40 bg-rodata/10 text-rodata'
                  : 'border-danger/40 bg-danger/10 text-danger'
              }`}
              data-testid="version-verdict"
              data-status={match.status}
            >
              {matchOk
                ? '版本匹配：加载成功'
                : match.status === 'unversioned'
                  ? '无版本信息'
                  : '版本不匹配'}
            </span>
          </div>

          <div className="mt-3 space-y-2">
            <article className="rounded-xl border border-dyn/35 bg-dyn/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[11px] font-semibold text-dyn">
                  greet_lazy · .gnu.version_r（VERNEED）
                </p>
                <span className="mono-chip">VERNEEDNUM {needs.length}</span>
              </div>
              <div className="mt-2 space-y-1.5">
                {needs.map((need) => (
                  <div key={need.file} className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] text-paper/85">{need.file}</span>
                    {need.versions.map((version) => (
                      <span
                        key={version}
                        className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${
                          need.file === 'libgreet.so.1'
                            ? 'border-dyn/45 bg-dyn/10 text-dyn'
                            : 'border-line bg-surface/60 text-muted'
                        }`}
                      >
                        {version}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </article>

            <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-line/60 bg-ink/60 px-3 py-2 font-mono text-[10px]">
              <span className="text-dyn">require {required.join(', ') || '—'}</span>
              <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              <span className="text-rodata">export {exportedNodes.join(', ') || '—'}</span>
              <span className="text-muted">→ {matchOk ? '匹配' : '检查失败'}</span>
            </div>

            <article className="rounded-xl border border-rodata/35 bg-rodata/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[11px] font-semibold text-rodata">
                  libgreet.so.1 · .gnu.version_d（VERDEF）
                </p>
                <span className="mono-chip">VERDEFNUM {defs.length}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {defs.flatMap((def) =>
                  def.names.map((name) => (
                    <span
                      key={`${def.index}-${name}`}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${
                        def.isBase
                          ? 'border-line bg-surface/60 text-muted'
                          : 'border-rodata/40 bg-rodata/10 text-rodata'
                      }`}
                    >
                      {name}
                      {def.isBase ? '（base）' : ''}
                    </span>
                  )),
                )}
              </div>
              <p className="mt-2 break-words font-mono text-[10px] leading-4 text-paper/85">
                {greetExport
                  ? `greet@@GREET_1.0 @ ${fmt(greetExport.valueOffset)} · ${greetExport.size} B`
                  : 'greet'}
                {' · '}
                {versionExport
                  ? `greet_version@@GREET_1.0 @ ${fmt(versionExport.valueOffset)} · ${versionExport.size} B`
                  : 'greet_version'}
              </p>
              <p className="mt-1 text-[10.5px] leading-5 text-muted">
                库里还声明 DT_NEEDED = {libNeeds.length > 0 ? libNeeds[0].file : libraryFirstNeeded}
                {libNeeds.length > 0 ? `（需要 ${libNeeds[0].versions.join(' / ')}）` : ''}
                ，由 glibc 的版本节点满足；本章只展开 libgreet.so.1 这一层。
              </p>
            </article>

            <p className="break-words text-[11.5px] leading-5 text-paper/85">
              {matchOk
                ? `greet_lazy 需要 GREET_1.0；libgreet.so.1 的 VERDEF 提供 GREET_1.0，ld.so 在进入 main 前把 greet 与 greet_version 的引用绑定到该库（参考实现）。`
                : `VERDEF 没有提供 GREET_1.0；真实 ld.so 会在进入 main 前报版本缺失并退出。`}
            </p>
          </div>

          <div className="mt-3 border-t border-line/50 pt-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
              greet_lazy 的 .gnu.version（与 .dynsym 逐项对应）
            </p>
            <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
              {versionRows.map((row) => (
                <div
                  key={row.index}
                  data-testid={`version-row-${row.index}`}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-lg border border-line/55 bg-ink/50 px-2.5 py-1.5 font-mono text-[9.5px] leading-4"
                >
                  <span className="break-all text-paper/90">
                    {row.displayName || `sym#${row.index}`}
                  </span>
                  <span className="text-dyn">{row.versionName}</span>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[10.5px] leading-5 text-muted">
              `.gnu.version` 的 16 位值低 15 位指向版本节点，最高位是 hidden
              位；这里只列出带版本需求的 import 行，其余符号为 *local* / *global*。
            </p>
          </div>

          <details
            className="mt-3 rounded-xl border border-line/70 bg-ink/40 px-3 py-2"
            data-testid="greet-map-details"
          >
            <summary className="cursor-pointer text-[11.5px] font-medium text-paper">
              真实版本脚本 src/greet/greet.map（{data.greetMap.split('\n').length} 行）
            </summary>
            <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-surface p-3 font-mono text-[10px] leading-5 text-paper/85">
              {data.greetMap.trim()}
            </pre>
            <p className="mt-2 text-[10.5px] leading-5 text-muted">
              这是符号版本脚本（<span className="font-mono">--version-script</span>），只决定
              .dynsym 导出哪些符号以及挂到哪个版本节点，不决定地址或 PT_LOAD；与第 5
              章的链接控制脚本（
              <span className="font-mono">-T</span>）不同。
            </p>
          </details>

          <p className="mt-2 flex flex-wrap items-center gap-1 text-[11px] leading-5 text-muted">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            真实版本表与符号输出来自 readelf / ELF 字节；
            <Link to="/ch/05" className="font-medium text-dyn hover:underline">
              第 5 章对照两种脚本
            </Link>
            。
          </p>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-3 text-[11px] leading-5 text-muted">
        <span className="font-mono text-paper/85">一句话链：</span>
        <span className="text-dyn">DT_SONAME</span> 决定链接器写入{' '}
        <span className="text-code">DT_NEEDED</span> 的字符串 → 运行期{' '}
        <span className="text-code">DT_RUNPATH</span> 找到同名库 →{' '}
        <span className="text-rodata">VERNEED GREET_1.0</span> 与{' '}
        <span className="text-rodata">VERDEF GREET_1.0</span> 匹配 → 符号才能绑定并被 PLT/GOT 调用。
      </div>
    </section>
  );
}
