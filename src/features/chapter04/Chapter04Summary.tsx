import { Link } from 'react-router-dom';
import { ArrowRight, GitMerge, RefreshCw } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import type { PatchResult, RealPatchCheck } from './linkerModel';
import type { CalcLinkData } from './useCalcLinkData';

export function Chapter04Summary({
  data,
  patches,
  realChecks,
}: {
  data: CalcLinkData;
  patches: PatchResult[];
  realChecks: RealPatchCheck[];
}) {
  const weakExit = data.finals.calcWeak.artifact.run?.exitCode ?? 11;
  const strongExit = data.finals.calcStrong.artifact.run?.exitCode ?? 22;
  const startMain = patches.find(
    (patch) => patch.objectId === 'start.o' && patch.symbol === 'main',
  );
  const accumulator = patches.find((patch) => patch.symbol === 'calc_accumulator');
  const accumulatorCheck = realChecks.find((check) => check.patchKey === accumulator?.key);
  const realVerified = realChecks.filter((check) => check.matchesReal).length;

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：符号决议与重定位"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="06 · Wrap-up"
        title="小结：符号决议与重定位"
        description="把多个 .o / .a 合成可执行 calc 的两条关键规则：符号决议决定每个名字由谁提供，重定位把最终地址写进指令与数据字节。"
        right={
          <span className="mono-chip">
            <GitMerge className="h-3 w-3" aria-hidden="true" />
            .o + .a → calc
          </span>
        }
      />

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <article
          className="rounded-2xl border border-line/80 bg-ink/45 p-4"
          data-testid="summary-symbol"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <GitMerge className="h-3.5 w-3.5" aria-hidden="true" />
            符号决议
          </p>
          <ul className="mt-2.5 space-y-1.5 font-mono text-[10.5px] leading-5 text-paper/85">
            <li className="flex gap-1.5">
              <span className="text-code">·</span>
              <span>
                强定义覆盖弱定义：strong.o 胜出，最终符号 GLOBAL，真实 calc_strong 退出码{' '}
                {strongExit}。
              </span>
            </li>
            <li className="flex gap-1.5">
              <span className="text-code">·</span>
              <span>只有弱定义：保留 weak.o 的 WEAK 绑定，真实 calc_weak 退出码 {weakExit}。</span>
            </li>
            <li className="flex gap-1.5">
              <span className="text-code">·</span>
              <span>
                两个强定义：真实 ld 报 multiple definition of `calc_pick`，退出码 1，不生成输出。
              </span>
            </li>
          </ul>
        </article>

        <article
          className="rounded-2xl border border-line/80 bg-ink/45 p-4"
          data-testid="summary-relocation"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-rodata">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            重定位
          </p>
          <ul className="mt-2.5 space-y-1.5 font-mono text-[10.5px] leading-5 text-paper/85">
            <li className="flex gap-1.5">
              <span className="text-code">·</span>
              <span>
                PLT32 / PC32 写入 S + A − P（4 B），R_X86_64_64 写入 S + A（8 B），按小端序写入。
              </span>
            </li>
            <li className="flex gap-1.5">
              <span className="text-code">·</span>
              <span>
                共 {patches.length} 条可写重定位（.rela.text 5 条 + .rela.data 3 条）；真实 calc
                文件字节校验 {realVerified} / {realChecks.length} 一致。
              </span>
            </li>
            <li className="flex gap-1.5">
              <span className="text-code">·</span>
              <span>
                start.o PLT32 main − 4 → {startMain?.hex ?? '—'}；main.o PC32 calc_accumulator − 4 →{' '}
                {accumulatorCheck?.realHex ?? '—'}。
              </span>
            </li>
          </ul>
        </article>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-code/25 bg-code/5 px-4 py-3.5">
        <p className="max-w-2xl text-[12.5px] leading-6 text-paper/90">
          到这里，符号决议回答了“名字指向谁”，重定位回答了“字节写什么”。接下来要问：
          <span className="font-mono">.text</span> / <span className="font-mono">.rodata</span> /{' '}
          <span className="font-mono">.data</span> / <span className="font-mono">.bss</span>{' '}
          的基址与段布局由谁决定？下一章：链接控制脚本。
        </p>
        <Link
          to="/ch/05"
          data-testid="summary-to-ch05"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          下一章：链接控制脚本 · 谁决定地址与布局
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
