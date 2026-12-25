import { useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Compass,
  ListChecks,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import {
  CHALLENGE_QUESTIONS,
  CHALLENGE_TASKS,
  isQuestionCorrect,
  summarizeChallenge,
  type ChallengeProgress,
  type ChallengeTask,
} from './challengeModel';

export function ChallengeMode({
  progress,
  onAnswer,
  onReset,
  onJumpToEvent,
  onTaskAction,
}: {
  progress: ChallengeProgress;
  onAnswer: (questionId: string, choice: number) => void;
  onReset: () => void;
  onJumpToEvent?: (eventId: string) => void;
  onTaskAction?: (action: ChallengeTask['action']) => void;
}) {
  const [current, setCurrent] = useState(0);
  const question = CHALLENGE_QUESTIONS[current];
  const selected = progress.answers[question.id];
  const answered = selected !== undefined;
  const correct = isQuestionCorrect(question, selected);
  const summary = summarizeChallenge(progress);
  const progressPercent = Math.round((summary.completed / summary.total) * 100);

  return (
    <section
      id="challenge"
      className="panel scroll-mt-24 overflow-hidden p-5 sm:p-6"
      data-testid="challenge-mode"
      aria-label="挑战模式"
    >
      <SectionHeading
        eyebrow="Challenge mode"
        title="挑战模式：13 道选择题 + 2 个操作任务"
        description="题目全部基于本仓库真实样本、真实字节与前面九章的交互。答错时不仅给出解释，还可以一键回到对应章节，或直接跳到“Hello 的一生”里的相关步骤；进度保存在本机 localStorage，刷新页面也不会丢。"
        right={
          <>
            <span className="rounded-full border border-code/35 bg-code/10 px-2.5 py-1 font-mono text-[10px] text-code" data-testid="challenge-progress">
              完成 {summary.completed} / {summary.total}
            </span>
            <span className="rounded-full border border-line bg-ink/60 px-2.5 py-1 font-mono text-[10px] text-muted">
              答对 {summary.correct} / {CHALLENGE_QUESTIONS.length} · 已作答 {summary.answered}
            </span>
          </>
        }
      />

      <div className="mt-4 rounded-2xl border border-line bg-ink/45 p-3.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted">
              <span data-testid="challenge-summary">
                答对 {summary.correct} / {CHALLENGE_QUESTIONS.length} · 任务 {summary.tasksDone} / {CHALLENGE_TASKS.length} · 完成 {summary.completed} / {summary.total}
              </span>
              <span>{progressPercent}%</span>
            </div>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={summary.total}
              aria-valuenow={summary.completed}
              aria-label="挑战完成进度"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-code to-rodata transition-all"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            data-testid="challenge-reset"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface/70 px-3 py-1.5 text-[11.5px] text-muted transition-colors hover:border-code/40 hover:text-paper"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            重置挑战
          </button>
        </div>
        {summary.finished && (
          <p
            className="mt-3 rounded-xl border border-rodata/35 bg-rodata/10 px-3 py-2 text-[12.5px] font-medium text-rodata"
            data-testid="challenge-finished"
          >
            全部完成！13 道选择题全部答对，2 个操作任务也已完成。可以重置后再挑战一次，或回到自由探索继续看别的 ELF。
          </p>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <div className="rounded-2xl border border-line bg-surface/55 p-4" data-testid="challenge-question-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full border border-code/35 bg-code/10 px-2.5 py-0.5 font-mono text-[10px] text-code" data-testid="challenge-question-counter">
              第 {current + 1} / {CHALLENGE_QUESTIONS.length} 题
            </span>
            <span className="mono-chip">{question.chapterLabel}</span>
          </div>
          <h3 className="mt-3 text-[15.5px] font-semibold leading-relaxed text-paper" data-testid="challenge-question-prompt">
            {question.prompt}
          </h3>

          <div className="mt-3.5 grid gap-2" role="group" aria-label="选项">
            {question.options.map((option, index) => {
              const isSelected = selected === index;
              const isCorrectOption = index === question.correctIndex;
              const reveal = answered;
              return (
                <button
                  key={option}
                  type="button"
                  data-testid={`challenge-option-${index}`}
                  aria-pressed={isSelected}
                  onClick={() => onAnswer(question.id, index)}
                  className={clsx(
                    'flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[12.5px] leading-6 transition-colors',
                    reveal && isCorrectOption
                      ? 'border-rodata/55 bg-rodata/10 text-paper'
                      : reveal && isSelected && !isCorrectOption
                        ? 'border-danger/55 bg-danger/10 text-paper'
                        : isSelected
                          ? 'border-code/55 bg-code/10 text-paper'
                          : 'border-line bg-ink/45 text-paper/90 hover:border-line-strong hover:bg-surface-2/60',
                  )}
                >
                  <span
                    className={clsx(
                      'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-bold',
                      reveal && isCorrectOption
                        ? 'border-rodata/60 bg-rodata/20 text-rodata'
                        : reveal && isSelected
                          ? 'border-danger/60 bg-danger/20 text-danger'
                          : isSelected
                            ? 'border-code/60 bg-code/20 text-code'
                            : 'border-line-strong text-muted',
                    )}
                    aria-hidden="true"
                  >
                    {String.fromCharCode(65 + index)}
                  </span>
                  <span className="min-w-0 flex-1">{option}</span>
                  {reveal && isCorrectOption && (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-rodata" aria-hidden="true" />
                  )}
                  {reveal && isSelected && !isCorrectOption && (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {answered && (
            <div
              className={clsx(
                'mt-3.5 rounded-xl border px-3.5 py-3',
                correct ? 'border-rodata/35 bg-rodata/5' : 'border-data/35 bg-data/5',
              )}
              data-testid="challenge-feedback"
              data-correct={correct ? 'true' : 'false'}
              role="status"
            >
              <p className={clsx('text-[12.5px] font-semibold', correct ? 'text-rodata' : 'text-data')}>
                {correct ? '回答正确 ✓' : `再想想：正确答案是 ${String.fromCharCode(65 + question.correctIndex)}`}
              </p>
              <p className="mt-1 text-[12px] leading-6 text-paper/85">{question.explanation}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Link
                  to={question.chapterHref}
                  data-testid="challenge-chapter-link"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-code/35 bg-code/10 px-2.5 py-1.5 text-[11.5px] font-medium text-code transition-colors hover:bg-code/15"
                >
                  回看 {question.chapterLabel}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                {question.timelineEventId && onJumpToEvent && (
                  <button
                    type="button"
                    data-testid="challenge-jump-step"
                    onClick={() => onJumpToEvent(question.timelineEventId!)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-data/35 bg-data/10 px-2.5 py-1.5 text-[11.5px] font-medium text-data transition-colors hover:bg-data/15"
                  >
                    <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                    在总时间线中查看这一步
                  </button>
                )}
                {!correct && (
                  <span className="text-[11px] text-muted">也可以直接点另一个选项再试一次。</span>
                )}
              </div>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="challenge-prev"
              onClick={() => setCurrent((index) => Math.max(0, index - 1))}
              disabled={current === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface/70 px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              上一题
            </button>
            <button
              type="button"
              data-testid="challenge-next-question"
              onClick={() => setCurrent((index) => Math.min(CHALLENGE_QUESTIONS.length - 1, index + 1))}
              disabled={current >= CHALLENGE_QUESTIONS.length - 1}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface/70 px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              下一题
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-line bg-ink/45 p-4" data-testid="challenge-navigator">
            <div className="flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-code" aria-hidden="true" />
              <h3 className="text-[13px] font-semibold text-paper">题目导航</h3>
            </div>
            <div className="mt-2.5 grid grid-cols-7 gap-1.5">
              {CHALLENGE_QUESTIONS.map((item, index) => {
                const answer = progress.answers[item.id];
                const itemCorrect = isQuestionCorrect(item, answer);
                const isCurrent = index === current;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`challenge-q-${index}`}
                    aria-label={`第 ${index + 1} 题${answer === undefined ? '（未作答）' : itemCorrect ? '（答对）' : '（答错）'}`}
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => setCurrent(index)}
                    className={clsx(
                      'flex h-8 items-center justify-center rounded-lg border font-mono text-[11px] transition-colors',
                      answer === undefined
                        ? 'border-line bg-surface/55 text-muted hover:border-line-strong hover:text-paper'
                        : itemCorrect
                          ? 'border-rodata/45 bg-rodata/10 text-rodata'
                          : 'border-danger/45 bg-danger/10 text-danger',
                      isCurrent && 'ring-2 ring-code/70 ring-offset-1 ring-offset-ink',
                    )}
                  >
                    {index + 1}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 font-mono text-[10px] leading-5 text-muted">
              绿色 = 答对 · 红色 = 已作答但答错 · 灰色 = 未作答
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-ink/45 p-4" data-testid="challenge-tasks">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-paper">操作任务 · {summary.tasksDone} / {CHALLENGE_TASKS.length}</h3>
              <span className="mono-chip">自动完成</span>
            </div>
            <div className="mt-2.5 space-y-2.5">
              {CHALLENGE_TASKS.map((task) => {
                const done = progress.tasks.includes(task.id);
                return (
                  <div
                    key={task.id}
                    data-testid={`challenge-task-card-${task.id}`}
                    className={clsx(
                      'rounded-xl border p-3',
                      done ? 'border-rodata/40 bg-rodata/5' : 'border-line/80 bg-surface/45',
                    )}
                  >
                    <div className="flex items-start gap-2">
                      {done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-rodata" aria-label="已完成" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-line-strong" aria-label="未完成" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-medium leading-5 text-paper">{task.title}</p>
                        <p className="mt-1 text-[11.5px] leading-5 text-muted">{task.description}</p>
                        <p className="mt-1 font-mono text-[10px] leading-5 text-muted">提示：{task.hint}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span
                            data-testid={`task-status-${task.id}`}
                            className={clsx(
                              'rounded-full border px-2 py-0.5 font-mono text-[9.5px]',
                              done
                                ? 'border-rodata/40 bg-rodata/10 text-rodata'
                                : 'border-line bg-ink/60 text-muted',
                            )}
                          >
                            {done ? '已完成 ✓' : '待完成'}
                          </span>
                          <button
                            type="button"
                            data-testid={`challenge-task-${task.id}`}
                            onClick={() => onTaskAction?.(task.action)}
                            className="inline-flex items-center gap-1 rounded-lg border border-data/35 bg-data/10 px-2.5 py-1 text-[11px] font-medium text-data transition-colors hover:bg-data/15"
                          >
                            {task.actionLabel}
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <Link
                            to={task.chapterHref}
                            className="text-[11px] font-medium text-code hover:underline"
                          >
                            {task.chapterLabel}
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
