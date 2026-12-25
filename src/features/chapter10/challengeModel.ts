export type ChallengeQuestion = {
  id: string;
  chapterId: string;
  chapterLabel: string;
  chapterHref: string;
  timelineEventId?: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};

export type ChallengeTask = {
  id: 'timeline-load' | 'explorer-security';
  title: string;
  description: string;
  hint: string;
  chapterId: string;
  chapterLabel: string;
  chapterHref: string;
  action: 'timeline' | 'explorer';
  actionLabel: string;
};

export const CHALLENGE_QUESTIONS: ChallengeQuestion[] = [
  {
    id: 'q-section-segment',
    chapterId: '02',
    chapterLabel: '第 2 章 · 节、段与符号',
    chapterHref: '/ch/02?artifact=hello%2Fhello_pie',
    timelineEventId: 'elf',
    prompt: '关于 section 与 segment，下面哪种说法正确？',
    options: [
      'section 给内核装载器看，segment 给链接器看，两者一一对应',
      'segment 是内核装载视图（如 PT_LOAD），section 主要给链接器 / 调试器；两者可重叠，但不是一一对应',
      '每个 section 都会被单独映射成一个页',
      '.bss 是 SHT_PROGBITS，文件里存满了 0',
    ],
    correctIndex: 1,
    explanation:
      'hello_pie 有 37 个节，但内核只看 13 个程序头里的 4 个 PT_LOAD；一个 PT_LOAD 覆盖多个节（RX 段就覆盖 .init、.plt、.plt.sec、.text、.fini），同一批字节在两种视图里被重新归类。.bss 是 SHT_NOBITS，文件里没有内容。',
  },
  {
    id: 'q-bss',
    chapterId: '02',
    chapterLabel: '第 2 章 · 节、段与符号',
    chapterHref: '/ch/02?artifact=hello%2Fhello_pie',
    timelineEventId: 'elf',
    prompt: '为什么 .bss 通常不占文件空间？',
    options: [
      '因为链接器把它删掉了',
      '因为它是只读的，被放进 .rodata 后面',
      '它标记为 SHT_NOBITS，文件里没有内容；装载时按 p_memsz − p_filesz 补零',
      '因为它只存在于共享库里',
    ],
    correctIndex: 2,
    explanation:
      'hello_pie 的 .bss 从 vaddr 0x4010 开始、大小 8 B，节头里 sh_type=SHT_NOBITS、没有文件偏移；PT_LOAD[5] 的 filesz 0x258、memsz 0x260，差出来的 8 B 就是 .bss。tiny_flat 同理：.bss 0x40 B + 对齐空隙构成 PT_LOAD[2] 的 memsz − filesz = 0x48。',
  },
  {
    id: 'q-hello-o-reloc',
    chapterId: '03',
    chapterLabel: '第 3 章 · 编译流水线',
    chapterHref: '/ch/03?artifact=hello%2Fhello.o',
    timelineEventId: 'object',
    prompt: '在 hello.o 的 .rela.text 里，对 puts 的调用留下哪条重定位？',
    options: [
      'R_X86_64_PLT32 puts',
      'R_X86_64_JUMP_SLOT puts',
      'R_X86_64_RELATIVE（addend 0x1140）',
      '没有任何重定位，因为 puts 在 libc 中',
    ],
    correctIndex: 0,
    explanation:
      'hello.o 的 .rela.text 有两条：R_X86_64_PC32 .rodata @ 偏移 0xb，以及 R_X86_64_PLT32 puts @ 偏移 0x13。链接成 hello_pie 后，后者解析到 .plt.sec 桩 0x1050；动态阶段的 R_X86_64_JUMP_SLOT puts@GLIBC_2.2.5 @ GOT 0x3fd0 出现在 .rela.plt。',
  },
  {
    id: 'q-tiny-data-vma',
    chapterId: '05',
    chapterLabel: '第 5 章 · 链接脚本',
    chapterHref: '/ch/05',
    timelineEventId: 'layout',
    prompt: '在 tiny_flat 的 link_flat.ld 里，.data 的 VMA 与 LMA 是？',
    options: [
      'VMA 0x400000，LMA 0x402000',
      'VMA 0x401000，LMA 0x401000',
      'VMA 0x402000，LMA 0x402000（脚本没有 AT>，所以 LMA = VMA）',
      'VMA 0x402000，LMA 0x410000',
    ],
    correctIndex: 2,
    explanation:
      '脚本里 RAM (rw) : ORIGIN = 0x402000，.data 放在 > RAM；因为没有 AT> 规定装载地址，LMA 等于 VMA 0x402000（tiny_flat 的 .data 真实 addr 就是 0x402000）。tiny_lma 才用 AT> 把 LMA 放到 ROM 0x410000。',
  },
  {
    id: 'q-script-vs-version',
    chapterId: '05',
    chapterLabel: '第 5 章 · 链接脚本',
    chapterHref: '/ch/05',
    timelineEventId: 'layout',
    prompt: '-T link.ld 与 --version-script greet.map 的区别是？',
    options: [
      '两者都是链接控制脚本，只是文件名不同',
      '-T 控制输出节 / 段 / 地址布局；--version-script 控制动态符号的版本节点与导出',
      '--version-script 决定 .text 的虚拟地址',
      '-T 只用于 strip，--version-script 只用于静态链接',
    ],
    correctIndex: 1,
    explanation:
      '-T 是链接控制脚本（MEMORY / SECTIONS / PHDRS / AT>，第 5 章），link_flat.ld 把 .text 放在 0x400000、.data 放在 0x402000；--version-script 是符号版本脚本（GREET_1.0 / GREET_2.0，第 7 章），只影响 .gnu.version*、导出与版本匹配，不决定节地址。',
  },
  {
    id: 'q-greet-plt-got',
    chapterId: '07',
    chapterLabel: '第 7 章 · 动态链接',
    chapterHref: '/ch/07',
    timelineEventId: 'dynamic',
    prompt: '在 greet 里，greet@GREET_1.0 的 JUMP_SLOT 对应的 GOT 槽与 .plt.sec 桩地址是？',
    options: [
      'GOT 0x3fc0 · .plt.sec 0x1070',
      'GOT 0x3fd0 · .plt.sec 0x1070',
      'GOT 0x3fc8 · .plt.sec 0x1080',
      'GOT 0x3fb8 · .plt.sec 0x1050',
    ],
    correctIndex: 0,
    explanation:
      'greet 的 .rela.plt 有三条：greet@GREET_1.0 → GOT 0x3fc0（.plt.sec 0x1070）、printf@GLIBC_2.2.5 → GOT 0x3fc8（0x1080）、greet_version@GREET_1.0 → GOT 0x3fd0（0x1090）。PLT0 在 0x1020，GOT.PLT 起于 0x3fb8。',
  },
  {
    id: 'q-soname',
    chapterId: '07',
    chapterLabel: '第 7 章 · 动态链接',
    chapterHref: '/ch/07',
    timelineEventId: 'dynamic',
    prompt: '库有 DT_SONAME=libgreet.so.1 时，SONAME、DT_NEEDED 与 libgreet.so 符号链接的关系是？',
    options: [
      'DT_NEEDED 记录构建时 -lgreet 用到的符号链接文件名 libgreet.so',
      '链接器把 SONAME 写入消费者的 DT_NEEDED；运行时 ld.so 按 SONAME（或文件名）找库，libgreet.so 符号链接只是构建期便利',
      'SONAME 是运行时的绝对路径，ld.so 直接打开它，不需要搜索',
      '删除 libgreet.so 符号链接后，已链接的程序运行时一定找不到库',
    ],
    correctIndex: 1,
    explanation:
      'libgreet.so.1 的 DT_SONAME 是 libgreet.so.1；greet 的 DT_NEEDED 记录 libgreet.so.1，而不是 libgreet.so。libgreet.so → libgreet.so.1 的符号链接只为链接期 -lgreet 服务；运行时搜索按 DT_RPATH / LD_LIBRARY_PATH / DT_RUNPATH / ld.so.cache / 默认目录进行，只有未设 RUNPATH 的 RPATH 才优先于 LD_LIBRARY_PATH（第 7 章 SearchLab）。',
  },
  {
    id: 'q-aslr-entry',
    chapterId: '06',
    chapterLabel: '第 6 章 · 装载与内存剧场',
    chapterHref: '/ch/06',
    timelineEventId: 'load',
    prompt: '带 PT_INTERP 的 PIE 可执行文件（如 hello_pie）在 ASLR 下，入口地址是？',
    options: [
      '固定为 ELF 头里的 e_entry 0x1060',
      'load_bias + e_entry，load_bias 每次运行由内核随机选择',
      'e_entry 会被 ld.so 改写为 libc 地址',
      '等于 .text 的文件偏移 0x1060，与装载基址无关',
    ],
    correctIndex: 1,
    explanation:
      'hello_pie 是 ET_DYN + PT_INTERP + DF_1_PIE；内核为它选一个 load_bias（本章演示固定 0x555555554000，真实运行时随机），入口 = load_bias + e_entry = load_bias + 0x1060。no-PIE 的 greet_nopie 才是固定入口 0x401090。',
  },
  {
    id: 'q-relative-calc',
    chapterId: '07',
    chapterLabel: '第 7 章 · 动态链接',
    chapterHref: '/ch/07',
    timelineEventId: 'init',
    prompt:
      'R_X86_64_RELATIVE 重定位：写槽 0x3db8、addend 0x1140。若 load_bias = 0x555555554000，装载器写入的 8 字节值是？',
    options: ['0x1140', '0x555555555140', '0x555555554000', '0x555555553db8'],
    correctIndex: 1,
    explanation:
      'R_X86_64_RELATIVE 计算 B + A：load_bias + addend = 0x555555554000 + 0x1140 = 0x555555555140，即演示基址下 frame_dummy 的地址。槽 0x3db8 正是 hello_pie 的 .init_array[0]。',
  },
  {
    id: 'q-start-rdi',
    chapterId: '08',
    chapterLabel: '第 8 章 · 运行时接力',
    chapterHref: '/ch/08',
    timelineEventId: 'start',
    prompt: '在 hello_pie 的 _start 里，进入 __libc_start_main 之前，main 的地址放在哪个寄存器？',
    options: ['rdi', 'rsi', 'rdx', 'r9'],
    correctIndex: 0,
    explanation:
      '_start 用 lea rdi,[rip+0xca] 得到 main=0x1149；rsi=argc，rdx=argv，rcx=init(0)，r8=fini(0)，r9=rtld_fini，然后 call QWORD PTR [GOT 0x3fd8] → __libc_start_main@GLIBC_2.34。glibc 内部细节是参考实现。',
  },
  {
    id: 'q-init-order',
    chapterId: '08',
    chapterLabel: '第 8 章 · 运行时接力',
    chapterHref: '/ch/08',
    timelineEventId: 'init',
    prompt: '关于 runtime 样本（第 8 章真实产物）的初始化 / 退出顺序，哪一项与真实 stdout 一致？',
    options: [
      'main → before_main → atexit → after_main',
      'before_main → main → atexit → after_main',
      'after_main → main → before_main → atexit',
      'before_main → atexit → main → after_main',
    ],
    correctIndex: 1,
    explanation:
      '.init_array 在 main 之前按正序执行：frame_dummy、before_main，第一行真实输出是 [ctor] before main；main 返回后 exit 先跑 atexit 处理器，最后 .fini_array 逆序执行 after_main，输出 [dtor] after main。',
  },
  {
    id: 'q-fortify',
    chapterId: '09',
    chapterLabel: '第 9 章 · 安全与调试',
    chapterHref: '/ch/09',
    timelineEventId: 'security',
    prompt: '哪个真实证据能支持 greet_hardened 启用了 FORTIFY？',
    options: [
      'PT_GNU_STACK 的 p_flags 没有 X 位',
      'DT_NEEDED 里有 libc.so.6',
      '符号表 / 动态符号表引用 __printf_chk@GLIBC_2.3.4，且 .rela.plt 有它的 JUMP_SLOT（GOT 0x3fd0）',
      '文件里有 .symtab',
    ],
    correctIndex: 2,
    explanation:
      'FORTIFY 启发式查找 __*_chk 符号。greet_hardened 用 -O2 -D_FORTIFY_SOURCE=2 编译，真实引用 __printf_chk@GLIBC_2.3.4（GOT 0x3fd0）与 __stack_chk_fail@GLIBC_2.4（GOT 0x3fc0，用于栈保护）。PT_GNU_STACK 无 X 是 NX，不是 FORTIFY。',
  },
  {
    id: 'q-strip',
    chapterId: '09',
    chapterLabel: '第 9 章 · 安全与调试',
    chapterHref: '/ch/09',
    timelineEventId: 'debug',
    prompt: 'strip --strip-all runtime 得到的 runtime_stripped 仍然保留什么？',
    options: [
      '.symtab 与 .debug_* 都还在',
      '.dynsym（动态符号）保留，.symtab 与 .debug_* 被删除',
      '.dynsym 也被删除，所以不能再运行',
      '只保留 .gnu_debuglink',
    ],
    correctIndex: 1,
    explanation:
      'runtime_stripped 14,616 B（原 18,000 B）：.symtab 不存在、.debug_* 0 个，但 .dynsym 仍保留 9 项（含 printf@GLIBC_2.2.5、__libc_start_main@GLIBC_2.34），运行 stdout 与 runtime 完全一致。.gnu_debuglink 只在 runtime_debuglink 变体里出现。',
  },
];

