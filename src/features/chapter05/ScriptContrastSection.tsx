import { ArrowRight, FileCode2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SectionHeading } from '../../components/Feedback';

const COMPARE_ROWS: Array<{ label: string; control: string; version: string }> = [
  {
    label: '命令行选项',
    control: '-Wl,-T,src/tiny/link_flat.ld',
    version: '-Wl,--version-script=greet.map',
  },
  {
    label: '作用对象',
    control:
      '输出文件布局：MEMORY 区域、SECTIONS 输出节、PHDRS、变量 . / ALIGN、ENTRY 与 /DISCARD/',
    version: '共享库导出的符号与版本节点：GREET_1.0 下的 greet / greet_version，其余保持 local',
  },
  {
    label: '改变 ELF 的哪里',
    control:
      '节 sh_addr / sh_offset、PT_LOAD 数量与 p_flags、p_paddr（LMA）与 e_entry；重定位结果随之改变',
    version: '.gnu.version_d / .gnu.version_r 等动态版本表与导出符号的版本记录',
  },
  {
    label: '不影响',
    control: '不改输入节内容、不参与编译；不生成符号版本表',
    version: '不改节地址、PT_LOAD、代码分段或重定位补丁',
  },
  {
    label: '真实文件',
    control: 'src/tiny/link_flat.ld → tiny/tiny_flat（3 个 PT_LOAD）',
    version: 'src/greet/greet.map → greet/libgreet.so.1（GREET_1.0）',
  },
];

export function ScriptContrastSection({ versionScript }: { versionScript?: string }) {
  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="链接控制脚本与版本脚本对照"
      data-testid="script-contrast"
    >
      <SectionHeading
        eyebrow="04 · Linker script vs version script"
        title="链接脚本 ≠ 版本脚本：一个管布局，一个管符号导出"
        description="两份真实文件都交给 GNU ld，但作用对象完全不同：link_flat.ld 用 -T 决定 tiny_flat 的代码如何分段、节放在哪；greet.map 用 --version-script 只控制共享库导出哪些符号、带什么版本名，不移动节地址或 PT_LOAD。"
        right={
          <span className="mono-chip">
            <FileCode2 className="h-3 w-3" aria-hidden="true" />
            真实文件对照 · GNU ld
          </span>
        }
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-2" data-testid="script-contrast-cards">
        <article
          className="rounded-2xl border border-code/25 bg-code/5 p-4"
          data-testid="script-contrast-link"
        >
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-code">
            链接控制脚本 · Linker control script
          </p>
          <h3 className="mt-1 text-[14px] font-semibold text-paper">
            决定代码如何分段、节放在哪里
          </h3>
          <ul className="mt-2 space-y-1.5 font-mono text-[10.5px] leading-5 text-paper/85">
            <li>选项：-Wl,-T,src/tiny/link_flat.ld</li>
            <li>写入：MEMORY / SECTIONS / PHDRS / . 与 ALIGN / ENTRY</li>
            <li>真实产物：tiny_flat · 3 个 PT_LOAD（R-E / R-- / RW-）</li>
            <li>不改：tiny.o 的节内容，也不生成符号版本表</li>
          </ul>
        </article>

        <article
          className="rounded-2xl border border-dyn/25 bg-dyn/5 p-4"
          data-testid="script-contrast-version"
        >
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-dyn">
            版本脚本 · Version script
          </p>
          <h3 className="mt-1 text-[14px] font-semibold text-paper">
            决定共享库导出哪些符号与版本
          </h3>
          <ul className="mt-2 space-y-1.5 font-mono text-[10.5px] leading-5 text-paper/85">
            <li>选项：-Wl,--version-script=greet.map</li>
            <li>写入：GREET_1.0 版本节点；global: greet / greet_version；local: *</li>
            <li>真实产物：greet/libgreet.so.1 的版本定义与版本需求表</li>
            <li>不改：节地址、PT_LOAD、代码分段与重定位字节</li>
          </ul>
        </article>
      </div>

      <div className="mt-3 overflow-x-auto rounded-xl border border-line/70">
        <table
          className="w-full min-w-[720px] border-collapse text-left text-[11.5px]"
          data-testid="script-contrast-table"
        >
          <thead className="bg-surface-2/70 font-mono text-[10px] uppercase tracking-wider text-muted">
            <tr>
              <th className="w-[16%] px-3 py-2 font-medium">对比维度</th>
              <th className="w-[42%] px-3 py-2 font-medium text-code">
                链接控制脚本 <span className="normal-case text-muted">Linker control script</span>
              </th>
              <th className="w-[42%] px-3 py-2 font-medium text-dyn">
                版本脚本 <span className="normal-case text-muted">Version script</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {COMPARE_ROWS.map((row) => (
              <tr key={row.label} className="border-t border-line/50 align-top">
                <th
                  scope="row"
                  className="px-3 py-2 font-mono text-[10.5px] font-medium text-muted"
                >
                  {row.label}
                </th>
                <td className="break-words px-3 py-2 leading-5 text-paper/85">{row.control}</td>
                <td className="break-words px-3 py-2 leading-5 text-paper/85">{row.version}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
        <Link
          to="/ch/02"
          className="inline-flex items-center gap-1.5 font-medium text-code hover:underline"
        >
          去第 2 章看节、段与重定位
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <Link
          to="/ch/07"
          className="inline-flex items-center gap-1.5 font-medium text-dyn hover:underline"
        >
          去第 7 章看符号版本与 .gnu.version_d
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {versionScript && (
        <details
          className="mt-3 rounded-xl border border-line/70 bg-ink/45"
          data-testid="version-script-source"
        >
          <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper/90">
            真实版本脚本原文（src/greet/greet.map）
          </summary>
          <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words border-t border-line/60 px-3.5 py-2.5 font-mono text-[10px] leading-5 text-paper/80">
            {versionScript.trim()}
          </pre>
        </details>
      )}
    </section>
  );
}
