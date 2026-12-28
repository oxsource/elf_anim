import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel } from '../../components/Feedback';
import { Chapter10Summary } from './Chapter10Summary';
import { CheatSheet } from './CheatSheet';
import { LifeTimeline } from './LifeTimeline';
import { OverviewSection } from './OverviewSection';
import { useCapstoneData } from './useCapstoneData';

export function Chapter10Page() {
  const state = useCapstoneData();

  return (
    <article className="mx-auto max-w-6xl" data-testid="chapter10-page">
      <ChapterHeader
        chapterId="10"
        note="总时间线由前九章的真实产物与运行记录拼成；PIE 演示基址、内核与 glibc 内部流程等教学模拟 / 参考实现继续逐项标注。页面只读取真实样本，不编译、不运行 ELF；文中的数字可用命令速查在本地逐项复验。"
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
        {state.status === 'ready' && <LifeTimeline data={state.data} />}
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
