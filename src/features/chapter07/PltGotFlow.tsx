import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { pagePermFor, type PagePerm } from './dynModel';
import type { GreetPltFlow } from './greetModel';
import { PltResolveTrace } from './PltResolveTrace';

const fmt = (value: number | bigint) => hexPad(value);
const fmt8 = (value: number | bigint) => hexPad(value, 8);

function GotSlotsPanel({ flow }: { flow: GreetPltFlow }) {
  const { model, entry, perms } = flow;
  const rows: Array<{
    index: number;
    label: string;
    address: number;
    fileValue?: bigint;
    runtime: string;
    permission: string;
    note: string;
    highlight?: boolean;
  }> = [
    ...model.reservedGot.map((slot) => {
      const page: PagePerm | undefined = pagePermFor(perms, slot.address);
      return {
        index: slot.index,
        label: `GOT[${slot.index}] · ${slot.label}`,
        address: slot.address,
        ...(slot.fileValue !== undefined ? { fileValue: slot.fileValue } : {}),
        runtime:
          slot.index === 0 ? '→ .dynamic（真实文件初值）' : `ld.so 写 ${slot.label}（参考实现）`,
        permission: page?.after ?? '—',
        note: slot.note,
      };
    }),
    ...model.entries.map((item) => {
      const page = pagePermFor(perms, item.relOffset);
      return {
        index: item.gotSlotIndex,
        label: `GOT[${item.gotSlotIndex}] · ${item.symbolDisplayName}`,
        address: item.relOffset,
        ...(item.initialGotValue !== undefined ? { fileValue: item.initialGotValue } : {}),
        runtime: item.resolvedTarget.display,
        permission: page?.after ?? item.permsAfter,
        note: `页面权限 ${item.permsBefore} → ${page?.after ?? item.permsAfter}${item.inRelro ? '（RELRO）' : '（不在 RELRO 内）'}`,
        highlight: item.gotSlotIndex === entry.gotSlotIndex,
      };
    }),
  ];

  return (
    <div data-testid="plt-got-slots">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[12.5px] font-semibold text-paper">GOT 槽：文件初值 vs 运行时值</h3>
        <span className="mono-chip">
          PLTGOT {model.pltGot !== undefined ? fmt(model.pltGot) : '—'}
        </span>
      </div>
      <div className="mt-2 space-y-1.5">
        {rows.map((row) => (
          <div
            key={row.index}
            data-testid={`got-slot-${row.index}`}
            className={`grid min-w-0 gap-x-3 gap-y-1 rounded-lg border px-2.5 py-2 font-mono text-[10px] leading-4 lg:grid-cols-[minmax(0,1.1fr)_66px_116px_minmax(0,1.5fr)_44px] sm:items-start ${
              row.highlight ? 'border-dyn/45 bg-dyn/10' : 'border-line/55 bg-ink/45'
            }`}
            title={row.note}
          >
            <span className={row.highlight ? 'break-words text-dyn' : 'break-words text-paper/85'}>
              {row.label}
            </span>
            <span className="text-muted">{fmt(row.address)}</span>
            <span className="break-all text-muted">
              {row.fileValue !== undefined ? fmt8(row.fileValue) : '—'}
            </span>
            <span className="break-words text-rodata">{row.runtime}</span>
            <span className={row.permission.includes('w') ? 'text-data' : 'text-rodata'}>
              {row.permission}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-muted">
        GOT[0]–[2] 是保留槽：GOT[0] 在文件里指向 .dynamic；GOT[1] / GOT[2] 由 ld.so 装载时写入
        link_map 与 _dl_runtime_resolve（参考实现）。JUMP_SLOT 槽的文件初值都是真实 .plt
        推索引桩地址。0x3000 页的保留槽在 partial RELRO 后变为 r--p；0x4000 页的 .got.plt 槽仍是
        rw-p，才能被首次调用回填。
      </p>
    </div>
  );
}

function RelroPanel({ flow }: { flow: GreetPltFlow }) {
  const consumerRelro = flow.perms.relro;
  const libraryRelro = flow.libraryPerms.relro;
  const printf = flow.libraryEntry;
  return (
    <div data-testid="plt-relro">
      <h3 className="text-[12.5px] font-semibold text-paper">RELRO 与 GOT 页权限</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <article className="rounded-xl border border-line/70 bg-ink/45 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[10px] text-code">greet_lazy · consumer</span>
            <span className="mono-chip">
              {flow.dynamic.bindNow ? 'BIND_NOW' : 'lazy · 无 BIND_NOW'}
            </span>
          </div>
          <dl className="mt-2 space-y-1 font-mono text-[10px] leading-4">
            <div className="flex justify-between gap-2">
              <dt className="text-muted">PT_GNU_RELRO</dt>
              <dd className="text-paper/85">
                {consumerRelro.present
                  ? `${fmt(consumerRelro.rawStart ?? 0)} + ${fmt(consumerRelro.memsz ?? 0)}`
                  : '不存在'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">mprotect 页范围</dt>
              <dd className="text-paper/85">
                {consumerRelro.present &&
                consumerRelro.protectStart !== undefined &&
                consumerRelro.protectEnd !== undefined
                  ? `[${fmt(consumerRelro.protectStart)}, ${fmt(consumerRelro.protectEnd)}) → r--p`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">GOT 槽 {fmt(flow.entry.relOffset)}</dt>
              <dd className="text-data">
                {flow.entry.permsAfter} · {flow.entry.inRelro ? '在 RELRO 内' : '不在 RELRO 内'}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[10.5px] leading-4 text-muted">
            partial RELRO 保护{' '}
            {consumerRelro.protectStart !== undefined ? fmt(consumerRelro.protectStart) : '—'} 页的
            .got 与保留槽为 r--p；{flow.entry.page !== undefined ? fmt(flow.entry.page) : '—'} 页的
            .got.plt 仍可写，所以首次调用可以回填 greet 槽。
          </p>
        </article>
        <article className="rounded-xl border border-line/70 bg-ink/45 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[10px] text-dyn">libgreet.so.1 · dependency</span>
            <span className="mono-chip">{flow.libraryDynamic.bindNow ? 'BIND_NOW' : 'lazy'}</span>
          </div>
          <dl className="mt-2 space-y-1 font-mono text-[10px] leading-4">
            <div className="flex justify-between gap-2">
              <dt className="text-muted">PT_GNU_RELRO</dt>
              <dd className="text-paper/85">
                {libraryRelro.present
                  ? `${fmt(libraryRelro.rawStart ?? 0)} + ${fmt(libraryRelro.memsz ?? 0)}`
                  : '不存在'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">mprotect 页范围</dt>
              <dd className="text-paper/85">
                {libraryRelro.present &&
                libraryRelro.protectStart !== undefined &&
                libraryRelro.protectEnd !== undefined
                  ? `[${fmt(libraryRelro.protectStart)}, ${fmt(libraryRelro.protectEnd)}) → r--p`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">printf GOT {printf ? fmt(printf.relOffset) : '—'}</dt>
              <dd className="text-rodata">{printf?.permsAfter ?? '—'} · full RELRO</dd>
            </div>
          </dl>
          <p className="mt-2 text-[10.5px] leading-4 text-muted">
            库自身以 BIND_NOW 构建：装载时解析全部 JUMP_SLOT，再由 mprotect 把 printf
            槽所在页设为只读。
          </p>
        </article>
      </div>
    </div>
  );
}

function RelocationsPanel({ flow }: { flow: GreetPltFlow }) {
  const relaDyn = flow.consumer.elf.relocations.find(
    (section) => section.sectionName === '.rela.dyn',
  );
  return (
    <div
      className="mt-4 rounded-2xl border border-line/70 bg-ink/45 p-3.5"
      data-testid="plt-relocations"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[12.5px] font-semibold text-paper">
          .rela.plt：每条 JUMP_SLOT 对应一个 GOT 槽
        </h3>
        <span className="mono-chip">DT_JMPREL → .rela.plt</span>
      </div>
      <div className="mt-2 grid gap-2 xl:grid-cols-3">
        {flow.model.entries.map((entry) => (
          <article
            key={entry.index}
            data-testid={`rela-plt-row-${entry.index}`}
            className={`min-w-0 rounded-xl border p-2.5 font-mono text-[10px] leading-4 ${
              entry.index === flow.entry.index
                ? 'border-dyn/45 bg-dyn/10'
                : 'border-line/60 bg-ink/50'
            }`}
          >
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-dyn">.rela.plt[{entry.index}]</span>
              <span className="text-muted">r_offset {fmt(entry.relOffset)}</span>
            </p>
            <p className="mt-1 break-words text-paper/90">
              {entry.relocationTypeName} · {entry.symbolDisplayName}
            </p>
            <p className="mt-1 break-words text-muted">→ {entry.resolvedTarget.display}</p>
            <p className="mt-1 text-muted">
              .plt.sec {entry.pltSecStub !== undefined ? fmt(entry.pltSecStub) : '—'} · 初值{' '}
              {entry.initialGotValue !== undefined ? fmt8(entry.initialGotValue) : '—'}
            </p>
          </article>
        ))}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-muted">
        r_offset 是 GOT 槽的虚拟地址；重定位索引就是 .plt push 桩压入的立即数。当前聚焦的 greet 项为
        .rela.plt[0] → GOT {fmt(flow.entry.relOffset)}；另外两项 printf / greet_version 由同一个
        ld.so 机制处理，稍后由 main 依次调用。
      </p>

      <div className="mt-3 border-t border-line/50 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[12px] font-semibold text-paper">
            .rela.dyn 非 PLT 重定位（{relaDyn?.entries.length ?? 0} 项 · 装载时由 ld.so 处理）
          </h4>
          <span className="mono-chip">DT_RELA / DT_RELASZ</span>
        </div>
        <details className="mt-2 rounded-xl border border-line/70 bg-ink/40 px-3 py-2">
          <summary className="cursor-pointer font-mono text-[10.5px] text-muted">
            {relaDyn?.entries.length ?? 0} 项：RELATIVE / GLOB_DAT 写入
            .init_array、.fini_array、__dso_handle 与 GOT 保留槽
          </summary>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {(relaDyn?.entries ?? []).map((relocation) => (
              <div
                key={relocation.index}
                data-testid={`rela-dyn-row-${relocation.index}`}
                className="min-w-0 break-words rounded-lg border border-line/55 bg-ink/55 px-2 py-1.5 font-mono text-[9.5px] leading-4"
              >
                <span className="text-code">{fmt(Number(relocation.offset))}</span>{' '}
                <span className="text-dyn">{relocation.typeName}</span>{' '}
                <span className="text-muted">
                  {relocation.symbolDisplayName ??
                    relocation.symbolName ??
                    '（相对重定位，无符号）'}
                  {relocation.addend !== 0n ? ` + ${hexPad(relocation.addend)}` : ''}
                </span>
              </div>
            ))}
          </div>
        </details>
        <p className="mt-1.5 text-[11px] leading-5 text-muted">
          .rela.dyn 与惰性绑定无关：R_X86_64_RELATIVE（.init_array / .fini_array / __dso_handle）与
          R_X86_64_GLOB_DAT（如 __libc_start_main / __cxa_finalize 的 GOT 槽）在装载时处理；
          可展开查看真实解析出的全部 {relaDyn?.entries.length ?? 0} 项。
        </p>
      </div>

      <details
        className="mt-3 rounded-xl border border-line/70 bg-ink/40 px-3 py-2"
        data-testid="plt-readelf"
      >
        <summary className="cursor-pointer text-[12px] font-medium text-paper">
          真实 readelf -dW / -rW 摘录（greet_lazy）
        </summary>
        <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-surface p-3 font-mono text-[10px] leading-5 text-paper/85">
          {flow.consumer.readelf?.dynamic ?? '（无 dynamic）'}
          {'\n'}
          {flow.consumer.readelf?.relocations ?? ''}
        </pre>
      </details>
    </div>
  );
}

export function PltGotFlow({ flow }: { flow: GreetPltFlow }) {
  return (
    <section
      className="panel overflow-hidden p-5 sm:p-6"
      data-testid="plt-got-flow"
      aria-label="PLT/GOT 解析连线与结构"
    >
      <SectionHeading
        eyebrow="02 · PLT / GOT flow"
        title="解析连线"
        description="沿用第 2 章 Linking view 的内存结构视图：把 main .text、.plt.sec、.got.plt、.plt push 0、PLT0、.rela.plt、_dl_runtime_resolve 与 libgreet.so.1 的 .dynsym / .text 放在同一张结构图里，用编号连线说明 PLT 首次解析与回填 GOT 的机制；没有分步控件或样本切换。"
        right={
          <>
            <RealBadge>真实产物 · .plt / .plt.sec / .got.plt 字节 / .rela.plt / 动态段</RealBadge>
            <DemoBadge>参考实现 · resolver / GOT 运行时值 / mprotect</DemoBadge>
          </>
        }
      />

      <div
        className="mt-4 rounded-2xl border border-line/70 bg-ink/40 p-3 sm:p-4"
        data-testid="plt-flow-diagram"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-mono text-[10.5px] text-muted">
            greet_lazy · lazy / partial RELRO · GOT {fmt(flow.entry.relOffset)} · 结构与 9
            步同时可见
          </p>
          <span className="mono-chip">结构连线 · 无分步控件</span>
        </div>
        <PltResolveTrace flow={flow} />
      </div>

      <div className="mt-4 min-w-0">
        <GotSlotsPanel flow={flow} />
      </div>

      <div className="mt-4">
        <RelroPanel flow={flow} />
      </div>

      <RelocationsPanel flow={flow} />
    </section>
  );
}
