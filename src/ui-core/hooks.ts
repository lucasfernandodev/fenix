import { useCallback, useEffect, useRef, useState } from 'react';

export interface AsyncState<T> { data: T | undefined; loading: boolean; error: Error | null; reload: () => void }

/** Carrega dados assíncronos; refaz quando `deps` mudam (ex.: contador `rev` da entidade). */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: Error | null }>({ data: undefined, loading: true, error: null });
  const [tick, setTick] = useState(0);
  const alive = useRef(0);
  useEffect(() => {
    const id = ++alive.current;
    setState((s) => ({ ...s, loading: true }));
    fn().then((data) => { if (id === alive.current) setState({ data, loading: false, error: null }); },
      (error: Error) => { if (id === alive.current) setState((s) => ({ data: s.data, loading: false, error })); });
    return () => { alive.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}
