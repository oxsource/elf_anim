import { useCallback, useEffect, useState } from 'react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel } from '../../components/Feedback';
import { ChallengeMode } from './ChallengeMode';
import { Chapter10Summary } from './Chapter10Summary';
import { CheatSheet } from './CheatSheet';
import { FreeExplorer } from './FreeExplorer';
import { OverviewSection } from './OverviewSection';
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
        note="总时间线由前九章的真实产物与运行记录拼成；PIE 演示基址、内核与 glibc 内部流程、双线程 TLS 等教学模拟 / 参考实现继续逐项标注。自由探索只在本机浏览器解析，不上传任何文件；仅支持 Linux x86-64 ELF64 小端。"
      />

      {state.status === 'ready' && (
        <div className="mt-5">
          <OverviewSection data={state.data} />
        </div>
      )}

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

      <div className="mt-5">
        {state.status === 'ready' && <Chapter10Summary data={state.data} />}
      </div>
    </article>
  );
}
