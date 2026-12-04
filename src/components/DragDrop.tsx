import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Track } from '../api/spotify';

// Drag a song from one list to another, or to a new spot in the same list.
// Mouse and trackpad: press on a song and move. Phones: hold a song for a moment, then move.
// Lists that take songs mark their element with data-drop="<id>" and register what they accept;
// songs inside them carry data-row="<index>" so the drop line can sit between two songs.

export interface DragItem {
  /** Which list the song came from: 'queue', 'nextup', 'playlist:<id>', 'liked', 'album:<id>'... */
  list: string;
  index: number;
  track: Track;
  /** Her queue's own id for the entry, so the right copy moves. */
  entryId?: string;
}

export interface DropSpec {
  accepts: (item: DragItem) => boolean;
  /** `gap` is where the song lands: 0 is above the first song, n below the last. */
  drop: (item: DragItem, gap: number) => void;
  /** One target, such as a playlist in the left column: it lights up, no line between songs. */
  whole?: boolean;
}

interface DragApi {
  press: (e: React.PointerEvent<HTMLElement>, item: DragItem, row: HTMLElement | null) => void;
  register: (id: string, spec: { current: DropSpec }) => () => void;
  isDragging: () => boolean;
}

const Ctx = createContext<DragApi | null>(null);

export function useDrag(): DragApi | null {
  return useContext(Ctx);
}

/** Lets a list take dropped songs. Put data-drop={id} on its element. Pass id = null to turn it off. */
export function useDropZone(id: string | null, spec: DropSpec): void {
  const api = useContext(Ctx);
  const ref = useRef(spec);
  ref.current = spec;
  useEffect(() => (api && id ? api.register(id, ref) : undefined), [api, id]);
}

const HOLD_MS = 380; // phones: how long to hold a song before it lifts
const MOUSE_SLOP = 5;
const TOUCH_SLOP = 9;
const EDGE_PX = 28; // hold this close to the left or right edge...
const EDGE_MS = 550; // ...this long to open or close Up next
const SCROLL_EDGE = 64;
const SCROLL_MAX = 16;

type Phase = 'idle' | 'armed' | 'dragging';

