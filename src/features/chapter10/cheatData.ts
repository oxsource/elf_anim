export type CheatCommand = {
  command: string;
  purpose: string;
  caution?: string;
};

export type CheatGroup = {
  id: string;
  tool: string;
  title: string;
  note: string;
  commands: CheatCommand[];
};

export const CHEAT_GROUPS: CheatGroup[] = [
  {
    id: 'readelf',
    tool: 'readelf',
    title: '静态读取 ELF 结构（首选）',
    note: '不运行目标文件，直接读节头、程序头、动态段与 notes。路径以本仓库 public/samples 为例。',
    commands: [
      { command: 'readelf -h public/samples/hello/hello_pie', purpose: '读 ELF 头（e_type / e_machine / e_entry / 表偏移）' },
      { command: 'readelf -lW public/samples/hello/hello_pie', purpose: '读程序头（PT_LOAD / PT_INTERP / PT_GNU_*）与段到节的映射' },
      { command: 'readelf -SW public/samples/hello/hello_pie', purpose: '读节头表（节名、类型、地址、偏移、大小、flags）' },
      { command: 'readelf -sW public/samples/hello/hello_pie', purpose: '读 .symtab 与 .dynsym（值、大小、绑定、类型、版本）' },
      { command: 'readelf -rW public/samples/hello/hello_pie', purpose: '读重定位（.rela.dyn / .rela.plt 的偏移、类型、符号、addend）' },
      { command: 'readelf -dW public/samples/greet/greet', purpose: '读 .dynamic（NEEDED / SONAME / RUNPATH / RPATH / FLAGS / FLAGS_1）' },
      { command: 'readelf -V public/samples/greet/greet', purpose: '读 GNU 符号版本（VERNEED / VERDEF / VERSYM）' },
      { command: 'readelf -n public/samples/hello/hello_pie', purpose: '读 notes（Build ID、ABI tag、GNU property / CET）' },
    ],
  },
  {
    id: 'objdump',
    tool: 'objdump',
    title: '反汇编与重定位',
    note: '看真实机器码；Intel 语法对熟悉 x86 汇编的读者更直观。反汇编是静态的，不需要执行文件。',
    commands: [
      { command: 'objdump -d -M intel public/samples/hello/hello_pie', purpose: '反汇编 .text（含 PLT 桩）' },
      { command: 'objdump -d -M intel --disassemble=main public/samples/hello/hello_pie', purpose: '只看 main 函数' },
      { command: 'objdump -d -M intel public/samples/hello/hello.o', purpose: '反汇编 .o：call 的目标仍是 0，旁边带重定位' },
      { command: 'objdump -h public/samples/hello/hello_pie', purpose: '快速列出节（类似 readelf -S，更简洁）' },
      { command: 'objdump -R public/samples/greet/greet', purpose: '列出动态重定位（GOT 槽与符号）' },
      { command: 'objdump -d -M intel public/samples/greet/greet_lazy', purpose: '对比 lazy 与 NOW 版本的 PLT 桩与 GOT 初始跳转' },
    ],
  },
  {
    id: 'nm',
    tool: 'nm',
    title: '符号表与归档索引',
    note: '.o / 静态库看 .symtab；共享库与可执行文件要用 -D 看 .dynsym。',
    commands: [
      { command: 'nm -n public/samples/hello/hello_pie', purpose: '按地址排序列出 .symtab 符号（含 _start / main / 节边界）' },
      { command: 'nm -D --defined-only public/samples/greet/libgreet.so.1', purpose: '列出共享库导出的动态符号' },
      { command: 'nm -D --undefined-only public/samples/greet/greet_lazy', purpose: '列出消费者需要外部提供的动态符号' },
      { command: 'nm -s public/samples/calc/libcalc.a', purpose: '列出归档成员与符号索引（归档不是 ELF）' },
    ],
  },
  {
    id: 'ldd',
    tool: 'ldd / ldconfig',
    title: '共享库依赖与搜索（注意执行风险）',
    note: '在 glibc 上，ldd 可能以 LD_TRACE_LOADED_OBJECTS 方式触发动态加载器执行目标文件；分析不可信样本时优先用 readelf -d。',
    commands: [
      {
        command: 'readelf -dW public/samples/greet/greet_lazy | grep -E "NEEDED|RUNPATH|RPATH|SONAME"',
        purpose: '不执行目标文件，静态查看依赖与搜索路径（推荐）',
      },
      {
        command: 'ldd public/samples/greet/greet_lazy',
        purpose: '查看运行时依赖解析结果（只对可信文件；容器内实验）',
        caution: 'glibc 的 ldd 可能以 LD_TRACE_LOADED_OBJECTS 模式触发动态加载器执行目标文件；不要对来源不明的 ELF 运行 ldd，改用 readelf -d 静态读取。',
      },
      {
        command: 'ldconfig -p | grep -E "libc\\.so\\.6|libtls"',
        purpose: '查看 ld.so.cache 中的库与 SONAME',
      },
    ],
  },
  {
    id: 'strace',
    tool: 'strace',
    title: '系统调用视角',
    note: '在容器里跟踪真实程序的 execve、mmap、openat 与退出码；strace 输出只代表该次运行。',
    commands: [
      {
        command: 'strace -f -e trace=execve,openat,mmap,mprotect,exit_group public/samples/greet/greet_lazy',
        purpose: '观察 execve、动态库打开、PT_LOAD 映射、RELRO mprotect 与退出',
      },
      {
        command: 'strace -e trace=execve public/samples/tiny/tiny_flat',
        purpose: '静态 ET_EXEC 直接进入 _start，没有打开 /lib64/ld-linux-x86-64.so.2',
      },
    ],
  },
  {
    id: 'strip-objcopy',
    tool: 'strip / objcopy / gdb',
    title: '剥离、独立调试信息与调试',
    note: '对应第 9 章 runtime 四变体；这些命令会改写输出文件，建议对副本操作。',
    commands: [
      { command: 'strip --strip-all -o runtime_stripped public/samples/runtime/runtime', purpose: '删除 .symtab 与 .debug_*；保留 .dynsym（程序仍可运行）' },
      { command: 'objcopy --only-keep-debug public/samples/runtime/runtime public/samples/runtime/runtime.debug', purpose: '生成只保留调试信息的 .debug（装入节变 NOBITS）' },
      { command: 'objcopy --strip-debug public/samples/runtime/runtime public/samples/runtime/runtime_debuglink', purpose: '只删调试节，保留 .symtab' },
      { command: 'objcopy --add-gnu-debuglink=public/samples/runtime/runtime.debug public/samples/runtime/runtime_debuglink', purpose: '写入 20 B 的 .gnu_debuglink（文件名 + 补齐 + CRC32）' },
      { command: 'gdb public/samples/runtime/runtime_debuglink', purpose: 'GDB 按 debuglink 搜索同目录 / .debug 子目录等找到 runtime.debug（参考实现）' },
    ],
  },
];

