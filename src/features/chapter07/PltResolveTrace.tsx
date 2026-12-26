import { TraceArrow, TraceNode } from '../../components/StructureTrace';
import { bytesHex, hexPad } from '../../lib/format';
import { buildGreetFlowSteps, type GreetFlowStep, type GreetPltFlow } from './greetModel';

const fmt = (value: number | bigint) => hexPad(value);
const fmt8 = (value: number | bigint) => hexPad(value, 8);

const LEFT_X = 56;
const LEFT_W = 250;
const LEFT_RIGHT = LEFT_X + LEFT_W;
const RIGHT_X = 418;
const RIGHT_W = 234;
const RIGHT_RIGHT = RIGHT_X + RIGHT_W;
const MAIN_CENTER = LEFT_X + LEFT_W / 2;
const RIGHT_CENTER = RIGHT_X + RIGHT_W / 2;

function StepRow({ step }: { step: GreetFlowStep }) {
  return (
    <li
      data-testid={`plt-flow-step-${step.id}`}
      className="flex min-w-0 items-baseline gap-1.5 rounded-md border border-line/60 bg-ink/50 px-2 py-1"
    >
      <span className="shrink-0 font-mono text-[9px] font-semibold text-code">
        {String(step.number).padStart(2, '0')}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10.5px] font-semibold leading-4 text-paper">{step.title}</span>
        <span className="mt-0.5 block break-all font-mono text-[9px] leading-4 text-muted">
          {step.place}
        </span>
      </span>
    </li>
  );
}

function ByteEvidence({ flow }: { flow: GreetPltFlow }) {
  const { entry, model } = flow;
  const plt0 = model.plt0;
  const gotOffset = entry.gotSlotFileOffset;
  const gotBytes =
    gotOffset !== undefined
      ? bytesHex(flow.consumer.bytes.subarray(gotOffset, gotOffset + 8))
      : '—';
  const cards = [
    {
      id: 'plt-sec',
      label: `.plt.sec ${entry.pltSecStub !== undefined ? fmt(entry.pltSecStub) : '—'}`,
      bytes: entry.pltSecBytes ? bytesHex(entry.pltSecBytes) : '—',
    },
    {
      id: 'plt-push',
      label: `.plt push ${entry.index} · ${entry.pltPushStub !== undefined ? fmt(entry.pltPushStub) : '—'}`,
      bytes: entry.pltPushBytes ? bytesHex(entry.pltPushBytes) : '—',
    },
    {
      id: 'plt0',
      label: `PLT0 ${plt0 ? fmt(plt0.address) : '—'}`,
      bytes: plt0 ? bytesHex(plt0.bytes) : '—',
    },
    {
      id: 'got',
      label: `GOT ${fmt(entry.relOffset)} 初值`,
      bytes: gotBytes,
    },
  ];
  return (
    <div className="mt-2 grid gap-1.5 sm:grid-cols-2" data-testid="plt-byte-evidence">
      {cards.map((card) => (
        <p
          key={card.id}
          data-testid={`plt-byte-${card.id}`}
          className="min-w-0 rounded-md border border-line/55 bg-ink/50 px-2 py-1 font-mono text-[8.5px] leading-4"
        >
          <span className="block text-code">{card.label}</span>
          <span className="mt-0.5 block break-all text-paper/85">{card.bytes}</span>
        </p>
      ))}
    </div>
  );
}

