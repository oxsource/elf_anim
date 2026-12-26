import { useMemo } from 'react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel } from '../../components/Feedback';
import { SourceMap } from '../../components/SourceMap';
import { Chapter05Summary } from './Chapter05Summary';
import { OverviewSection } from './OverviewSection';
import { ScriptContrastSection } from './ScriptContrastSection';
import { ScriptLinkFlow } from './ScriptLinkFlow';
import { buildTinySourceMap } from './flowModel';
import { useTinyScriptData, type TinyScriptData } from './useTinyScriptData';

export function Chapter05Page() {
  const state = useTinyScriptData();
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="05"
        note="真实样本 tiny.S → tiny.o 由 gcc -c 汇编，再由一份真实链接脚本 src/tiny/link_flat.ld 经 GNU ld 链接成 tiny_flat。页面围绕 link_flat.ld 演示脚本如何决定位置计数器、区域、输出节地址与 PT_LOAD 权限，并用真实 readelf -S -l 逐字段核对。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 tiny.S、tiny.o、link_flat.ld 与 tiny_flat…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <TinyScriptLab data={state.data} />}
      </div>
    </article>
  );
}

function TinyScriptLab({ data }: { data: TinyScriptData }) {
  const sourceFile = useMemo(() => buildTinySourceMap(data), [data]);
  return (
    <div className="space-y-5">
      <OverviewSection data={data} />
      <ScriptLinkFlow data={data} />
      <SourceMap
        eyebrow="03 · Source to ELF"
        title="源码到 ELF：tiny.S 的每一段落在哪个节与段"
        description="左边是真实 src/tiny/tiny.S；点击源码行或右侧卡片，看它被汇编进哪个输入节、再由 link_flat.ld 放到哪个地址与 PT_LOAD。"
        files={[sourceFile]}
        testId="tiny-source-map"
      />
      <ScriptContrastSection versionScript={data.versionScript} />
      <Chapter05Summary data={data} />
    </div>
  );
}
