import { ArrowLeftRight, BookOpen, Layers } from 'lucide-react';
import type { ParsedElf } from '../../core/elf';
import { formatProgramFlags } from '../../core/elf';
import { SectionHeading } from '../../components/Feedback';
import { sectionsForProgram, programDisplayName } from './viewModel';

type CommonSectionItem = {
  name: string;
  tone: 'code' | 'rodata' | 'data' | 'bss' | 'dyn' | 'symbols' | 'debug';
  status: string;
  role: string;
  note: string;
};

const COMMON_SECTIONS: CommonSectionItem[] = [
  {
    name: '.text',
    tone: 'code',
    status: '装入内存',
    role: '编译后的机器指令。',
    note: '可执行；链接器把多个输入 .o 的 .text 合并成输出节，再随代码段装入内存。',
  },
  {
    name: '.rodata',
    tone: 'rodata',
    status: '装入内存',
    role: '只读常量：字符串字面量、常量表。',
    note: '只读；装入只读段（是否与 .text 同段由链接器决定）。',
  },
  {
    name: '.data',
    tone: 'data',
    status: '装入内存',
    role: '已初始化的全局 / 静态变量。',
    note: '可写；初值直接存在文件里，随可写数据段装入内存。',
  },
  {
    name: '.bss',
    tone: 'bss',
    status: '仅内存',
    role: '未初始化或初值为 0 的全局 / 静态变量。',
    note: 'SHT_NOBITS：文件里不占字节，装载器用 PT_LOAD 的 memsz − filesz 在内存中清零。',
  },
  {
    name: '.symtab / .dynsym',
    tone: 'symbols',
    status: '通常不装载',
    role: '符号表：名字、值、大小、绑定与定义节。',
    note: '.symtab 给链接器 / 调试器；.dynsym 给动态链接器。两者通过 sh_link 指向各自字符串表。',
  },
  {
    name: '.rela.*',
    tone: 'dyn',
    status: '部分进内存',
    role: '重定位表：哪个位置要改写、按什么规则填。',
    note: 'sh_info 指向被修补的节（如 .rela.text → .text）；.rela.dyn / .rela.plt 运行时由 ld.so 读取。',
  },
  {
    name: '.dynamic',
    tone: 'dyn',
    status: '运行时读取',
    role: '动态链接表：DT_NEEDED、SONAME、各张表的地址。',
    note: '由 PT_DYNAMIC 指向，ld.so 启动时顺着它找依赖、符号与重定位。',
  },
  {
    name: '.debug_*',
    tone: 'debug',
    status: '不装载',
    role: 'DWARF 调试信息：类型、变量、行号。',
    note: '调试器使用；没有 SHF_ALLOC，不进入内存。',
  },
];

type CommonSegmentItem = {
  name: string;
  role: string;
  note: string;
  tone?: 'data' | 'code' | 'bss';
};

const COMMON_SEGMENTS: CommonSegmentItem[] = [
  {
    name: 'PT_LOAD',
    tone: 'data',
    role: '把文件的一段字节映射到虚拟地址，并按 p_flags 设置读 / 写 / 执行权限。',
    note: '可执行文件通常有 2–4 个：代码、只读数据、可写数据各一个。它是装载器真正会映射的段。',
  },
  {
    name: 'PT_INTERP',
    tone: 'code',
    role: '记录动态加载器的路径，例如 /lib64/ld-linux-x86-64.so.2。',
    note: '只对动态链接程序存在；内核先把它映射进来，再把控制权交给它。',
  },
  {
    name: 'PT_DYNAMIC',
    role: '指出运行时 .dynamic 表的位置。',
    note: 'ld.so 顺着它找到依赖（NEEDED）、符号表与重定位表。',
  },
  {
    name: 'PT_NOTE',
    role: 'ABI 标签、Build ID、GNU 属性等说明。',
    note: '只读元数据，不参与代码映射。',
  },
  {
    name: 'PT_GNU_STACK',
    role: '声明栈需要的权限。',
    note: '决定栈是否可执行（NX 栈）；第 9 章会看它在加固检查里的作用。',
  },
  {
    name: 'PT_GNU_RELRO',
    role: '标记装载后要改成只读的内存区域（RELRO）。',
    note: '保护 GOT 等运行时不再改写的指针；第 7 章观察 GOT 页权限变化。',
  },
];

