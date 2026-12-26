import { ChapterHeader } from '../../app/ChapterHeader';
import { ErrorPanel, LoadingPanel } from '../../components/Feedback';
import { CallStackSection } from './CallStackSection';
import { Chapter08Summary } from './Chapter08Summary';
import { OverviewSection } from './OverviewSection';
import { TlsLab } from './TlsLab';
import { useRuntimeData, type RuntimeData } from './useRuntimeData';

export function Chapter08Page() {
  const state = useRuntimeData();
  return (
    <article className="mx-auto max-w-6xl" data-testid="chapter08-page">
      <ChapterHeader
        chapterId="08"
        note="e_entry、_start/main 指令字节、GOT 槽、.init_array/.fini_array 与 R_X86_64_RELATIVE addend、atexit 处理器、PT_TLS/.tdata/.tbss、STT_TLS 符号、GD 的 DTPMOD64/DTPOFF64 重定位与全部 stdout 输出均来自真实 ELF 与运行记录；__libc_start_main、exit、__run_exit_handlers 等 glibc 内部流程是参考实现（简化）；双线程 TLS 副本与 %fs 基址是教学模拟。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 runtime / runtime_order / runtime_tls / libtls.so.1 的真实字节、数组与 TLS 重定位，并核对真实运行输出…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <RuntimeLab data={state.data} />}
      </div>
    </article>
  );
}

function RuntimeLab({ data }: { data: RuntimeData }) {
  return (
    <div className="space-y-5">
      <OverviewSection data={data} />
      <CallStackSection data={data} />
      <TlsLab data={data} />
      <Chapter08Summary data={data} />
    </div>
  );
}
