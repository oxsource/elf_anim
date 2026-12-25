export type MilestoneId = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6';

export type ChapterDefinition = {
  /** URL id, e.g. "00", "01", ... "10". */
  id: string;
  /** Short label used in navigation. */
  shortTitle: string;
  title: string;
  question: string;
  summary: string;
  highlights: string[];
  milestone: MilestoneId;
  lens?: string;
};

export const milestoneLabels: Record<MilestoneId, string> = {
  M1: 'M1 · 文件视角',
  M2: 'M2 · 生成、链接与布局',
  M3: 'M3 · 装载与内存剧场',
  M4: 'M4 · 动态链接与 SONAME',
  M5: 'M5 · 运行时与安全',
  M6: 'M6 · 综合与发布',
};

/** Chapters with a finished interactive page (the rest render the roadmap placeholder). */
export const readyChapterIds = [
  '00',
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
] as const;

export function isChapterReady(id: string): boolean {
  return (readyChapterIds as readonly string[]).includes(id);
}

export const chapters: ChapterDefinition[] = [
  {
    id: '00',
    shortTitle: '序章',
    title: '一张地图，多重视角',
    question: '这门课怎么走？同一个文件为什么有不同读法？',
    summary:
      '先建立整条链路的地图：源码如何变成文件，文件如何变成进程；以及链接器、内核、动态链接器和调试器各自读取 ELF 的哪一部分。',
    highlights: ['全链路地图', '视角矩阵', '示例程序家族'],
    milestone: 'M1',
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
    milestone: 'M1',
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
    milestone: 'M1',
    lens: '文件 / 链接器 / 装载器',
  },
  {
    id: '03',
    shortTitle: '编译流水线',
    title: '从 C 到机器码：编译流水线',
    question: '一行 C 如何变成带重定位的 .o？',
    summary:
      '沿着预处理、编译、汇编、目标文件四栏，观察宏消失、字符串进入 .rodata、call 指令留下重定位占位；对比 -O0 与 -O2。',
    highlights: ['四栏流水线', '-O0 / -O2 对比', '指令字节联动'],
    milestone: 'M2',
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
    milestone: 'M2',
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
    milestone: 'M2',
    lens: '链接器',
  },
  {
    id: '06',
    shortTitle: '装载',
    title: '装载：从文件到进程',
    question: '内核如何把段映射进地址空间？',
    summary:
      '进入 Three.js“内存剧场”：看 execve 映射 PT_LOAD、建立栈与 auxv，跟随第一次取指走查页表，触发缺页与 TLB，并切换 PIE / ASLR。',
    highlights: ['内存剧场', '4 级页表走查', '缺页与 TLB', 'ASLR / PIE 对比'],
    milestone: 'M3',
    lens: '装载器 / 运行时',
  },
  {
    id: '07',
    shortTitle: '动态链接',
    title: '动态链接：第一次调用 puts 与 SONAME 链',
    question: '为什么要绕 PLT/GOT？SONAME 如何决定加载谁？',
    summary:
      '在“电话交换台”看首次惰性绑定如何回填 GOT；用 SONAME 档案链区分构建期符号链接与运行期真正加载的库，并实验版本脚本与搜索路径。',
    highlights: ['PLT / GOT 调用流', 'lazy vs NOW', 'SONAME / NEEDED 链', '符号版本与搜索路径'],
    milestone: 'M4',
    lens: '动态链接器',
  },
  {
    id: '08',
    shortTitle: '运行时接力',
    title: '运行时接力：从 _start 到退出',
    question: 'main 前后发生了什么？TLS 在哪里？',
    summary:
      '单步调用栈与寄存器：_start → __libc_start_main → init_array → main → exit → fini_array；并排观察两个线程各自的 TLS 副本与 vDSO 路径。',
    highlights: ['调用栈时间线', 'init / fini 与 atexit', '双线程 TLS 对比', 'vDSO'],
    milestone: 'M5',
    lens: '运行时 / 进程',
  },
  {
    id: '09',
    shortTitle: '安全与调试',
    title: '安全、调试与 ELF 家族',
    question: 'RELRO / NX / PIE 如何从字段看出来？',
    summary:
      '用证据链解释加固徽章，做 strip 与独立调试信息实验，并在家族图鉴中对比 ET_REL、ET_EXEC、ET_DYN 等真实对象。',
    highlights: ['加固仪表盘', 'strip 实验室', 'Build ID 与调试信息', 'ELF 家族图鉴'],
    milestone: 'M5',
    lens: '安全 / 调试器',
  },
  {
    id: '10',
    shortTitle: '综合实验室',
    title: '综合实验室',
    question: '我能不能独立读懂一个 ELF？',
    summary:
      '把整条链路串成“Hello 的一生”，用视角透镜自由探索上传的本地 ELF，并在挑战模式中检验自己是否真的读懂了。',
    highlights: ['Hello 的一生', '上传本地 ELF', '视角透镜', '挑战模式'],
    milestone: 'M6',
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
