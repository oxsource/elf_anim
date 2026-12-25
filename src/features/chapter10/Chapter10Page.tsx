import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  ListChecks,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
} from 'lucide-react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel } from '../../components/Feedback';
import { ChallengeMode } from './ChallengeMode';
import { CheatSheet } from './CheatSheet';
import { FreeExplorer } from './FreeExplorer';
import { LifeTimeline, type TimelineJumpRequest } from './LifeTimeline';
import { scrollToSection } from './navigation';
import {
  loadChallengeProgress,
  resetChallengeProgress,
  saveChallengeProgress,
  type ChallengeProgress,
  type ChallengeTask,
} from './challengeModel';
import { useCapstoneData } from './useCapstoneData';

const CHALLENGE_TASK_BY_EVENT: Record<string, ChallengeTask['id']> = {
  load: 'timeline-load',
};

export function Chapter10Page() {
  const state = useCapstoneData();
  const [progress, setProgress] = useState<ChallengeProgress>(() => loadChallengeProgress());
  const [jumpRequest, setJumpRequest] = useState<TimelineJumpRequest>(null);

  useEffect(() => {
    saveChallengeProgress(progress);
  }, [progress]);

  const markTask = useCallback((taskId: ChallengeTask['id']) => {
    setProgress((previous) =>
      previous.tasks.includes(taskId) ? previous : { ...previous, tasks: [...previous.tasks, taskId] },
    );
  }, []);

  const handleEventVisit = useCallback(
    (eventId: string) => {
      const taskId = CHALLENGE_TASK_BY_EVENT[eventId];
      if (taskId) markTask(taskId);
    },
    [markTask],
  );

  const handleSecurityViewed = useCallback(() => {
    markTask('explorer-security');
  }, [markTask]);

  const handleAnswer = useCallback((questionId: string, choice: number) => {
    setProgress((previous) => ({
      ...previous,
      answers: { ...previous.answers, [questionId]: choice },
    }));
  }, []);

  const handleReset = useCallback(() => {
    setProgress(resetChallengeProgress());
  }, []);

  const handleJumpToEvent = useCallback((eventId: string) => {
    setJumpRequest((previous) => ({ eventId, nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);

  const handleTaskAction = useCallback((action: ChallengeTask['action']) => {
    scrollToSection(action === 'timeline' ? 'life-timeline' : 'free-explorer');
  }, []);

  return (
    <article className="mx-auto max-w-6xl" data-testid="chapter10-page">
      <ChapterHeader
        chapterId="10"
        note="总时间线全部由前九章的真实产物与运行记录拼成（无新增样本：仍为 6 家族 / 52 产物 / 46 ELF）；PIE 演示基址、内核与 glibc 内部流程、双线程 TLS 等教学模拟 / 参考实现继续逐项标注。自由探索只在本机浏览器解析，不上传任何文件；仅支持 Linux x86-64 ELF64 小端。"
      />

      <section className="panel mt-8 overflow-hidden p-5 sm:p-6" data-testid="chapter10-intro">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-rodata/35 bg-rodata/10 px-2.5 py-1 font-mono text-[10px] text-rodata">
            M6 · 综合与发布
          </span>
          <span className="rounded-full border border-code/35 bg-code/10 px-2.5 py-1 font-mono text-[10px] text-code">
            15 站总时间线
          </span>
          <span className="rounded-full border border-data/35 bg-data/10 px-2.5 py-1 font-mono text-[10px] text-data">
            本地 ELF 上传 · 不上传服务器
          </span>
          <span className="rounded-full border border-bss/35 bg-bss/10 px-2.5 py-1 font-mono text-[10px] text-bss">
            13 道选择题 + 2 个操作任务
          </span>
          <span className="mono-chip">
            真实样本 {state.status === 'ready' ? state.data.elfCount : 46} 个 ELF · 6 家族
          </span>
        </div>

        <h2 className="mt-4 text-balance text-2xl font-semibold leading-tight tracking-tight text-paper">
          现在，把九章拼成一次完整的阅读
        </h2>
        <p className="mt-3 max-w-4xl text-[13.5px] leading-7 text-muted">
          第 1–9 章像九台显微镜，各自对着一份 ELF 的一个切面：ELF 头、节与段、编译流水线、静态链接、链接脚本、装载、动态链接、运行时与安全。
          本章先沿着“Hello 的一生”走 15 站，让文件面板、地址空间面板与调用栈面板同步变化，再用视角透镜切换读法；然后把同样的透镜交给
          <span className="text-paper">你自己的 ELF</span>：上传一个本地文件（只在浏览器内解析）或点内置真实样本；最后用 13 道选择题与 2 个操作任务检查是否真的读懂。
        </p>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { icon: Compass, title: 'Hello 的一生', detail: '15 站 · 文件 / 地址空间 / 调用栈三联面板 · 6 个视角透镜', target: 'life-timeline', tone: 'text-code border-code/30 bg-code/5' },
            { icon: ShieldCheck, title: '自由探索', detail: '本地上传或内置样本 · 头部 / 节 / 段 / 符号 / 重定位 / 动态 / 版本 / 加固', target: 'free-explorer', tone: 'text-data border-data/30 bg-data/5' },
            { icon: ListChecks, title: '挑战模式', detail: '13 道选择题 + 2 个操作任务 · 答错回到章节或时间线步骤', target: 'challenge', tone: 'text-rodata border-rodata/30 bg-rodata/5' },
            { icon: TerminalSquare, title: '命令速查', detail: 'readelf / objdump / nm / ldd / strace / strip / objcopy + 规范链接', target: 'cheatsheet', tone: 'text-dyn border-dyn/30 bg-dyn/5' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.target}
                type="button"
                data-testid={`chapter10-nav-${item.target}`}
                onClick={() => scrollToSection(item.target)}
                className={`rounded-2xl border px-3.5 py-3 text-left transition-colors hover:bg-surface-2/60 ${item.tone}`}
              >
                <span className="flex items-center gap-2 font-mono text-[11.5px] font-semibold">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {item.title}
                </span>
                <span className="mt-1.5 block text-[11.5px] leading-5 text-muted">{item.detail}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-[11.5px] leading-5 text-muted">
          <Sparkles className="h-3.5 w-3.5 text-code" aria-hidden="true" />
          <span>
            建议路线：先走完总时间线（约 3 分钟，或按键盘 ← / → 手动单步）→ 自由探索一个内置样本 → 挑战模式 → 卡住时查速查表或回到对应章节。
          </span>
        </div>
      </section>

      <div className="mt-5">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 hello / pipeline / tiny 的真实样本与源码，组装 15 站时间线…" />
        )}
        {state.status === 'error' && (
          <ErrorPanel
            title="总时间线加载失败"
            message={state.message}
            action={
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl border border-line bg-surface/70 px-3.5 py-2 text-[12px] text-paper transition-colors hover:border-code/40"
              >
                重新加载页面
              </button>
            }
          />
        )}
        {state.status === 'ready' && (
          <LifeTimeline
            data={state.data}
            onEventVisit={handleEventVisit}
            jumpRequest={jumpRequest}
          />
        )}
      </div>

      <div className="mt-5">
        <FreeExplorer onSecurityViewed={handleSecurityViewed} />
      </div>

      <div className="mt-5">
        <ChallengeMode
          progress={progress}
          onAnswer={handleAnswer}
          onReset={handleReset}
          onJumpToEvent={handleJumpToEvent}
          onTaskAction={handleTaskAction}
        />
      </div>

      <div className="mt-5">
        <CheatSheet />
      </div>

      <nav className="mt-6 flex flex-wrap items-center justify-between gap-3 pb-4" aria-label="章节导航">
        <Link
          to="/ch/09"
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-4 py-2.5 text-[13px] text-paper transition-colors hover:border-code/40 hover:text-code"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          第 9 章 · 安全、调试与 ELF 家族
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-xl border border-code/35 bg-code/10 px-4 py-2.5 text-[13px] font-medium text-code transition-colors hover:bg-code/15"
        >
          回到课程地图 · 感谢走完这一程
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </nav>
    </article>
  );
}
