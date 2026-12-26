import { useMemo } from 'react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel, SectionHeading } from '../../components/Feedback';
import { Chapter04Summary } from './Chapter04Summary';
import { ModuleFlow } from './ModuleFlow';
import { RelocationFlow } from './RelocationFlow';
import { SymbolResolutionFlow } from './SymbolResolutionFlow';
import { OverviewSection } from './OverviewSection';
import { CalcLineageWorkbench } from './CalcLineageWorkbench';
import { buildCalcLineage } from './calcLineage';
import {
  computeTeachingLayout,
  computeTeachingPatches,
  parseMapInputSections,
  simulateArchiveLink,
  verifyPatchesAgainstReal,
  type LinkInputStep,
} from './linkerModel';
import { useCalcLinkData, type CalcLinkData } from './useCalcLinkData';

export function Chapter04Page() {
  const state = useCalcLinkData();
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="04"
        note="用真实 calc 目标文件与 libcalc.a 做静态链接实验：符号、重定位、归档、map、ld 报错与退出码都来自真实产物；归档抽取 / 符号决议 / 教学布局与补丁写入由页内确定性算法计算，并逐项与真实 ld 结果对照。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 calc 目标文件、归档、map 与真实可执行文件…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <StaticLinkLab data={state.data} />}
      </div>
    </article>
  );
}

function StaticLinkLab({ data }: { data: CalcLinkData }) {
  const okSteps = useMemo<LinkInputStep[]>(
    () => [
      { kind: 'object', object: data.objects['start.o'].layoutItem.object },
      { kind: 'object', object: data.objects['main.o'].layoutItem.object },
      { kind: 'object', object: data.objects['add.o'].layoutItem.object },
      { kind: 'archive', archive: data.archive.input },
    ],
    [data],
  );

  const okLink = useMemo(() => simulateArchiveLink(okSteps), [okSteps]);
  const includedItems = useMemo(
    () => okLink.includedObjects.map((object) => data.objects[object.id].layoutItem),
    [okLink, data],
  );
  const layout = useMemo(() => computeTeachingLayout(includedItems), [includedItems]);
  const patches = useMemo(
    () => computeTeachingPatches(includedItems, layout),
    [includedItems, layout],
  );
  const mapSections = useMemo(() => parseMapInputSections(data.mapText), [data.mapText]);
  const realChecks = useMemo(
    () =>
      verifyPatchesAgainstReal({
        patches,
        calcElf: data.finals.calc.elf,
        calcBytes: data.finals.calc.bytes,
        mapSections,
      }),
    [patches, data, mapSections],
  );

  const lineage = useMemo(
    () => buildCalcLineage({ data, layout, patches, realChecks, okLink }),
    [data, layout, patches, realChecks, okLink],
  );

  return (
    <div className="space-y-5">
      <OverviewSection data={data} />

      <ModuleFlow data={data} okLink={okLink} patches={patches} realChecks={realChecks} />

      <section
        className="panel p-5 sm:p-6"
        aria-label="源码到 ELF"
        data-testid="calc-lineage-section"
      >
        <SectionHeading
          eyebrow="03 · Source to ELF"
          title="源码到 ELF：calc 静态链接四栏对照"
          description="点源码行或文件标签同步四栏；同名符号、节与地址以相同字段值对应，同色竖条表示所属节。"
          right={
            <span className="mono-chip" data-testid="calc-lineage-summary">
              {lineage.summary.patchCount} 条可写重定位 · 真实 {lineage.summary.realVerified} /{' '}
              {lineage.summary.totalChecks} · 教学 {lineage.summary.teachingMatches} /{' '}
              {lineage.summary.totalChecks}
            </span>
          }
        />
        <CalcLineageWorkbench lineage={lineage} />
      </section>

      <SymbolResolutionFlow data={data} />

      <RelocationFlow data={data} patches={patches} realChecks={realChecks} />

      <Chapter04Summary data={data} patches={patches} realChecks={realChecks} />
    </div>
  );
}
