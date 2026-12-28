import { BookOpen, ExternalLink, ShieldAlert, TerminalSquare } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { CHEAT_GROUPS, SPEC_LINKS } from './cheatData';

export function CheatSheet() {
  return (
    <section
      id="cheatsheet"
      className="panel scroll-mt-24 overflow-hidden p-5 sm:p-6"
      data-testid="cheatsheet"
      aria-label="命令速查与规范链接"
    >
      <SectionHeading
        eyebrow="03 · Cheat sheet"
        title="命令速查与规范链接"
        description="走完时间线后，用这些命令把页面上的数字带回终端逐项复验：readelf / objdump / nm / ldd / ldconfig / strace / strip / objcopy 常用选项收在一处。命令路径以示例工程根目录（解压 elf-anim-samples.zip 后的 elf-anim-samples/，与站内 samples/ 同构）为基准，可在固定 Ubuntu 24.04 容器（GNU binutils 2.42、glibc 2.39）里直接复现。"
        right={
          <>
            <span className="rounded-full border border-code/35 bg-code/10 px-2.5 py-1 font-mono text-[10px] text-code">
              {CHEAT_GROUPS.length} 组命令 · {SPEC_LINKS.length} 条规范 / 手册
            </span>
            <span className="rounded-full border border-data/35 bg-data/10 px-2.5 py-1 font-mono text-[10px] text-data">
              readelf / objdump / nm 是静态读取
            </span>
          </>
        }
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {CHEAT_GROUPS.map((group) => (
          <div
            key={group.id}
            data-testid={`cheat-group-${group.id}`}
            className="rounded-2xl border border-line bg-ink/45 p-3.5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-paper">
                <TerminalSquare className="h-4 w-4 text-code" aria-hidden="true" />
                {group.title}
              </h3>
              <span className="font-mono text-[10px] text-data">{group.tool}</span>
            </div>
            <p className="mt-1 text-[11.5px] leading-5 text-muted">{group.note}</p>
            <div className="mt-2.5 space-y-2">
              {group.commands.map((item) => (
                <div key={item.command} className="rounded-xl border border-line/70 bg-surface/45 px-2.5 py-2">
                  <code className="block break-all font-mono text-[10.5px] leading-5 text-code">
                    $ {item.command}
                  </code>
                  <p className="mt-1 text-[11.5px] leading-5 text-paper/85">{item.purpose}</p>
                  {item.caution && (
                    <p className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-data/30 bg-data/5 px-2 py-1.5 text-[11px] leading-5 text-paper/85">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-data" aria-hidden="true" />
                      <span>
                        <span className="font-mono text-data">安全提醒 · </span>
                        {item.caution}
                      </span>
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-line bg-ink/45 p-4" data-testid="spec-links">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-data" aria-hidden="true" />
          <h3 className="text-[13.5px] font-semibold text-paper">规范与延伸阅读</h3>
          <span className="ml-auto font-mono text-[10px] text-muted">外链在新标签页打开</span>
        </div>
        <div className="mt-3 grid gap-2.5 md:grid-cols-2">
          {SPEC_LINKS.map((spec) => (
            <a
              key={spec.url}
              href={spec.url}
              target="_blank"
              rel="noreferrer noopener"
              className="group rounded-xl border border-line/75 bg-surface/45 px-3 py-2.5 transition-colors hover:border-code/40 hover:bg-surface-2/55"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[12.5px] font-medium leading-5 text-paper group-hover:text-code">{spec.title}</p>
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted group-hover:text-code" aria-hidden="true" />
              </div>
              <p className="mt-0.5 font-mono text-[9.5px] text-muted">{spec.org} · {spec.url}</p>
              <p className="mt-1 text-[11.5px] leading-5 text-muted">{spec.detail}</p>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
