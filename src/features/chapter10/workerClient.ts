import { parseElf } from '../../core/elf';
import {
  buildUploadAnalysis,
  shouldAnalyzeInWorker,
  type UploadAnalysis,
} from './uploadModel';
import type { ElfWorkerResponse } from './elfParse.worker';

export type UploadAnalysisOutcome =
  | { ok: true; analysis: UploadAnalysis; via: 'main' | 'worker' }
  | { ok: false; message: string; stage: 'parse' | 'worker' };

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Parse + analyze on the main thread (used for small files and as Worker fallback). */
export function analyzeElfOnMainThread(fileName: string, bytes: Uint8Array): UploadAnalysisOutcome {
  const parsed = parseElf(bytes);
  if (!parsed.ok) {
    return { ok: false, message: `${parsed.error.message}（${parsed.error.code}）`, stage: 'parse' };
  }
  try {
    return {
      ok: true,
      analysis: buildUploadAnalysis({ fileName, bytes, elf: parsed.value }),
      via: 'main',
    };
  } catch (error) {
    return { ok: false, message: `解析成功但生成视图失败：${errorText(error)}`, stage: 'parse' };
  }
}

/**
 * Parse an uploaded ELF locally. Files > 1 MB are sent to a module Web Worker so the main thread
 * stays responsive; when Worker is unavailable (or fails), we transparently fall back to the main
 * thread. Nothing ever leaves the browser.
 */
export function analyzeElfUpload(fileName: string, bytes: Uint8Array): Promise<UploadAnalysisOutcome> {
  if (!shouldAnalyzeInWorker(bytes.length) || typeof Worker === 'undefined') {
    return Promise.resolve(analyzeElfOnMainThread(fileName, bytes));
  }

  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./elfParse.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(analyzeElfOnMainThread(fileName, bytes));
      return;
    }
    let settled = false;
    const finish = (outcome: UploadAnalysisOutcome) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      resolve(outcome);
    };
    const fallback = () => finish(analyzeElfOnMainThread(fileName, bytes));

    worker.onmessage = (event: MessageEvent<ElfWorkerResponse>) => {
      const data = event.data;
      if (data.ok) {
        finish({ ok: true, analysis: data.analysis, via: 'worker' });
      } else {
        finish({ ok: false, message: data.message, stage: 'parse' });
      }
    };
    worker.onerror = () => fallback();
    worker.onmessageerror = () => fallback();

    try {
      // Keep the original bytes for the main-thread fallback; transfer a copy to the Worker.
      const copy = bytes.slice();
      worker.postMessage({ fileName, buffer: copy.buffer }, [copy.buffer]);
    } catch {
      fallback();
    }
  });
}
