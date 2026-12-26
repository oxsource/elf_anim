import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel } from '../../components/Feedback';
import { Chapter09Summary } from './Chapter09Summary';
import { ElfFamilyGallery } from './ElfFamilyGallery';
import { HardeningDashboard } from './HardeningDashboard';
import { OverviewSection } from './OverviewSection';
import { SafetyCards } from './SafetyCards';
import { StripLab } from './StripLab';
import { useSecData, type SecData } from './useSecData';

export function Chapter09Page() {
  const state = useSecData();
  return (
    <article className="mx-auto max-w-6xl" data-testid="chapter09-page">
      <ChapterHeader
        chapterId="09"
        note="所有加固徽章、原始字节、符号 / 重定位证据与 readelf 摘录都来自真实 ELF；strip / objcopy 变体与 .gnu_debuglink 的 CRC32 由容器内真实 binutils 生成并逐字节校验；徽章判断是启发式，不是完整安全评估；GDB 查找 debuglink 的顺序、CET 运行时启用条件与未提供样本的 ET_CORE / .ko / eBPF 是参考说明或扩展阅读。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 greet / tiny / runtime 家族的真实 ELF，并核对 strip / .gnu_debuglink 变体…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <SecLab data={state.data} />}
      </div>
    </article>
  );
}

function SecLab({ data }: { data: SecData }) {
  return (
    <div className="space-y-5">
      <OverviewSection data={data} />
      <HardeningDashboard data={data} />
      <StripLab data={data} />
      <ElfFamilyGallery data={data} />
      <SafetyCards />
      <Chapter09Summary data={data} />
    </div>
  );
}