function PltStructureSvg({ flow }: { flow: GreetPltFlow }) {
  const { model, entry, callSite, libraryExports, libraryEntry } = flow;
  const plt0 = model.plt0;
  const greet = libraryExports.greet;
  const mainVa = flow.mainVa !== undefined ? fmt(flow.mainVa) : '—';
  const libraryGreet = greet ? `base + ${fmt(greet.valueOffset)}` : '—';
  const entryPerm = entry.permsAfter;
  const pushVa = entry.pltPushStub !== undefined ? fmt(entry.pltPushStub) : '—';
  const plt0Va = plt0 ? fmt(plt0.address) : '—';
  const greetVa = greet ? fmt(greet.valueOffset) : '—';

  return (
    <svg
      viewBox="0 0 680 540"
      className="mx-auto block h-auto w-full max-w-[680px]"
      role="img"
      aria-label="PLT 解析内存结构图：main .text 的 call 经 .plt.sec、GOT、.plt push 0、PLT0、_dl_runtime_resolve、.rela.plt[0]、libgreet.so.1 .dynsym 到 .text greet，并回填 GOT 返回 main"
    >
      <TraceNode
        id="main"
        testId="plt-resolve"
        x={LEFT_X}
        y={24}
        width={LEFT_W}
        height={62}
        title=".text · main"
        address={mainVa}
        tone="code"
        flush
        visited
        active={false}
        lines={[
          callSite ? `call ${fmt(callSite.address)} → ${fmt(callSite.target)}` : 'call greet@plt',
          callSite ? callSite.bytesHex : 'e8 rel32',
        ]}
      />
      <TraceNode
        id="pltsec"
        testId="plt-resolve"
        x={LEFT_X}
        y={110}
        width={LEFT_W}
        height={62}
        title=".plt.sec · greet@plt"
        address={entry.pltSecStub !== undefined ? fmt(entry.pltSecStub) : '—'}
        tone="code"
        flush
        visited
        active={false}
        lines={['endbr64; jmp [rip+rel32]', `GOT slot ${fmt(entry.relOffset)}`]}
      />
      <TraceNode
        id="got"
        testId="plt-resolve"
        x={LEFT_X}
        y={196}
        width={LEFT_W}
        height={62}
        title=".got.plt · GOT[3]"
        address={fmt(entry.relOffset)}
        tone="dyn"
        flush
        visited
        active={false}
        lines={[
          `init ${entry.initialGotValue !== undefined ? fmt8(entry.initialGotValue) : '—'} → .plt ${pushVa}`,
          `resolved ${libraryGreet}（${entryPerm}）`,
        ]}
      />
      <TraceNode
        id="push"
        testId="plt-resolve"
        x={LEFT_X}
        y={282}
        width={LEFT_W}
        height={62}
        title=".plt · push 0"
        address={pushVa}
        tone="dyn"
        flush
        visited
        active={false}
        lines={[`push ${entry.index}; jmp PLT0`, `${pushVa} → ${plt0Va}`]}
      />
      <TraceNode
        id="plt0"
        testId="plt-resolve"
        x={LEFT_X}
        y={368}
        width={LEFT_W}
        height={62}
        title="PLT0"
        address={plt0Va}
        tone="dyn"
        flush
        visited
        active={false}
        lines={[
          `push [GOT+8 = ${plt0 ? fmt(plt0.pushTarget) : '—'}]`,
          `jmp [GOT+16 = ${plt0 ? fmt(plt0.jumpTarget) : '—'}]`,
        ]}
      />
      <TraceNode
        id="rela"
        testId="plt-resolve"
        x={LEFT_X}
        y={454}
        width={LEFT_W}
        height={62}
        title={`.rela.plt[${entry.index}] → .dynsym #${entry.symbolIndex}`}
        address={`file ${fmt(entry.relFileOffset)}`}
        tone="data"
        flush
        visited
        active={false}
        lines={[
          `r_offset ${fmt(entry.relOffset)} · sym #${entry.symbolIndex}`,
          `${entry.symbolDisplayName} · ${entry.relocationTypeName.replace('R_X86_64_', '')}`,
        ]}
      />
      <TraceNode
        id="resolver"
        testId="plt-resolve"
        x={RIGHT_X}
        y={274}
        width={RIGHT_W}
        height={62}
        title="_dl_runtime_resolve"
        address="参考实现"
        tone="data"
        flush
        visited
        active={false}
        lines={[
          `GOT[1]/[2] → index ${entry.index}`,
          `读 .rela.plt[${entry.index}] → .dynsym #${entry.symbolIndex}`,
        ]}
      />
      <TraceNode
        id="libdynsym"
        testId="plt-resolve"
        x={RIGHT_X}
        y={368}
        width={RIGHT_W}
        height={62}
        title="libgreet.so.1 .dynsym"
        address={greet ? `st_value ${greetVa}` : '—'}
        tone="rodata"
        flush
        visited
        active={false}
        lines={[
          greet?.displayName ?? 'greet@@GREET_1.0',
          `st_size ${greet?.size ?? '—'} B · GREET_1.0`,
        ]}
      />
      <TraceNode
        id="libtext"
        testId="plt-resolve"
        x={RIGHT_X}
        y={454}
        width={RIGHT_W}
        height={62}
        title="libgreet.so.1 .text"
        address={libraryGreet}
        tone="code"
        flush
        visited
        active={false}
        lines={[
          `greet @ ${greetVa} · 真实实现`,
          libraryEntry
            ? `printf@plt → GOT ${fmt(libraryEntry.relOffset)}`
            : 'printf@plt 走自身 GOT',
        ]}
      />

      <TraceArrow
        id="call"
        testId="plt-resolve"
        d={`M ${MAIN_CENTER} 86 L ${MAIN_CENTER} 110`}
        color="#45c6f0"
        number={1}
        badgeX={MAIN_CENTER}
        badgeY={98}
        active={false}
        visible
      />
      <TraceArrow
        id="got-jump"
        testId="plt-resolve"
        d={`M ${MAIN_CENTER} 172 L ${MAIN_CENTER} 196`}
        color="#45c6f0"
        number={2}
        badgeX={MAIN_CENTER}
        badgeY={184}
        active={false}
        visible
      />
      <TraceArrow
        id="got-initial"
        testId="plt-resolve"
        d={`M ${MAIN_CENTER} 258 L ${MAIN_CENTER} 282`}
        color="#e66fd0"
        number={3}
        badgeX={MAIN_CENTER}
        badgeY={270}
        active={false}
        visible
      />
      <TraceArrow
        id="plt-push"
        testId="plt-resolve"
        d={`M ${MAIN_CENTER} 344 L ${MAIN_CENTER} 368`}
        color="#e66fd0"
        number={4}
        badgeX={MAIN_CENTER}
        badgeY={356}
        active={false}
        visible
      />
      <TraceArrow
        id="plt0-resolver"
        testId="plt-resolve"
        d={`M ${LEFT_RIGHT} 399 L 340 399 L 340 305 L ${RIGHT_X} 305`}
        color="#e66fd0"
        label="GOT[1]/[2]"
        labelX={344}
        labelY={293}
        labelAnchor="start"
        number={5}
        badgeX={340}
        badgeY={332}
        active={false}
        visible
      />
      <TraceArrow
        id="resolver-rela"
        testId="plt-resolve"
        d={`M ${RIGHT_X} 321 L 376 321 L 376 485 L ${LEFT_RIGHT} 485`}
        color="#f2b45c"
        label="index 0"
        labelX={372}
        labelY={450}
        labelAnchor="end"
        number={6}
        badgeX={376}
        badgeY={428}
        active={false}
        visible
      />
      <TraceArrow
        id="rela-lib"
        testId="plt-resolve"
        d={`M ${LEFT_RIGHT} 480 L 400 480 L 400 399 L ${RIGHT_X} 399`}
        color="#67d99a"
        active={false}
        visible
      />
      <TraceArrow
        id="write-got"
        testId="plt-resolve"
        d={`M ${RIGHT_X} 292 L 360 292 L 360 224 L ${LEFT_RIGHT} 224`}
        color="#f2b45c"
        label="回填 GOT"
        labelX={364}
        labelY={214}
        labelAnchor="start"
        number={7}
        badgeX={360}
        badgeY={258}
        active={false}
        visible
      />
      <TraceArrow
        id="enter-lib"
        testId="plt-resolve"
        d={`M ${RIGHT_CENTER} 430 L ${RIGHT_CENTER} 454`}
        color="#67d99a"
        number={8}
        badgeX={RIGHT_CENTER}
        badgeY={442}
        active={false}
        visible
      />
      <TraceArrow
        id="return-main"
        testId="plt-resolve"
        d={`M ${RIGHT_RIGHT} 485 L 670 485 L 670 10 L ${MAIN_CENTER} 10 L ${MAIN_CENTER} 24`}
        color="#45c6f0"
        label="返回 main"
        labelX={458}
        labelY={8}
        labelAnchor="end"
        number={9}
        badgeX={670}
        badgeY={250}
        active={false}
        visible
      />
    </svg>
  );
}