export const CHALLENGE_TASKS: ChallengeTask[] = [
  {
    id: 'timeline-load',
    title: '在“Hello 的一生”里走到“装载”这一步',
    description:
      '找到第 7 站「execve：PT_LOAD 变成地址空间里的 4 段映射」，确认演示基址 load_bias 与 e_entry 0x1060 如何得到入口地址。',
    hint: '在总时间线点击“装载”阶段点，或从“ELF 成品”连续按下一步。',
    chapterId: '06',
    chapterLabel: '第 6 章 · 装载与内存剧场',
    chapterHref: '/ch/06',
    action: 'timeline',
    actionLabel: '去总时间线 · 装载',
  },
  {
    id: 'explorer-security',
    title: '在自由探索中解析任意 ELF，并打开“安全 / 加固”透镜',
    description:
      '可以点一个内置真实样本（如 greet_hardened），也可以上传本地 ELF；解析成功后切换到“安全 / 加固”透镜即完成。',
    hint: '上传只在本机浏览器解析，不会发送到服务器；最大 64 MB，超过 1 MB 的文件会放进 Web Worker。',
    chapterId: '09',
    chapterLabel: '第 9 章 · 安全与调试',
    chapterHref: '/ch/09',
    action: 'explorer',
    actionLabel: '去自由探索',
  },
];

