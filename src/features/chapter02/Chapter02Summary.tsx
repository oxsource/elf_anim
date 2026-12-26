import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';

const CHECKLIST = [
  {
    question: '字节在哪？',
    answer: '看 sh_offset + sh_size；SHT_NOBITS（如 .bss）在文件里没有字节，sh_offset 只是占位。',
  },
  {
    question: '内存在哪？',
    answer:
      '看它落在哪个 PT_LOAD：sh_addr 应落在 [p_vaddr, p_vaddr + p_memsz) 内，权限由 p_flags 决定；p_filesz 之后到 p_memsz 的部分（memsz − filesz）在内存中清零。',
  },
  {
    question: '和谁有关？',
    answer:
      'sh_link 找配套表，sh_info 找作用对象；.rela.* 是修改字节的“施工单”，.symtab / .dynsym 记录名字与地址。',
  },
];

export function Chapter02Summary() {
  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：从 ELF 头出发，读懂任何一个节与段"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="08 · Wrap-up"
        title="小结：从 ELF 头出发，读懂任何一个节与段"
        description="节与段不是两套内容，而是同一份文件的两种目录：一份服务链接与调试，一份服务装载与运行。把两条路线并排放在一起，整条链路就闭合了。"
        right={
          <span className="mono-chip">
            <Layers className="h-3 w-3" aria-hidden="true" />从 ELF 头出发
          </span>
        }
      />

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <article
          className="flex flex-col rounded-2xl border border-rodata/25 bg-ink/45 p-4"
          data-testid="summary-linking-route"
        >
          <span className="inline-flex w-fit items-center rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 font-mono text-[10px] text-rodata">
            LINKING VIEW · 链接视角
          </span>
          <h3 className="mt-2.5 text-[14px] font-semibold text-paper">
            e_shoff → 节头表 → 节头 → 名字、字节、地址与关联
          </h3>
          <ol className="mt-2 space-y-1.5 font-mono text-[11px] leading-5 text-paper/85">
            <li>1. 读 e_shoff / e_shentsize / e_shnum → 定位第 i 个节头</li>
            <li>2. 读 sh_name → 以偏移查 .shstrtab → 得到节名</li>
            <li>3. 读 sh_offset / sh_size → 文件字节；读 sh_addr → 虚拟地址</li>
            <li>4. 读 sh_link / sh_info / .rela.* → 配套表、符号与重定位</li>
          </ol>
          <p className="mt-3 text-[12px] leading-6 text-muted">
            读者：编译器、链接器 ld、调试器 gdb、readelf / objdump。链接器把多个 .o
            的同名节合并成输出节，解析符号并应用重定位；调试器按同样的节头表读调试信息。
          </p>
        </article>

        <article
          className="flex flex-col rounded-2xl border border-data/25 bg-ink/45 p-4"
          data-testid="summary-loading-route"
        >
          <span className="inline-flex w-fit items-center rounded-md border border-data/35 bg-data/10 px-2 py-0.5 font-mono text-[10px] text-data">
            EXECUTION VIEW · 装载视角
          </span>
          <h3 className="mt-2.5 text-[14px] font-semibold text-paper">
            e_phoff → 程序头表 → PT_LOAD → 内存、权限与补零
          </h3>
          <ol className="mt-2 space-y-1.5 font-mono text-[11px] leading-5 text-paper/85">
            <li>1. 读 e_phoff / e_phentsize / e_phnum → 定位第 i 个程序头</li>
            <li>2. 读 p_type = PT_LOAD → 找覆盖目标地址的那一项</li>
            <li>3. 读 p_offset / p_vaddr / p_filesz / p_memsz → 映射与清零</li>
            <li>4. 读 p_flags / p_align → 页权限与对齐校验</li>
          </ol>
          <p className="mt-3 text-[12px] leading-6 text-muted">
            读者：内核 execve、动态链接器 ld.so。内核按 PT_LOAD 建立进程镜像；若要动态链接，再沿
            PT_INTERP 把控制权交给 ld.so，后者通过 PT_DYNAMIC 找到依赖、符号与重定位表。
          </p>
        </article>
      </div>

      <div
        className="mt-4 grid gap-2 rounded-2xl border border-line/80 bg-ink/50 p-4 sm:grid-cols-3"
        data-testid="summary-checklist"
      >
        {CHECKLIST.map((item) => (
          <div
            key={item.question}
            className="rounded-xl border border-line/70 bg-ink/45 px-3 py-2.5"
          >
            <p className="font-mono text-[11px] font-semibold text-code">{item.question}</p>
            <p className="mt-1 text-[12px] leading-5 text-muted">{item.answer}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-code/25 bg-code/5 px-4 py-3.5">
        <p className="max-w-2xl text-[12.5px] leading-6 text-paper/90">
          现在你已经能从 ELF 头出发找到 .text 和 .data，看懂它们如何被链接、又如何被映射进内存。但
          .text 里的机器指令不是凭空出现的——下一章回到源头：看编译器如何把一行 C
          代码经过预处理、编译与汇编，一步步变成你在 .text 里读到的字节；也看 call
          指令为什么先留下重定位占位，等链接器回来填。
        </p>
        <Link
          to="/ch/03"
          data-testid="summary-to-ch03"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          下一章：从 C 到机器码 · 编译流水线
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
