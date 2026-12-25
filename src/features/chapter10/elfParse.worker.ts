import { parseElf } from '../../core/elf';
import { buildUploadAnalysis, type UploadAnalysis } from './uploadModel';

export type ElfWorkerRequest = { fileName: string; buffer: ArrayBuffer };
export type ElfWorkerResponse =
  | { ok: true; analysis: UploadAnalysis }
  | { ok: false; message: string };

type WorkerScope = {
  onmessage: ((event: MessageEvent<ElfWorkerRequest>) => void) | null;
  postMessage: (message: ElfWorkerResponse) => void;
};

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { fileName, buffer } = event.data;
  try {
    const bytes = new Uint8Array(buffer);
    const parsed = parseElf(bytes);
    if (!parsed.ok) {
      scope.postMessage({ ok: false, message: `${parsed.error.message}（${parsed.error.code}）` });
      return;
    }
    scope.postMessage({
      ok: true,
      analysis: buildUploadAnalysis({ fileName, bytes, elf: parsed.value }),
    });
  } catch (error) {
    scope.postMessage({
      ok: false,
      message: error instanceof Error ? error.message : 'Web Worker 解析失败',
    });
  }
};
