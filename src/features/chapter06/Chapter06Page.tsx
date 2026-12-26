import { useMemo, useState } from 'react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel } from '../../components/Feedback';
import { SourceMap } from '../../components/SourceMap';
import { Chapter06Summary } from './Chapter06Summary';
import { LoaderFlow } from './LoaderFlow';
import { buildLoaderSourceFile } from './loaderSourceMap';
import { OverviewSection } from './OverviewSection';
import { PageTableLab } from './PageTableLab';
import { buildLoaderTimeline } from './loaderModel';
import { useLoaderData, type LoaderData } from './useLoaderData';

export function Chapter06Page() {
  const state = useLoaderData();
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="06"
        note="真实样本 tiny.S → tiny_flat（静态主路径）与 hello_pie（动态对照）：程序头、权限、e_entry、节与入口指令字节来自真实 ELF 与 readelf / objdump 记录；load_bias、栈与 auxv 地址、页表项、物理帧和 TLB 是页内教学模拟，不执行真实机器码，也不是内核源码回放。2D SVG 是默认视图；3D 内存剧场按需懒加载，支持鼠标拖动旋转、滚轮缩放与平移。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 tiny.S、tiny_flat、hello_pie 与程序头记录…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <LoaderLab data={state.data} />}
      </div>
    </article>
  );
}

function LoaderLab({ data }: { data: LoaderData }) {
  const initialSpec = data.specs.find((spec) => spec.id === data.defaultId) ?? data.specs[0];
  const [artifactId, setArtifactId] = useState(initialSpec.id);
  const [aslr, setAslr] = useState(true);
  const [seed, setSeed] = useState(1);

  const current = data.specs.find((spec) => spec.id === artifactId) ?? initialSpec;
  const timeline = useMemo(
    () => buildLoaderTimeline(current.loader, { aslr, seed }),
    [current, aslr, seed],
  );
  const sourceMap = useMemo(() => {
    const flatSpec = data.specs.find((spec) => spec.id === 'tiny_flat') ?? data.specs[0];
    return buildLoaderSourceFile(flatSpec, data.sourceText);
  }, [data]);

  const selectArtifact = (id: string) => {
    if (id === current.id) return;
    setArtifactId(id);
  };

  return (
    <div className="space-y-5">
      <OverviewSection data={data} />

      <LoaderFlow
        data={data}
        current={current}
        timeline={timeline}
        aslr={aslr}
        seed={seed}
        onSelectArtifact={selectArtifact}
        onToggleAslr={() => setAslr((value) => !value)}
        onReseed={() => setSeed((value) => (value >= 99999 ? 1 : value + 1))}
      />

      <SourceMap
        eyebrow="03 · Source to ELF"
        title="源码到 ELF：tiny.S 的每一段落在哪个节与 PT_LOAD"
        description="左边是真实 src/tiny/tiny.S；点击源码行或右侧卡片，看它汇编进哪个节、被 link_flat.ld 放到哪个地址与 PT_LOAD、execve 又把它映射到哪个运行时 VA。"
        files={[sourceMap]}
        testId="tiny-loader-source-map"
      />

      <PageTableLab layout={timeline.layout} initialState={timeline.finalPageState} />

      <Chapter06Summary data={data} />
    </div>
  );
}