function ResolveMechanism({ flow }: { flow: GreetPltFlow }) {
  const { entry, model, libraryExports, perms } = flow;
  const plt0 = model.plt0;
  const greet = libraryExports.greet;
  return (
    <div
      className="mt-3 rounded-lg border border-dyn/30 bg-dyn/5 p-3"
      data-testid="plt-resolve-mechanism"
    >
      <p className="font-mono text-[9.5px] font-semibold text-dyn">PLT 解析机制（重点）</p>
      <ol className="mt-1 list-decimal space-y-1 pl-4 text-[10px] leading-4 text-muted">
        <li>
          <span className="font-mono text-paper/85">.plt.sec</span> 的 jmp 读取{' '}
          <span className="font-mono text-dyn">GOT {fmt(entry.relOffset)}</span>；文件初值{' '}
          <span className="font-mono text-paper/85">
            {entry.initialGotValue !== undefined ? fmt8(entry.initialGotValue) : '—'}
          </span>{' '}
          指回 <span className="font-mono text-paper/85">.plt push {entry.index}</span>。
        </li>
        <li>
          push 桩把重定位索引 <span className="font-mono text-paper/85">{entry.index}</span> 压栈，
          PLT0 再从 GOT[1]/[2]（
          {plt0 ? `${fmt(plt0.pushTarget)} / ${fmt(plt0.jumpTarget)}` : '—'}）取 link_map 与
          resolver；这两个值由 ld.so 装载时写入（参考实现）。
        </li>
        <li>
          resolver 用 index {entry.index} 读{' '}
          <span className="font-mono text-paper/85">.rela.plt[{entry.index}]</span>： r_offset=
          {fmt(entry.relOffset)}、r_info→.dynsym #{entry.symbolIndex}（{entry.symbolDisplayName}
          ）；按符号名与版本表在 libgreet.so.1 找到{' '}
          <span className="font-mono text-rodata">
            {greet?.displayName ?? 'greet@@GREET_1.0'} @ {greet ? fmt(greet.valueOffset) : '—'}
          </span>
          。
        </li>
        <li>
          把「libgreet.so.1 基址 + {greet ? fmt(greet.valueOffset) : '—'}」写回 GOT{' '}
          {fmt(entry.relOffset)}；consumer 是 partial RELRO（页{' '}
          {entry.page !== undefined ? fmt(entry.page) : '—'} 保持 {entry.permsAfter}
          ），所以首次调用能回填。
          {perms.relro.present &&
          perms.relro.protectStart !== undefined &&
          perms.relro.protectEnd !== undefined
            ? ` RELRO 只保护 [${fmt(perms.relro.protectStart)}, ${fmt(perms.relro.protectEnd)})。`
            : ''}
        </li>
      </ol>
    </div>
  );
}

