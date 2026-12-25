import { RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { summarizeDynamic, type DynElfInput } from './dynModel';
import type { DynData } from './useDynData';

function experimentText(experiment: { command: string; exitCode: number; stdout: string; stderr: string } | undefined) {
  if (!experiment) return null;
  return (
    <div className="rounded-xl border border-line/60 bg-ink/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10.5px] text-muted">$ {experiment.command}</span>
        <span
          className={
            experiment.exitCode === 0
              ? 'rounded-md border border-rodata/35 bg-rodata/10 px-1.5 py-0.5 font-mono text-[10px] text-rodata'
              : 'rounded-md border border-danger/35 bg-danger/10 px-1.5 py-0.5 font-mono text-[10px] text-danger'
          }
        >
          exit {experiment.exitCode}
        </span>
      </div>
      {experiment.stdout && (
        <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-paper/85">
          {experiment.stdout}
        </pre>
      )}
      {experiment.stderr && (
        <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-danger">
          {experiment.stderr}
        </pre>
      )}
    </div>
  );
}

function relocLines(disassembly: string | undefined, needle: string): string[] {
  if (!disassembly) return [];
  return disassembly.split('\n').filter((line) => line.includes(needle));
}

function symbolLines(text: string | undefined, names: string[]): string[] {
  if (!text) return [];
  return text.split('\n').filter((line) => names.some((name) => new RegExp(`\\b${name}\\b`).test(line)));
}

export function ExtensionCards({ data }: { data: DynData }) {
  const experiments = new Map(data.experiments.map((item) => [item.id, item]));
  const dlopenInput: DynElfInput = data.inputs['greet_dlopen'];
  const dlopenSummary = summarizeDynamic(dlopenInput.elf);

  const ifuncInput: DynElfInput = data.inputs['ifunc_demo'];
  const ifuncArtifact = data.artifacts['ifunc_demo'];
  const irelative = ifuncInput.elf.relocations
    .flatMap((section) => section.entries)
    .find((entry) => entry.typeName === 'R_X86_64_IRELATIVE');
  const ifuncSymbols = ifuncInput.elf.symbolTables.flatMap((table) => table.entries);
  const currentVersion = ifuncSymbols.find((symbol) => symbol.name === 'current_version');
  const resolveVersion = ifuncSymbols.find((symbol) => symbol.name === 'resolve_version');
  const versionImpl = ifuncSymbols.find((symbol) => symbol.name === 'version_impl');
  const ifuncRelocText = relocLines(ifuncArtifact.readelf?.relocations, 'IRELATIVE').join('\n');
  const ifuncSymbolText = symbolLines(ifuncArtifact.readelf?.symbols, [
    'current_version',
    'resolve_version',
    'version_impl',
  ]).join('\n');

  const dlopenOk = experiments.get('dlopen_ok');
  const dlopenMissing = experiments.get('dlopen_missing');

  return (
    <section className="space-y-4" aria-label="扩展卡片">
      <SectionHeading
        eyebrow="Extension cards"
        title="扩展卡片：dlopen / dlsym、GNU IFUNC 与 LD_DEBUG=bindings"
        description="这三块不阻塞主线，但都是真实产物驱动：dlopen 示例与 IFUNC 示例都是容器内真实链接并运行的程序；LD_DEBUG 是真实运行输出的节选（去掉 PID 前缀、仓库路径规范为 <repo>）。"
        right={<RealBadge>真实产物 · 真实运行 / readelf</RealBadge>}
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="panel p-5" data-testid="dlopen-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-paper">dlopen / dlsym：运行时才决定加载谁</h3>
            <span className="mono-chip">greet_dlopen</span>
          </div>
          <p className="mt-2 text-[12.5px] leading-6 text-muted">
            <span className="font-mono text-paper/90">greet_dlopen</span> 的 DT_NEEDED 只有{' '}
            <span className="font-mono text-paper/90">{dlopenSummary.needed.join(', ') || '（无）'}</span>
            ——libgreet.so.1 不在启动依赖里。它运行时调用{' '}
            <span className="font-mono text-paper/90">dlopen("./libgreet.so.1", RTLD_NOW | RTLD_LOCAL)</span>，再用{' '}
            <span className="font-mono text-paper/90">dlsym</span> 取 `greet` 与 `greet_version` 的函数指针。返回的指针是运行时地址（每次 ASLR 不同），所以程序没有打印它们。
          </p>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            真实动态段：NEEDED = {dlopenSummary.needed.join(', ')}；{dlopenSummary.bindNow ? 'BIND_NOW' : 'lazy'} ·
            FLAGS_1 = {dlopenSummary.flags1.join(' ') || '—'}。dlopen 加载的库若带版本脚本，dlsym 默认取默认版本（`@@` 节点）。
          </p>
          <div className="mt-3 space-y-2">
            {experimentText(dlopenOk)}
            {experimentText(dlopenMissing)}
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            `dlopen` 失败不会终止进程，程序自己检查返回值并打印 `dlerror()`；`dlclose` 只是减少引用计数，glibc 不保证立即卸载库。
          </p>
        </div>

        <div className="panel p-5" data-testid="ld-debug-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-paper">LD_DEBUG=bindings：看 ld.so 自己说绑定了谁</h3>
            <span className="mono-chip">LD_DEBUG=bindings ./greet_lazy ELF</span>
          </div>
          <p className="mt-2 text-[12.5px] leading-6 text-muted">
            真实 stderr 的节选（已去掉每行的 PID 前缀，把仓库路径规范为{' '}
            <span className="font-mono">&lt;repo&gt;/</span>，并映射到示例包根目录的{' '}
            <span className="font-mono">greet/libgreet.so.1</span>）。可以看到 `libgreet.so.1` 因为自身以
            BIND_NOW 构建，装载时就完成了到 `libc.so.6` 的 `printf` / `__cxa_finalize` 绑定；而 `greet_lazy` 直到运行时才惰性绑定
            `greet`、`greet_version`（[GREET_1.0]）与 `printf`（[GLIBC_2.2.5]）。
          </p>
          <pre
            data-testid="ld-debug-excerpt"
            className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-line/70 bg-ink/65 p-3 font-mono text-[10.5px] leading-5 text-rodata"
          >
            {data.ldDebugExcerpt.replaceAll('public/samples/', '').trim()}
          </pre>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            每行结构：`binding file 调用方 to 定义方: normal symbol \`名字' [版本]`。PID 与地址每次都变，所以只保留稳定的绑定关系。
          </p>
        </div>
      </div>

      <div className="panel p-5" data-testid="ifunc-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-paper">GNU IFUNC：装载时先跑一个“选实现”的函数</h3>
          <span className="mono-chip">ifunc_demo · 真实 ELF</span>
        </div>
        <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div>
            <p className="text-[12.5px] leading-6 text-muted">
              源码里 <span className="font-mono text-paper/90">current_version</span> 用{' '}
              <span className="font-mono text-paper/90">__attribute__((ifunc("resolve_version")))</span> 声明：它的符号类型是{' '}
              <span className="font-mono text-dyn">STT_GNU_IFUNC</span>，但 <span className="font-mono">st_value</span>{' '}
              指向的不是最终函数，而是解析器 <span className="font-mono text-paper/90">resolve_version</span>。装载时 ld.so 调用解析器，解析器返回真正实现（这里是{' '}
              <span className="font-mono text-paper/90">version_impl</span>）的地址，再把这个地址写进 GOT 槽——对可执行文件来说就是一条{' '}
              <span className="font-mono text-dyn">R_X86_64_IRELATIVE</span> 重定位。之后 `main` 才能调用它。
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-line/70 bg-ink/45 p-3">
                <p className="font-mono text-[10px] text-muted">current_version</p>
                <p className="mt-0.5 font-mono text-[11px] text-dyn">type = {currentVersion?.type}（IFUNC）</p>
                <p className="mt-0.5 font-mono text-[11px] text-paper/90">
                  st_value = {currentVersion ? hexPad(currentVersion.value) : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-line/70 bg-ink/45 p-3">
                <p className="font-mono text-[10px] text-muted">resolve_version</p>
                <p className="mt-0.5 font-mono text-[11px] text-code">解析器（装载时被调用）</p>
                <p className="mt-0.5 font-mono text-[11px] text-paper/90">
                  st_value = {resolveVersion ? hexPad(resolveVersion.value) : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-line/70 bg-ink/45 p-3">
                <p className="font-mono text-[10px] text-muted">version_impl</p>
                <p className="mt-0.5 font-mono text-[11px] text-rodata">实际实现（返回 42）</p>
                <p className="mt-0.5 font-mono text-[11px] text-paper/90">
                  st_value = {versionImpl ? hexPad(versionImpl.value) : '—'}
                </p>
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-dyn/35 bg-dyn/5 p-3 font-mono text-[11px] leading-5 text-paper/90">
              {irelative ? (
                <>
                  R_X86_64_IRELATIVE @ GOT {hexPad(irelative.offset)}（addend={hexPad(irelative.addend)} → 解析器{' '}
                  {resolveVersion ? hexPad(resolveVersion.value) : '—'}）；装载时解析器返回{' '}
                  {versionImpl ? hexPad(versionImpl.value) : '—'} 并写入该 GOT 槽。
                </>
              ) : (
                '未找到 R_X86_64_IRELATIVE 重定位。'
              )}
            </div>
            <p className="mt-2 text-[11px] leading-5 text-muted">
              真实运行输出：<span className="font-mono text-rodata">{ifuncArtifact.run?.stdout.trim() ?? '—'}</span>。
              glibc 自身大量使用 IFUNC 做 CPU 特性分派（如 memcpy/strlen）；这里的最小示例只演示机制，不代表完整 IFUNC ABI 细节。
            </p>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">readelf -rW 真实输出（节选）</p>
            <pre className="mt-1.5 overflow-x-auto rounded-xl border border-line/70 bg-ink/65 p-3 font-mono text-[10.5px] leading-5 text-paper/85">
              {ifuncRelocText || '—'}
            </pre>
            <p className="mt-3 font-mono text-[10px] uppercase tracking-wider text-muted">readelf -sW 真实输出（节选）</p>
            <pre className="mt-1.5 max-h-56 overflow-auto rounded-xl border border-line/70 bg-ink/65 p-3 font-mono text-[10.5px] leading-5 text-paper/85">
              {ifuncSymbolText || '—'}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