export const CHALLENGE_TOTAL = CHALLENGE_QUESTIONS.length + CHALLENGE_TASKS.length;
export const CHALLENGE_STORAGE_KEY = 'elf-anim:challenge:v1';

export type ChallengeProgress = {
  answers: Record<string, number>;
  tasks: string[];
};

const TASK_IDS = new Set(CHALLENGE_TASKS.map((task) => task.id));
const QUESTION_BY_ID = new Map(CHALLENGE_QUESTIONS.map((question) => [question.id, question]));

export function emptyChallengeProgress(): ChallengeProgress {
  return { answers: {}, tasks: [] };
}

export function loadChallengeProgress(): ChallengeProgress {
  try {
    const raw = window.localStorage.getItem(CHALLENGE_STORAGE_KEY);
    if (!raw) return emptyChallengeProgress();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptyChallengeProgress();
    const record = parsed as { answers?: unknown; tasks?: unknown };
    const answers: Record<string, number> = {};
    if (record.answers && typeof record.answers === 'object') {
      for (const [id, value] of Object.entries(record.answers as Record<string, unknown>)) {
        const question = QUESTION_BY_ID.get(id);
        if (question && typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < question.options.length) {
          answers[id] = value;
        }
      }
    }
    const tasks = Array.isArray(record.tasks)
      ? Array.from(new Set(record.tasks.filter((item): item is string => typeof item === 'string' && TASK_IDS.has(item as ChallengeTask['id'])))) as ChallengeTask['id'][]
      : [];
    return { answers, tasks };
  } catch {
    return emptyChallengeProgress();
  }
}