export function PltResolveTrace({ flow }: { flow: GreetPltFlow }) {
  const steps = buildGreetFlowSteps(flow);

  return (
    <>
      <div
        className="mt-4 grid items-start gap-3 min-[1200px]:grid-cols-[minmax(0,1.4fr)_minmax(0,0.6fr)]"
        data-testid="plt-resolve-trace"
      >
        <div
          className="flex min-w-0 flex-col rounded-xl border border-line/70 bg-ink/55 p-3"
          data-testid="plt-resolve-diagram"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              内存结构视图 · ELF 表与 GOT 连线
            </p>
            <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[10px] text-code">
              greet_lazy + libgreet.so.1
            </span>
          </div>
          <div className="mt-2 flex justify-center">
            <PltStructureSvg flow={flow} />
          </div>
          <ByteEvidence flow={flow} />
        </div>

        <aside
          className="flex min-w-0 flex-col rounded-xl border border-line/70 bg-ink/55 p-2.5"
          data-testid="plt-resolve-steps"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted">
              解析步骤记录
            </p>
            <span className="font-mono text-[9px] text-muted">9 步同时展示</span>
          </div>
          <ol className="mt-2 space-y-1">
            {steps.map((step) => (
              <StepRow key={step.id} step={step} />
            ))}
          </ol>
        </aside>
      </div>

      <ResolveMechanism flow={flow} />
    </>
  );
}