export type SpecLink = {
  title: string;
  org: string;
  url: string;
  detail: string;
};

export const SPEC_LINKS: SpecLink[] = [
  {
    title: 'System V Application Binary Interface (gABI) 4.1',
    org: 'Linux Foundation',
    url: 'https://refspecs.linuxfoundation.org/elf/gabi4+/contents.html',
    detail: 'ELF 头、节、符号、重定位、程序头与动态链接的通用规范；本项目第 1–2 章与解析器的第一依据。',
  },
  {
    title: 'x86-64 psABI',
    org: 'x86-psABIs / GitLab',
    url: 'https://gitlab.com/x86-psABIs/x86-64-ABI',
    detail: 'x86-64 调用约定、重定位类型、PLT/GOT、TLS 模型与初始栈布局。',
  },
  {
    title: 'elf(5) — Linux man-pages',
    org: 'man7.org',
    url: 'https://man7.org/linux/man-pages/man5/elf.5.html',
    detail: '适合查常量名（e_type、SHT_*、PT_*、DT_*、STT_*）；与 readelf 输出互相印证。',
  },
  {
    title: 'ld.so(8) — Linux man-pages',
    org: 'man7.org',
    url: 'https://man7.org/linux/man-pages/man8/ld.so.8.html',
    detail: '动态链接器搜索顺序、LD_LIBRARY_PATH / LD_PRELOAD / DT_RPATH / DT_RUNPATH 的优先级与安全注意事项。',
  },
  {
    title: 'GNU ld — Linker Scripts',
    org: 'GNU Binutils',
    url: 'https://sourceware.org/binutils/docs/ld/Scripts.html',
    detail: 'MEMORY、SECTIONS、PHDRS、AT>、VMA/LMA 的官方说明；对照第 5 章 link_flat.ld / link_lma.ld。',
  },
  {
    title: 'GNU Binutils — readelf / objdump / nm',
    org: 'GNU Binutils',
    url: 'https://sourceware.org/binutils/docs/binutils/',
    detail: '所有 -h/-l/-S/-s/-r/-d/-V/-n 选项的权威文档，以及 objdump / nm 的输出格式。',
  },
  {
    title: 'ldd(1) — Linux man-pages',
    org: 'man7.org',
    url: 'https://man7.org/linux/man-pages/man1/ldd.1.html',
    detail: 'ldd 在 glibc 上不是普通静态工具，man 页明确提醒可能执行目标程序；对应第 9 章工具安全提醒。',
  },
  {
    title: 'strace(1) — Linux man-pages',
    org: 'man7.org',
    url: 'https://man7.org/linux/man-pages/man1/strace.1.html',
    detail: '系统调用跟踪器；用于观察 execve、openat、mmap、mprotect 与 exit_group。',
  },
  {
    title: 'GDB Documentation',
    org: 'GNU GDB',
    url: 'https://sourceware.org/gdb/current/onlinedocs/gdb.html/',
    detail: 'GDB 调试器文档；独立调试信息与 .gnu_debuglink 的查找见 “Separate Debug Files”。',
  },
];
