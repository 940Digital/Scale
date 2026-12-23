import { useCallback, useEffect, useRef, useState } from 'react';
import type { Page } from '../api/spotify';
import { moveItem } from '../player/userQueue';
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
  /** Local edits after a change on Spotify, so the list updates without reloading. */
  removeWhere: (match: (item: T) => boolean) => void;
  removeAt: (index: number) => void;
  insertAt: (index: number, item: T) => void;
  /** Moves the item at `from` to the gap `gap` (0 is the top), after a drag. */
  move: (from: number, gap: number) => void;
  /** Replaces matching items in place (e.g. a renamed playlist). */
  updateWhere: (match: (item: T) => boolean, update: (item: T) => T) => void;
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
        offsetRef.current = page.nextOffset ?? page.offset + Math.max(page.items.length, 1);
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

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const removeWhere = useCallback((match: (item: T) => boolean) => {
    const prev = itemsRef.current;
    const kept = prev.filter((x) => !match(x));
    const removed = prev.length - kept.length;
    if (!removed) return;
    itemsRef.current = kept;
    offsetRef.current = Math.max(0, offsetRef.current - removed);
    setItems(kept);
    setTotal((t) => (t == null ? t : Math.max(0, t - removed)));
  }, []);

  const removeAt = useCallback((index: number) => {
    const prev = itemsRef.current;
    if (index < 0 || index >= prev.length) return;
    const kept = prev.filter((_, i) => i !== index);
    itemsRef.current = kept;
    offsetRef.current = Math.max(0, offsetRef.current - 1);
    setItems(kept);
    setTotal((t) => (t == null ? t : Math.max(0, t - 1)));
  }, []);

  const insertAt = useCallback((index: number, item: T) => {
    const next = itemsRef.current.slice();
    next.splice(Math.min(Math.max(index, 0), next.length), 0, item);
    itemsRef.current = next;
    offsetRef.current += 1;
    setItems(next);
    setTotal((t) => (t == null ? t : t + 1));
  }, []);

  const move = useCallback((from: number, gap: number) => {
    const next = moveItem(itemsRef.current, from, gap);
    if (next === itemsRef.current) return;
    itemsRef.current = next;
    setItems(next);
  }, []);

  const updateWhere = useCallback((match: (item: T) => boolean, update: (item: T) => T) => {
    setItems((prev) => (prev.some(match) ? prev.map((x) => (match(x) ? update(x) : x)) : prev));
  }, []);

  return { items, total, loading, error, errorDetail, hasMore, loadMore, removeWhere, removeAt, insertAt, move, updateWhere };
}