export function saveChallengeProgress(progress: ChallengeProgress): void {
  try {
    window.localStorage.setItem(CHALLENGE_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // localStorage 不可用（隐私模式 / 配额）时，进度退化为本次会话内存状态。
  }
}

export function resetChallengeProgress(): ChallengeProgress {
  try {
    window.localStorage.removeItem(CHALLENGE_STORAGE_KEY);
  } catch {
    // ignore
  }
  return emptyChallengeProgress();
}

export function isQuestionCorrect(question: ChallengeQuestion, choice: number | undefined): boolean {
  return choice !== undefined && choice === question.correctIndex;
}

export type ChallengeSummary = {
  total: number;
  answered: number;
  correct: number;
  tasksDone: number;
  completed: number;
  finished: boolean;
};

export function summarizeChallenge(progress: ChallengeProgress): ChallengeSummary {
  const questions = CHALLENGE_QUESTIONS;
  const answered = questions.filter((question) => progress.answers[question.id] !== undefined).length;
  const correct = questions.filter((question) =>
    isQuestionCorrect(question, progress.answers[question.id]),
  ).length;
  const tasksDone = CHALLENGE_TASKS.filter((task) => progress.tasks.includes(task.id)).length;
  const completed = correct + tasksDone;
  return {
    total: CHALLENGE_TOTAL,
    answered,
    correct,
    tasksDone,
    completed,
    finished: completed === CHALLENGE_TOTAL,
  };
}
