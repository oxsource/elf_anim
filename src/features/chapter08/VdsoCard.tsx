import { useState } from 'react';
import clsx from 'clsx';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';

type Route = 'vdso' | 'syscall';

const ROUTES: Record<
  Route,
  { testId: string; label: string; title: string; badge: string; steps: string[]; summary: string }
> = {
  vdso: {
    testId: 'vdso-fast',
    label: 'clock_gettime → vDSO 快路径',
    title: 'vDSO：在用户态完成的“系统调用”',
    badge: 'fast path',
    steps: [
      '用户调用 clock_gettime(CLOCK_MONOTONIC, &ts)（glibc 包装函数）。',
      'glibc 已经在内核交给进程的 auxv 里读过 AT_SYSINFO_EHDR：它指向内核映射进用户地址空间的 vDSO。',
      '跳入 vDSO 里的 __vdso_clock_gettime（用户态代码，真实符号名随内核版本变化）。',
      '读取内核维护的时钟数据并返回：没有 syscall 指令，没有用户态 ↔ 内核态切换。',
    ],
    summary: '无 syscall · 无特权级切换 · 仍然受 ASLR 影响（vDSO 映射地址随机）',
  },
  syscall: {
    testId: 'vdso-slow',
    label: 'clock_gettime → syscall 慢路径',
    title: 'syscall：走内核入口的传统路径',
    badge: 'slow path',
    steps: [
      '用户调用 clock_gettime(CLOCK_MONOTONIC, &ts)。',
      '没有可用的 vDSO 实现，或代码/环境强制走系统调用回退（例如不支持的时钟或内核形态）。',
      '按 x86-64 约定把系统调用号 228（SYS_clock_gettime）放入 rax、参数放入 rdi/rsi，执行 syscall 指令。',
      'CPU 切换到内核态 → sys_clock_gettime 读取时间 → sysret 返回用户态并带回结果。',
    ],
    summary: 'syscall 指令 · 特权级切换 · 内核入口开销',
  },
};

export function VdsoCard() {
  const [route, setRoute] = useState<Route>('vdso');
  const current = ROUTES[route];
  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="vdso-card" aria-label="vDSO 与系统调用边界">
      <SectionHeading
        eyebrow="vDSO vs syscall"
        title="clock_gettime 什么时候不进入内核？"
        description="同样的时间查询，x86-64 Linux 通常让动态链接器/glibc 通过 auxv 里的 AT_SYSINFO_EHDR 找到内核映射的 vDSO，在用户态直接读时间；只有走 syscall 回退时才发生特权级切换。"
        right={
          <>
            <RealBadge>真实 ELF · AT_SYSINFO_EHDR 是 auxv 的真实键（见第 6 章）</RealBadge>
            <DemoBadge>参考实现 · vDSO 路径与内核入口示意</DemoBadge>
          </>
        }
      />
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="选择路径">
        {(Object.keys(ROUTES) as Route[]).map((key) => {
          const item = ROUTES[key];
          const active = key === route;
          return (
            <button
              key={key}
              type="button"
              data-testid={item.testId}
              aria-pressed={active}
              onClick={() => setRoute(key)}
              className={clsx(
                'rounded-xl border px-3 py-2 font-mono text-[11.5px] transition-colors',
                active
                  ? key === 'vdso'
                    ? 'border-rodata/50 bg-rodata/10 text-rodata'
                    : 'border-data/50 bg-data/10 text-data'
                  : 'border-line bg-ink/45 text-muted hover:border-line-strong hover:text-paper',
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3 rounded-2xl border border-line bg-ink/45 p-4" data-testid="vdso-status" data-route={route}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono text-[13px] font-semibold text-paper">{current.title}</h3>
          <span className="mono-chip">{current.badge}</span>
        </div>
        <ol className="mt-3 space-y-1.5" data-testid="vdso-steps">
          {current.steps.map((step, index) => (
            <li
              key={step}
              data-testid={`vdso-step-${index}`}
              className="flex items-start gap-2.5 rounded-lg border border-line/70 bg-surface/55 px-3 py-2 text-[12px] leading-5 text-paper/85"
            >
              <span className="mt-0.5 font-mono text-[10px] text-code">{index + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2.5 font-mono text-[10.5px] leading-5 text-muted" data-testid="vdso-summary">
          {current.summary}
        </p>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-muted">
        边界：vDSO 的具体符号、映射地址与内核实现随版本变化，这里只画路径，不编造地址或指令字节；auxv 中的 AT_SYSINFO_EHDR 是真实存在的键，可在第 6 章内存剧场查看初始栈与 auxv 的示意位置。
      </p>
    </section>
  );
}

const QUIZ_OPTIONS = [
  {
    id: 0,
    text: '__libc_start_main 先完成 libc 基础初始化与 TLS 建立，再运行 _init / .init_array，所以此刻 puts 已经可用。',
    correct: true,
  },
  {
    id: 1,
    text: '内核在跳到 _start 之前就已经把 libc 和 stdio 全部初始化完毕。',
    correct: false,
  },
  {
    id: 2,
    text: 'puts 不依赖 libc 的任何初始化，在进程生命周期的任何阶段调用都安全。',
    correct: false,
  },
] as const;

export function RuntimeQuiz() {
  const [selected, setSelected] = useState<number | null>(null);
  const choice = selected === null ? undefined : QUIZ_OPTIONS[selected];
  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="runtime-quiz" aria-label="运行时小测">
      <SectionHeading
        eyebrow="Check yourself"
        title="小测：before_main 里为什么能调用 puts，而更早的 printf 不行？"
        description="回看时间线第 4–7 步：TLS 初始化 → _init → .init_array → main。"
      />
      <div className="mt-4 space-y-2" role="group" aria-label="小测选项">
        {QUIZ_OPTIONS.map((option) => {
          const active = selected === option.id;
          return (
            <button
              key={option.id}
              type="button"
              data-testid={`quiz-option-${option.id}`}
              aria-pressed={active}
              onClick={() => setSelected(option.id)}
              className={clsx(
                'flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[12.5px] leading-5 transition-colors',
                active
                  ? option.correct
                    ? 'border-rodata/50 bg-rodata/10 text-paper'
                    : 'border-danger/50 bg-danger/10 text-paper'
                  : 'border-line bg-ink/45 text-muted hover:border-line-strong hover:text-paper',
              )}
            >
              <span className="mt-0.5 font-mono text-[10.5px] text-code">{String.fromCharCode(65 + option.id)}</span>
              <span>{option.text}</span>
            </button>
          );
        })}
      </div>
      {choice && (
        <p
          data-testid="quiz-feedback"
          data-correct={choice.correct ? 'true' : 'false'}
          className={clsx(
            'mt-3 rounded-xl border px-3 py-2.5 text-[12px] leading-6',
            choice.correct
              ? 'border-rodata/35 bg-rodata/10 text-paper/90'
              : 'border-danger/35 bg-danger/10 text-paper/90',
          )}
        >
          {choice.correct ? '回答正确。' : '再想想：'} 真实 runtime.output 里 <span className="font-mono">[ctor] before main</span> 能打印，是因为 glibc 已在 __libc_start_main 中初始化 libc/TLS 之后才调用 _init 与 .init_array。真正不能调用 printf 的是更早的阶段（例如 ld.so 重定位期间，或绕过 __libc_start_main 的裸入口）；如果直接调用 _exit 退出，则 atexit 和析构函数都不会运行。
        </p>
      )}
    </section>
  );
}
