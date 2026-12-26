import { useEffect, useState } from 'react';
import { errorMessage, loadSourceText } from './samples';

export type SampleSourceState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; text: string };

/** Load a real sample source file under public/samples/src/... as text. */
export function useSampleSource(path: string | null | undefined): SampleSourceState {
  const [state, setState] = useState<SampleSourceState>({ status: path ? 'loading' : 'idle' });

  useEffect(() => {
    if (!path) {
      setState({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    loadSourceText(path)
      .then((text) => {
        if (!cancelled) setState({ status: 'ready', text });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: 'error', message: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  return state;
}