function scrollParent(el: Element | null): HTMLElement | null {
  for (let n = el as HTMLElement | null; n && n !== document.body; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return null;
}

export function DragProvider({ children, onEdge }: { children: ReactNode; onEdge?: (side: 'left' | 'right') => void }) {
  const specs = useRef(new Map<string, { current: DropSpec }>());
  const onEdgeRef = useRef(onEdge);
  onEdgeRef.current = onEdge;
  const [ghost, setGhost] = useState<{ track: Track; touch: boolean } | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const st = useRef({
    phase: 'idle' as Phase,
    item: null as DragItem | null,
    row: null as HTMLElement | null,
    pointerId: -1,
    touch: false,
    x0: 0,
    y0: 0,
    x: 0,
    y: 0,
    timer: 0,
    raf: 0,
    zone: null as HTMLElement | null,
    gap: null as number | null,
    scroller: null as HTMLElement | null,
    edge: null as 'left' | 'right' | null,
    edgeSince: 0,
    edgeFired: false,
    cleanup: [] as (() => void)[],
  });

  const placeGhost = useCallback(() => {
    const s = st.current;
    const g = ghostRef.current;
    if (!g) return;
    // A finger covers the song, so the card floats above it; a mouse pointer sits at its corner.
    const x = s.touch ? s.x - 60 : s.x + 16;
    const y = s.touch ? s.y - 78 : s.y + 12;
    g.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) rotate(-1.5deg)`;
  }, []);

  /** Works out which list is under the pointer and where in it the song would land. */
  const update = useCallback(() => {
    const s = st.current;
    if (s.phase !== 'dragging' || !s.item) return;
    const hit = document.elementFromPoint(s.x, s.y);
    const zoneEl = hit?.closest<HTMLElement>('[data-drop]') ?? null;
    const spec = zoneEl ? specs.current.get(zoneEl.dataset.drop ?? '')?.current : undefined;
    const ok = !!spec && spec.accepts(s.item);
    const zone = ok ? zoneEl : null;
    if (s.zone !== zone) {
      if (s.zone) delete s.zone.dataset.dropOver;
      if (zone) zone.dataset.dropOver = '';
      s.zone = zone;
    }
    const sc = scrollParent(hit);
    if (sc) s.scroller = sc;

    const line = lineRef.current;
    s.gap = null;
    if (!zone || !spec || spec.whole) {
      if (zone) s.gap = 0;
      if (line) line.style.display = 'none';
      return;
    }
    const rows = Array.from(zone.querySelectorAll<HTMLElement>('[data-row]'));
    if (!rows.length) {
      s.gap = 0;
      if (line) line.style.display = 'none';
      return;
    }
    let gap = Number(rows[rows.length - 1].dataset.row) + 1;
    let edgeY = rows[rows.length - 1].getBoundingClientRect().bottom;
    let ref = rows[rows.length - 1].getBoundingClientRect();
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      if (s.y < b.top + b.height / 2) {
        gap = Number(r.dataset.row);
        edgeY = b.top;
        ref = b;
        break;
      }
    }
    s.gap = gap;
    if (!line) return;
    // Keep the line inside the part of the list that can be seen.
    const view = (sc ?? zone).getBoundingClientRect();
    const y = Math.min(Math.max(edgeY, view.top + 2), view.bottom - 2);
    line.style.display = 'block';
    line.style.transform = `translate(${Math.round(ref.left)}px, ${Math.round(y - 1.5)}px)`;
    line.style.width = `${Math.round(ref.width)}px`;
  }, []);

  const tick = useCallback(() => {
    const s = st.current;
    if (s.phase !== 'dragging') return;
    const now = performance.now();
    // Scroll the list when the song is held near its top or bottom.
    const sc = s.scroller;
    if (sc) {
      const r = sc.getBoundingClientRect();
      const top = Math.max(r.top, 0);
      const bottom = Math.min(r.bottom, window.innerHeight);
      const insideX = s.x >= r.left && s.x <= r.right;
      let dy = 0;
      if (insideX && s.y < top + SCROLL_EDGE) dy = -Math.min(1.5, (top + SCROLL_EDGE - s.y) / SCROLL_EDGE) * SCROLL_MAX;
      else if (insideX && s.y > bottom - SCROLL_EDGE) dy = Math.min(1.5, (s.y - (bottom - SCROLL_EDGE)) / SCROLL_EDGE) * SCROLL_MAX;
      if (dy) {
        const before = sc.scrollTop;
        sc.scrollTop += dy;
        if (sc.scrollTop !== before) update();
      }
    }
    // Hold at the right edge to open Up next, at the left edge to close it (phones and tablets).
    const side = s.x <= EDGE_PX ? 'left' : s.x >= window.innerWidth - EDGE_PX ? 'right' : null;
    if (side !== s.edge) {
      s.edge = side;
      s.edgeSince = now;
      s.edgeFired = false;
    } else if (side && !s.edgeFired && now - s.edgeSince > EDGE_MS) {
      s.edgeFired = true;
      onEdgeRef.current?.(side);
      window.setTimeout(update, 320); // after the panel slides
    }
    s.raf = requestAnimationFrame(tick);
  }, [update]);

  const finish = useCallback(
    (drop: boolean) => {
      const s = st.current;
      window.clearTimeout(s.timer);
      cancelAnimationFrame(s.raf);
      s.cleanup.forEach((f) => f());
      s.cleanup = [];
      const was = s.phase;
      const item = s.item;
      const zone = s.zone;
      const gap = s.gap;
      s.phase = 'idle';
      s.item = null;
      if (was !== 'dragging') return;
      if (s.row) delete s.row.dataset.lifted;
      if (zone) delete zone.dataset.dropOver;
      s.zone = null;
      s.row = null;
      if (lineRef.current) lineRef.current.style.display = 'none';
      document.documentElement.classList.remove('is-dragging');
      setGhost(null);
      // The click that ends a drag must not also play the song under it.
      const stop = (e: Event) => {
        e.stopPropagation();
        e.preventDefault();
      };
      window.addEventListener('click', stop, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
      if (drop && item && zone && gap != null) {
        const spec = specs.current.get(zone.dataset.drop ?? '')?.current;
        if (spec?.accepts(item)) spec.drop(item, gap);
      }
    },
    [],
  );

  const start = useCallback(() => {
    const s = st.current;
    if (s.phase !== 'armed' || !s.item) return;
    s.phase = 'dragging';
    s.edge = null;
    s.edgeFired = false;
    s.scroller = scrollParent(s.row);
    if (s.row) s.row.dataset.lifted = '';
    document.documentElement.classList.add('is-dragging');
    if (s.touch) navigator.vibrate?.(12);
    // Closes any open song menu or swiped row.
    (document.activeElement as HTMLElement | null)?.blur?.();
    setGhost({ track: s.item.track, touch: s.touch });
    update();
    s.raf = requestAnimationFrame(tick);
  }, [update, tick]);

  useLayoutEffect(() => {
    if (ghost) placeGhost();
  }, [ghost, placeGhost]);

  const press = useCallback(
    (e: React.PointerEvent<HTMLElement>, item: DragItem, row: HTMLElement | null) => {
      const s = st.current;
      if (e.button !== 0 || s.phase !== 'idle') return;
      Object.assign(s, {
        phase: 'armed',
        item,
        row,
        pointerId: e.pointerId,
        touch: e.pointerType !== 'mouse',
        x0: e.clientX,
        y0: e.clientY,
        x: e.clientX,
        y: e.clientY,
      });
      if (s.touch) s.timer = window.setTimeout(start, HOLD_MS);

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== s.pointerId) return;
        s.x = ev.clientX;
        s.y = ev.clientY;
        if (s.phase === 'armed') {
          const d = Math.hypot(s.x - s.x0, s.y - s.y0);
          if (!s.touch && d >= MOUSE_SLOP) start();
          else if (s.touch && d > TOUCH_SLOP) finish(false); // a scroll or a swipe, not a drag
          return;
        }
        if (s.phase === 'dragging') {
          ev.preventDefault();
          placeGhost();
          update();
        }
      };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId === s.pointerId) finish(true);
      };
      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId === s.pointerId) finish(false);
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape' && s.phase === 'dragging') {
          ev.preventDefault();
          finish(false);
        }
      };
      // Holding a song on a phone must not open the browser's own menu.
      const onMenu = (ev: Event) => {
        if (s.phase !== 'idle') ev.preventDefault();
      };
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKey);
      window.addEventListener('contextmenu', onMenu);
      s.cleanup.push(() => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('contextmenu', onMenu);
      });
    },
    [start, finish, placeGhost, update],
  );

  // Phones: once a song is lifted, moving the finger drags it instead of scrolling the page. This has
  // to be listening before the finger lands, or the browser starts scrolling without asking.
  useEffect(() => {
    const onTouchMove = (e: TouchEvent) => {
      if (st.current.phase === 'dragging' && e.cancelable) e.preventDefault();
    };
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => document.removeEventListener('touchmove', onTouchMove);
  }, []);

  useEffect(() => () => finish(false), [finish]);

  const api = useMemo<DragApi>(
    () => ({
      press,
      register: (id, spec) => {
        specs.current.set(id, spec);
        return () => {
          if (specs.current.get(id) === spec) specs.current.delete(id);
        };
      },
      isDragging: () => st.current.phase === 'dragging',
    }),
    [press],
  );

  const artists = ghost?.track.artists.map((a) => a.name).join(', ');

  return (
    <Ctx.Provider value={api}>
      {children}
      {createPortal(
        <>
          <div ref={lineRef} className="drop-line" aria-hidden="true" />
          {ghost && (
            <div ref={ghostRef} className={`drag-ghost${ghost.touch ? ' drag-ghost--touch' : ''}`} aria-hidden="true">
              <span className="drag-ghost__title">{ghost.track.name}</span>
              {artists && <span className="drag-ghost__by">{artists}</span>}
            </div>
          )}
        </>,
        document.body,
      )}
    </Ctx.Provider>
  );
}
