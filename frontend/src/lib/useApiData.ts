import { useCallback, useEffect, useState } from 'react';

interface State<T> {
  /** Which loader produced this result. A different loader means the inputs changed: loading again. */
  loadedBy: unknown;
  data?: T;
  error?: Error;
}

/**
 * Runs `load` and keeps its result. `load` must be stable (wrap it in useCallback): a new function
 * means new inputs (another page, other filters), so the hook loads again. `refresh` reloads
 * quietly: the old data stays on screen until the new data arrives.
 */
export function useApiData<T>(load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ loadedBy: null });
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => {
        if (!cancelled) setState({ loadedBy: load, data });
      },
      (error: unknown) => {
        if (!cancelled) {
          setState({ loadedBy: load, error: error instanceof Error ? error : new Error('Failed') });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load, refreshCount]);

  const refresh = useCallback(() => setRefreshCount((n) => n + 1), []);
  const loading = state.loadedBy !== load;
  return {
    data: loading ? undefined : state.data,
    error: loading ? undefined : state.error,
    loading,
    refresh,
  };
}
