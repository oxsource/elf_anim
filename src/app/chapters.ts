export type ChapterDefinition = {
  /** URL id, e.g. "00", "01", ... "10". */
  id: string;
  /** Short label used in navigation. */
  shortTitle: string;
  title: string;
  question: string;
  summary: string;
  highlights: string[];
  /** User-facing thematic label shown in navigation and chapter headers. */
  topic: string;
  lens?: string;
};

export const chapters: ChapterDefinition[] = [
  {
    id: '00',
    shortTitle: '序章',
    title: '一张地图，多重视角',
    question: '这门课怎么走？同一个文件为什么有不同读法？',
    summary:
      '先建立整条链路的地图：源码如何变成文件，文件如何变成进程；以及链接器、内核、动态链接器和调试器各自读取 ELF 的哪一部分。',
    highlights: ['全链路地图', '视角矩阵', '示例程序家族'],
    topic: '文件视角',
    lens: '全视角',
  },
  {
    id: '01',
    shortTitle: 'ELF 头',
    title: 'ELF 头：文件的身份证',
    question: '文件前 64 个字节到底说了什么？',
    summary:
      '逐字节读懂 e_ident、e_type、e_machine、e_entry 与各表偏移，理解小端字节序，并亲手找到入口点。',
    highlights: ['字节显微镜', '大小端翻转', '寻找 e_entry'],
    topic: '文件视角',
    lens: '文件 / 字节',
  },
  {
    id: '02',
    shortTitle: '节与段',
    title: '节、段与符号：文件里的地图',
    question: 'section 和 segment 是什么关系？符号表怎么读？',
    summary:
      '看懂节表、符号表、字符串表、重定位表；理解 section 给链接器/调试器看，segment 给内核看，并在四种视角间切换。',
    highlights: ['文件地图', '符号追踪', 'section / segment 叠层', '视角透镜'],
    topic: '文件视角',
    lens: '文件 / 链接器 / 装载器',
  },
  {
    id: '03',
    shortTitle: '编译',
    title: '从 C 到机器码：编译',
    question: '一行 C 如何变成带重定位的 .o？',
    summary:
      '沿着预处理、编译、汇编、目标文件四栏，观察宏消失、字符串进入 .rodata、call 指令留下重定位占位；对比 -O0 与 -O2，并用完整 ELF 布局图收束。',
    highlights: ['四栏流水线', '-O0 / -O2 对比', '指令字节联动'],
    topic: '生成、链接与布局',
    lens: '编译器 / 链接器',
  },
  {
    id: '04',
    shortTitle: '静态链接',
    title: '静态链接：符号决议与重定位',
    question: '多个 .o 和归档如何合成可执行文件？',
    summary:
      '在链接工作台里合并符号、按需从 .a 抽取成员、合并同名输入节，并逐条执行重定位“打补丁”。',
    highlights: ['链接工作台', '归档成员提取', '重定位补丁动画'],
    topic: '生成、链接与布局',
    lens: '链接器',
  },
  {
    id: '05',
    shortTitle: '链接脚本',
    title: '链接控制脚本：谁决定地址与布局',
    question: '.text 为什么在这个地址？脚本如何影响节与段？',
    summary:
      '通过“布局沙盘”对比默认脚本与自定义 MEMORY / SECTIONS / PHDRS / AT>，理解输入节、输出节、VMA/LMA 与段的生成。',
    highlights: ['布局沙盘', '默认脚本 vs 自定义脚本', 'VMA / LMA 与 AT>', '脚本 ≠ 版本脚本'],
    topic: '生成、链接与布局',
    lens: '链接器',
  },
  {
    id: '06',
    shortTitle: '装载',
    title: '装载：从文件到进程',
    question: '内核如何把 PT_LOAD 映射进地址空间并交给 CPU？',
    summary:
      '围绕 tiny_flat 讲清 execve：内核只看程序头，把 3 个 PT_LOAD 映射成 VMA、准备初始栈与寄存器，再从 e_entry 完成第一次取指；在 2D / 3D 内存剧场里一次看全 11 个装载步骤。',
    highlights: ['tiny_flat 装载单图', '3D 剧场自由视角', 'PT_LOAD → VMA', '首取指与 TLB'],
    topic: '装载与内存剧场',
    lens: '装载器 / 运行时',
  },
  {
    id: '07',
    shortTitle: '动态链接',
    title: '动态链接',
    question: 'ld.so 如何靠 PLT/GOT、SONAME 与版本表完成第一次外部调用？',
    summary:
      '只用一组真实样本 greet_lazy + libgreet.so.1：用第 2 章 Linking view 风格的内存结构图与 9 步连线看 PLT/GOT 首次解析与回填 GOT，并沿 DT_NEEDED、DT_RUNPATH、VERNEED / VERDEF 找到并核对共享库。',
    highlights: [
      '9 步 PLT / GOT 解析结构',
      'GOT 回填与 RELRO',
      'SONAME / RUNPATH 链',
      'VERNEED ↔ VERDEF',
    ],
    topic: '动态链接与 SONAME',
    lens: '动态链接器',
  },
  {
    id: '08',
    shortTitle: '运行时接力',
    title: '运行时接力：从 _start 到退出',
    question: 'main 前后发生了什么？TLS 在哪里？',
    summary:
      '沿真实 runtime 走完 _start → __libc_start_main → TLS → init_array → main → exit → atexit → fini_array → _exit，再用 runtime_order 对照优先级与 atexit LIFO，并在 TLS 实验室对比 initial-exec 与 global-dynamic 的真实 GOT 证据。',
    highlights: ['调用堆栈时间线', 'init / fini 与 atexit 顺序', '双线程 TLS 对比', 'IE / GD 真实证据'],
    topic: '运行时与安全',
    lens: '运行时 / 进程',
  },
  {
    id: '09',
    shortTitle: '安全与调试',
    title: '安全、调试与 ELF 家族',
    question: 'RELRO / NX / PIE 如何从字段看出来？',
    summary:
      '先看全貌，再用证据链解释加固徽章，对同一个 runtime 的四个变体做 strip 与 .gnu_debuglink 实验，并在家族图鉴中对比 ET_REL、ET_EXEC、ET_DYN 与调试文件。',
    highlights: ['加固仪表盘', 'strip 实验室', 'ELF 家族图鉴', '工具安全提醒'],
    topic: '运行时与安全',
    lens: '安全 / 调试器',
  },
  {
    id: '10',
    shortTitle: '综合实验室',
    title: '综合实验室',
    question: '我能不能独立读懂一个 ELF？',
    summary:
      '把前九章接成“Hello 的一生”15 站总时间线，用视角透镜自由探索本地 ELF，再用挑战模式与命令速查检验和收束。',
    highlights: ['先看全貌', 'Hello 的一生', '自由探索', '挑战模式', '命令速查'],
    topic: '综合与发布',
    lens: '全视角',
  },
];

export const pipelineStages = [
  'C 源码',
  '预处理 .i',
  '编译 .s',
  '汇编 .o',
  '静态链接',
  '链接脚本布局',
  'ELF',
  '装载',
  '动态链接',
  '运行 / 退出',
] as const;

export function getChapter(id: string | undefined): ChapterDefinition | undefined {
  return chapters.find((chapter) => chapter.id === id);
}

export function getAdjacentChapters(id: string): {
  previous?: ChapterDefinition;
  next?: ChapterDefinition;
} {
  const index = chapters.findIndex((chapter) => chapter.id === id);
  if (index === -1) return {};
  return {
    previous: index > 0 ? chapters[index - 1] : undefined,
    next: index < chapters.length - 1 ? chapters[index + 1] : undefined,
  };
}
