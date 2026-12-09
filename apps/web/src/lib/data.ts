import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { get } from '../api';
import { common } from '../i18n/uk';

/**
 * Page data, stale-while-revalidate: what was seen shows from cache at once
 * while the server is quietly re-asked; skeleton only when this URL has never
 * loaded. So switching tabs never flashes empty.
 *
 * Cache lives in tab memory until reload. Mutations don't clear it: after an
 * action the page calls `reload`, other pages re-ask once opened.
 */

const cache = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

// In-flight request count, for the progress bar under the header.
let pending = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const usePending = () => useSyncExternalStore(subscribe, () => pending > 0);

/** One request per URL at a time: two sections with the same url don't fetch twice. */
function fetchOnce<T>(url: string): Promise<T> {
  const running = inflight.get(url);
  if (running) return running as Promise<T>;
  pending++;
  emit();
  const p = get<T>(url)
    .then((d) => {
      cache.set(url, d);
      return d;
    })
    .finally(() => {
      inflight.delete(url);
      pending--;
      emit();
    });
  inflight.set(url, p);
  return p;
}

/** Warm the cache ahead (link hover). */
export function prefetch(url: string) {
  if (!cache.has(url)) void fetchOnce(url).catch(() => {});
}

/** Warm the cache and say when it is in (or failed: the page then asks again and shows its own error). */
export function preloadData(url: string): Promise<void> {
  return cache.has(url) ? Promise.resolve() : fetchOnce(url).then(() => undefined, () => undefined);
}

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  /** Request in flight. With data on screen it's a background refresh, no reason to hide content. */
  loading: boolean;
  reload: () => Promise<void>;
}

/** `url = null` = load nothing (e.g. no guide page selected). */
export function useApi<T>(url: string | null): ApiState<T> {
  const [data, setData] = useState<T | null>(() => (url ? ((cache.get(url) as T | undefined) ?? null) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const current = useRef(url);
  current.current = url;

  const reload = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    try {
      const d = await fetchOnce<T>(url);
      if (current.current === url) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      // Background error while data is shown: don't break the page.
      if (current.current === url && !cache.has(url)) setError(e instanceof Error ? e.message : common.error);
    } finally {
      if (current.current === url) setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    if (!url) {
      setData(null);
      setError(null);
      return;
    }
    // New URL: from cache at once; otherwise keep the previous data on screen until
    // the new arrives (the upcoming/past toggle doesn't drop into a skeleton).
    if (cache.has(url)) setData(cache.get(url) as T);
    void reload();
  }, [url, reload]);

  return { data, error, loading, reload };
}
