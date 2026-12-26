import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { CallTimelineChart } from './CallTimelineChart';
import type { RuntimeData } from './useRuntimeData';

function LegendItem({ tone, label }: { tone: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`h-2 w-2 rounded-sm border ${tone}`} aria-hidden="true" />
      {label}
    </span>
  );
}

export function CallStackSection({ data }: { data: RuntimeData }) {
  const runtimeSteps = data.timelines.runtime.steps;
  const orderSteps = data.timelines.runtime_order.steps;
  const order = data.facts.runtime_order;
  const orderCtors = order.initArray
    .filter((entry) => entry.role === 'user')
    .map((entry) => entry.displayName);
  const orderDtors = [...order.finiArray]
    .reverse()
    .filter((entry) => entry.role === 'user')
    .map((entry) => entry.displayName);
  const orderHandlers = order.handlers.map((handler) => handler.name);

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="调用堆栈时间线：从 _start 到 _exit"
      data-testid="callstack-section"
    >
      <SectionHeading
        eyebrow="02 · Call stack"
        title="调用堆栈"
        description="类似性能分析器的 Call Chart：横轴按执行点顺序展开，纵轴是调用深度（外层调用在上、栈顶在下）；相邻同帧自动合并为一条横条，不提供单步播放。"
        right={
          <>
            <RealBadge>真实 ELF · 帧 / 地址 / 字节</RealBadge>
            <DemoBadge>参考实现 · glibc 帧</DemoBadge>
          </>
        }
      />

      <div
        className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10.5px] text-muted"
        data-testid="callstack-legend"
      >
        <span>图例：</span>
        <LegendItem tone="border-rodata/45 bg-rodata/25" label="真实 ELF 帧" />
        <LegendItem tone="border-code/40 bg-code/20" label="libc 参考帧" />
        <LegendItem tone="border-data/45 bg-data/25" label="内核帧" />
        <span>外层调用在上 · 栈顶在下</span>
        <span className="ml-auto">横轴 = 逻辑执行点（非采样耗时）</span>
      </div>

      <div className="mt-3 space-y-3">
        <CallTimelineChart
          sampleId="runtime"
          steps={runtimeSteps}
          title="runtime · 从 _start 到 _exit"
          subtitle={`${runtimeSteps.length} 个执行点`}
          detail="单线程主流程：initial-exec TLS、.init_array 正序、atexit 与 .fini_array 倒序；每条横条是一帧，连续步骤自动合并。"
          testId="call-timeline-runtime"
        />
        <CallTimelineChart
          sampleId="runtime_order"
          steps={orderSteps}
          title="runtime_order · 构造 / 析构优先级对照"
          subtitle={`${orderSteps.length} 个执行点 · 无 PT_TLS`}
          detail={`构造函数正序 ${orderCtors.join(' → ')}；atexit 注册 ${orderHandlers.join(' → ')}，执行 ${[...orderHandlers].reverse().join(' → ')}；析构倒序 ${orderDtors.join(' → ')}。`}
          testId="call-timeline-runtime_order"
        />
      </div>

      <p className="mt-2 text-[10.5px] leading-4 text-muted">
        边界：样本没有性能采样时间戳，所以横轴宽度按逻辑执行点绘制，不声称毫秒或采样占比；真实字节、GOT、TLS 与输出见总览、TLS 与小结。
      </p>
    </section>
  );
}
