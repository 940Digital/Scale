import { useEffect, useRef } from 'react';

/** Calls onVisible whenever it scrolls near the viewport. Re-arms when `armKey` changes. */
export function LoadMoreSentinel({ onVisible, armKey }: { onVisible: () => void; armKey: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onVisible);
  cb.current = onVisible;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && cb.current(), {
      rootMargin: '600px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [armKey]);

  return <div ref={ref} className="sentinel" aria-hidden="true" />;
}
