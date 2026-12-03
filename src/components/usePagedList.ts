import { useCallback, useEffect, useRef, useState } from 'react';
import type { Page } from '../api/spotify';
import { SignedOutError } from '../auth/session';

export interface PagedList<T> {
  items: T[];
  total: number | null;
  loading: boolean;
  error: boolean;
  /** The last error itself, so callers can tell "not allowed" apart from "no internet". */
  errorDetail: unknown;
  hasMore: boolean;
  loadMore: () => void;
}

/** Offset pagination. `key` resets the list (e.g. a new search query). Pass key = null to stay idle. */
export function usePagedList<T>(fetchPage: (offset: number) => Promise<Page<T>>, key: string | null): PagedList<T> {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [errorDetail, setErrorDetail] = useState<unknown>(null);
  const [hasMore, setHasMore] = useState(key !== null);
  const busy = useRef(false);
  const generation = useRef(0);
  const offsetRef = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  useEffect(() => {
    generation.current += 1;
    busy.current = false;
    offsetRef.current = 0;
    setItems([]);
    setTotal(null);
    setError(false);
    setErrorDetail(null);
    setLoading(false);
    setHasMore(key !== null);
  }, [key]);

  const loadMore = useCallback(() => {
    if (busy.current || key === null) return;
    busy.current = true;
    const gen = generation.current;
    setLoading(true);
    setError(false);
    setErrorDetail(null);
    fetchRef
      .current(offsetRef.current)
      .then((page) => {
        if (gen !== generation.current) return;
        offsetRef.current = page.offset + Math.max(page.items.length, 1);
        setItems((prev) => [...prev, ...page.items]);
        setTotal(page.total);
        setHasMore(page.next !== null && offsetRef.current < page.total);
      })
      .catch((err) => {
        if (gen !== generation.current || err instanceof SignedOutError) return;
        setError(true);
        setErrorDetail(err);
      })
      .finally(() => {
        if (gen !== generation.current) return;
        busy.current = false;
        setLoading(false);
      });
  }, [key]);

  return { items, total, loading, error, errorDetail, hasMore, loadMore };
}
