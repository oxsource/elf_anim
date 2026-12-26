import { useMemo, useState } from 'react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel } from '../../components/Feedback';
import { Chapter06Summary } from './Chapter06Summary';
import { LoaderFlow } from './LoaderFlow';
import { OverviewSection } from './OverviewSection';
import { buildLoaderTimeline } from './loaderModel';
import { useLoaderData, type LoaderData } from './useLoaderData';

export function Chapter06Page() {
  const state = useLoaderData();
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="06"
        note="真实样本 tiny_flat（静态 ET_EXEC，3 个 PT_LOAD）：程序头、权限、e_entry 与入口指令字节来自真实 ELF 与 readelf / objdump 记录；load_bias、栈、auxv、页表项、物理帧与 TLB 是页内教学模拟。全章只用这 1 个样本；2D SVG 是默认视图，3D 内存剧场按需懒加载，支持鼠标拖动旋转、滚轮缩放与平移。"
      />
      <div className="mt-8">
        {state.status === 'loading' && <LoadingPanel message="正在读取 tiny_flat 与程序头记录…" />}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <LoaderLab data={state.data} />}
      </div>
    </article>
  );
}

function LoaderLab({ data }: { data: LoaderData }) {
  const [aslr, setAslr] = useState(true);
  const [seed, setSeed] = useState(1);

  const timeline = useMemo(
    () => buildLoaderTimeline(data.spec.loader, { aslr, seed }),
    [data.spec, aslr, seed],
  );

  return (
    <div className="space-y-5">
      <OverviewSection data={data} />

      <LoaderFlow
        timeline={timeline}
        aslr={aslr}
        seed={seed}
        onToggleAslr={() => setAslr((value) => !value)}
        onReseed={() => setSeed((value) => (value >= 99999 ? 1 : value + 1))}
      />

      <Chapter06Summary data={data} />
    </div>
  );
}
