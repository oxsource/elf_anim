import { useMemo } from 'react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel } from '../../components/Feedback';
import { Chapter07Summary } from './Chapter07Summary';
import { NeededVersionSection } from './NeededVersionSection';
import { OverviewSection } from './OverviewSection';
import { PltGotFlow } from './PltGotFlow';
import { buildGreetPltFlow } from './greetModel';
import { useDynData, type DynData } from './useDynData';

export function Chapter07Page() {
  const state = useDynData();
  return (
    <article className="mx-auto max-w-6xl" data-testid="chapter07-page">
      <ChapterHeader
        chapterId="07"
        note="本章只用一组真实样本 greet_lazy + libgreet.so.1：.plt/.plt.sec/.got.plt 字节、.rela.plt、动态段、版本表、符号地址与真实运行记录均来自真实 ELF；_dl_runtime_resolve 内部、GOT 运行时值（只写库基址 + 真实符号偏移）、mprotect 时机与搜索顺序是参考实现。浏览器不执行 ELF。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 greet_lazy、libgreet.so.1、动态段与版本表…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <DynLab data={state.data} />}
      </div>
    </article>
  );
}

function DynLab({ data }: { data: DynData }) {
  const flow = useMemo(() => buildGreetPltFlow(data.consumer, data.library), [data]);

  return (
    <div className="space-y-5">
      <OverviewSection data={data} flow={flow} />

      <PltGotFlow flow={flow} />

      <NeededVersionSection data={data} flow={flow} />

      <Chapter07Summary flow={flow} />
    </div>
  );
}