const TONE_NAMES: Record<CommonSectionItem['tone'], string> = {
  code: 'text-code',
  rodata: 'text-rodata',
  data: 'text-data',
  bss: 'text-bss',
  dyn: 'text-dyn',
  symbols: 'text-paper/85',
  debug: 'text-muted',
};

const TONE_CHIPS: Record<CommonSectionItem['tone'], string> = {
  code: 'border-code/35 bg-code/10 text-code',
  rodata: 'border-rodata/35 bg-rodata/10 text-rodata',
  data: 'border-data/35 bg-data/10 text-data',
  bss: 'border-dashed border-bss/45 bg-bss/10 text-bss',
  dyn: 'border-dyn/35 bg-dyn/10 text-dyn',
  symbols: 'border-line-strong bg-surface-2 text-paper/85',
  debug: 'border-line bg-ink/60 text-muted',
};

export function OverviewSection({
  elf,
  artifactName,
}: {
  elf: ParsedElf;
  artifactName: string;
}) {
  const loads = elf.programHeaders.filter((program) => program.type === 1);
  const executableLoad = loads.find((program) => (program.flags & 1) !== 0) ?? loads[0];
  const coveredSections = executableLoad
    ? sectionsForProgram(elf, executableLoad)
        .filter((item) => item.coverage === 'file+memory')
        .map((item) => item.section.name)
        .filter((name): name is string => Boolean(name))
    : [];
  const sectionCount = elf.sections.filter((section) => section.index !== 0).length;

  return (
    <section className="panel p-5 sm:p-6" aria-label="总览：常见节与段" data-testid="overview-section">
      <SectionHeading
        eyebrow="01 · Overview"
        title="先分清节与段：同一份文件的两种目录"
        description="读 ELF 最容易卡住的地方，是把“节”和“段”混在一起。先用一分钟看清它们分别服务谁、常见成员各做什么；接下来的 02 与 03 再沿着 ELF 头分别走一遍。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            System V gABI 4.1 · Ch.4 / Ch.5
          </span>
        }
      />

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-rodata/25 bg-ink/45 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 font-mono text-[10px] text-rodata">
              <Layers className="h-3 w-3" aria-hidden="true" />
              SECTION · 节 · 链接视图
            </span>
            <span className="font-mono text-[10px] text-muted">e_shoff → 节头表</span>
          </div>
          <p className="mt-2.5 text-[12.5px] leading-6 text-muted">
            <span className="text-paper">按内容类型切分</span>的细粒度目录：一段字节是代码、只读数据、可写数据、符号、重定位还是调试信息？
          </p>
          <p className="mt-1.5 text-[12px] leading-5 text-paper/85">
            读者：编译器、链接器 ld、调试器 gdb、readelf / objdump。负责合并同名节、解析符号、应用重定位。
          </p>
        </article>

        <article className="rounded-2xl border border-data/25 bg-ink/45 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-data/35 bg-data/10 px-2 py-0.5 font-mono text-[10px] text-data">
              <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
              SEGMENT · 段 · 执行视图
            </span>
            <span className="font-mono text-[10px] text-muted">e_phoff → 程序头表</span>
          </div>
          <p className="mt-2.5 text-[12.5px] leading-6 text-muted">
            <span className="text-paper">按装载属性分组</span>的粗粒度单元：把哪些字节映射到哪个虚拟地址？给读、写、执行中的哪些权限？
          </p>
          <p className="mt-1.5 text-[12px] leading-5 text-paper/85">
            读者：内核 execve、动态链接器 ld.so。负责创建进程镜像、设置页权限，再按 PT_INTERP / PT_DYNAMIC 交给 ld.so。
          </p>
        </article>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            常见节（section）
            <span className="ml-2 text-[11.5px] font-normal text-muted">给链接器与调试器看的细粒度目录</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">节头表 e_shoff · 由 sh_type / sh_flags / sh_offset / sh_addr 描述</span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2" data-testid="common-sections">
          {COMMON_SECTIONS.map((item) => (
            <div key={item.name} className="rounded-xl border border-line/75 bg-ink/45 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`font-mono text-[12px] font-semibold ${TONE_NAMES[item.tone]}`}>{item.name}</span>
                <span className={`rounded-md border px-2 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[item.tone]}`}>
                  {item.status}
                </span>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-paper/85">{item.role}</p>
              <p className="mt-0.5 text-[11px] leading-5 text-muted">{item.note}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            常见段（segment / program header）
            <span className="ml-2 text-[11.5px] font-normal text-muted">给内核与动态链接器看的装载清单</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">程序头表 e_phoff · 由 p_type / p_flags / p_offset / p_vaddr / p_filesz / p_memsz 描述</span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2" data-testid="common-segments">
          {COMMON_SEGMENTS.map((item) => (
            <div key={item.name} className="rounded-xl border border-line/75 bg-ink/45 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`font-mono text-[12px] font-semibold ${item.tone === 'code' ? 'text-code' : item.tone === 'bss' ? 'text-bss' : 'text-data'}`}>
                  {item.name}
                </span>
                <span className="rounded-md border border-line bg-surface/50 px-2 py-0.5 font-mono text-[9.5px] text-muted">
                  程序头
                </span>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-paper/85">{item.role}</p>
              <p className="mt-0.5 text-[11px] leading-5 text-muted">{item.note}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-3 text-[12px] leading-6 text-muted" data-testid="overview-relation">
        <p>
          <span className="font-mono text-[10.5px] font-semibold text-code">节与段不是一一对应。</span>{' '}
          一个段往往覆盖多个节，中间还可能夹着 ELF 头和对齐空隙；而 .symtab、.debug_* 这类未分配节（没有
          SHF_ALLOC）不会落入任何 PT_LOAD。只列最常见的成员，完整列表见 gABI 4.1 第 4、5 章或{' '}
          <span className="font-mono text-paper/85">readelf -S</span> /{' '}
          <span className="font-mono text-paper/85">readelf -l</span>。
        </p>
        {elf.programHeaders.length === 0 ? (
          <p className="mt-2 border-t border-line/50 pt-2 text-paper/85">
            <span className="font-mono text-[10.5px] font-semibold text-bss">当前样本 {artifactName}：</span>{' '}
            共 {sectionCount} 个节，是 ET_REL 目标文件（e_phoff = 0、e_phnum = 0）——还没有程序头表，所有节只在链接阶段使用；链接成可执行文件后才会按权限合并进 PT_LOAD。
          </p>
        ) : executableLoad && coveredSections.length > 0 ? (
          <p className="mt-2 border-t border-line/50 pt-2 text-paper/85">
            <span className="font-mono text-[10.5px] font-semibold text-data">
              当前样本 {artifactName}：
            </span>{' '}
            共 {sectionCount} 个节、{elf.table.phnum} 个程序头（其中 {loads.length} 个 PT_LOAD）。
            {' '}
            <span className="font-mono">
              {programDisplayName(executableLoad)}（{formatProgramFlags(executableLoad.flags).trim()}）
            </span>{' '}
            同时覆盖{' '}
            <span className="font-mono text-paper">{coveredSections.slice(0, 8).join('、')}</span>
            {coveredSections.length > 8 ? ' 等' : ''}
            ——一个段里装着多个节。
          </p>
        ) : (
          <p className="mt-2 border-t border-line/50 pt-2 text-paper/85">
            <span className="font-mono text-[10.5px] font-semibold text-data">当前样本 {artifactName}：</span>{' '}
            共 {sectionCount} 个节、{elf.table.phnum} 个程序头（其中 {loads.length} 个 PT_LOAD）。
          </p>
        )}
      </div>
    </section>
  );
}
