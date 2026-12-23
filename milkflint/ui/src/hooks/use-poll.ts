// Fetch now and then every `intervalMs`, pausing while the tab is hidden.
// Keeps showing the last good data when a refresh fails. When `key` changes
// (what the fetcher asks for), it fetches straight away, and data fetched
// for another key is never returned.
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Poll<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  refresh: () => void;
}

export function usePoll<T>(fetcher: () => Promise<T>, intervalMs: number, key = '', follow = true): Poll<T> {
  const [result, setResult] = useState<{ key: string; data: T }>();
  const [failure, setFailure] = useState<{ key: string; error: unknown }>();
  const fetcherRef = useRef(fetcher);
  const [tick, setTick] = useState(0);
  const lastFetch = useRef<{ key: string; tick: number } | undefined>(undefined);

  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let fetched = !follow && lastFetch.current?.key === key && lastFetch.current.tick === tick;
    let timer: number | undefined;

    const run = async (): Promise<void> => {
      if (inFlight) return;
      inFlight = true;
      fetched = true;
      try {
        const data = await fetcherRef.current();
        if (!cancelled) {
          setResult({ key, data });
          setFailure(undefined);
        }
      } catch (err) {
        if (!cancelled) setFailure({ key, error: err });
      } finally {
        inFlight = false;
        if (!cancelled) {
          lastFetch.current = { key, tick };
          if (follow && !document.hidden && timer === undefined)
            timer = window.setTimeout(() => {
              timer = undefined;
              void run();
            }, intervalMs);
        }
      }
    };

    const onVisibility = (): void => {
      if (!document.hidden && timer === undefined && !inFlight && (follow || !fetched)) void run();
      if (document.hidden && timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    if (!document.hidden && !fetched) void run();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs, tick, key, follow]);

  const refresh = useCallback(() => {
    setTick((n) => n + 1);
  }, []);

  const current = result?.key === key ? result.data : undefined;
  const error = failure?.key === key ? failure.error : undefined;
  return { data: current, error, loading: result?.key !== key && failure?.key !== key, refresh };
}
