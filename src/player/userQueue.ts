import type { Track } from '../api/spotify';

// Her queue lives in Broskify, not in Spotify. Spotify's API can add to its queue but cannot remove,
// reorder or clear it, so if every queued song went straight to Spotify, "Shuffle queue" and removing
// songs would be impossible. Instead Broskify keeps the list and hands Spotify one song at a time:
// the next queued song is sent just before the current song ends (or when she presses Next), and
// everything behind it can still be shuffled. A sent song is marked with `sentAt`.

export type QueuedEntry = { id: string; track: Track; at: number; sentAt?: number };

const KEY = 'broskify.queue';
const MAX = 1000;

export function readQueue(): QueuedEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v)
      ? v.filter((e) => e && typeof e.id === 'string' && e.track && typeof e.track.uri === 'string').slice(0, MAX)
      : [];
  } catch {
    return [];
  }
}

export function saveQueue(q: QueuedEntry[]): void {
  try {
    if (q.length) localStorage.setItem(KEY, JSON.stringify(q));
    else localStorage.removeItem(KEY);
  } catch {
    // storage full or blocked: the queue still works until the page closes
  }
}

let seq = 0;
/** Only what Up Next shows is kept: never artwork. */
export function makeEntries(tracks: Track[], now: number): QueuedEntry[] {
  return tracks.map((t) => {
    seq += 1;
    return {
      id: `${now.toString(36)}-${seq}`,
      track: {
        id: t.id,
        uri: t.uri,
        name: t.name,
        duration_ms: t.duration_ms,
        ...(t.explicit ? { explicit: true } : {}),
        artists: t.artists.map((a) => ({ id: a.id, name: a.name })),
        ...(t.album?.id ? { album: { id: t.album.id } } : {}),
      },
      at: now,
    };
  });
}

export function appendToQueue(q: QueuedEntry[], add: QueuedEntry[]): QueuedEntry[] {
  return [...q, ...add].slice(0, MAX);
}

/** Shuffles her queue. A song already handed to Spotify stays first, because Spotify will play it next. */
export function shuffleQueue(q: QueuedEntry[], rand: () => number = Math.random): QueuedEntry[] {
  const fixed = q[0]?.sentAt != null ? 1 : 0;
  const rest = q.slice(fixed);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [...q.slice(0, fixed), ...rest];
}

export function markSent(q: QueuedEntry[], id: string, now: number): QueuedEntry[] {
  return q[0]?.id === id ? [{ ...q[0], sentAt: now }, ...q.slice(1)] : q;
}

/** The first queued song starting means it has played: take it off the list. */
export function advanceQueue(q: QueuedEntry[], currentUri: string): QueuedEntry[] {
  return q[0] && q[0].track.uri === currentUri ? q.slice(1) : q;
}

/**
 * If Spotify no longer lists the song Broskify handed it (for example after the page was closed),
 * it is marked unsent so it gets handed over again. A few seconds' grace covers Spotify's delay.
 */
export function reconcileQueue(q: QueuedEntry[], apiUris: string[], now: number, graceMs = 5000): QueuedEntry[] {
  const head = q[0];
  if (!head || head.sentAt == null || now - head.sentAt < graceMs || apiUris.includes(head.track.uri)) return q;
  return [{ ...head, sentAt: undefined }, ...q.slice(1)];
}

/** Spotify's own list, minus the queued song Broskify handed it, is "Next up". */
export function nextUpFrom<T extends { uri: string }>(items: T[], q: QueuedEntry[]): T[] {
  const head = q[0];
  if (!head || head.sentAt == null) return items;
  const i = items.findIndex((t) => t.uri === head.track.uri);
  return i < 0 ? items : [...items.slice(0, i), ...items.slice(i + 1)];
}

/** Where a song may be put in her queue: never ahead of a song Spotify already has, which plays next anyway. */
function firstFree(q: QueuedEntry[]): number {
  return q[0]?.sentAt != null ? 1 : 0;
}

/** Puts songs into her queue at a spot (a gap between songs: 0 is the top, q.length the bottom). */
export function insertIntoQueue(q: QueuedEntry[], add: QueuedEntry[], gap: number): QueuedEntry[] {
  const at = Math.min(Math.max(gap, firstFree(q)), q.length);
  return [...q.slice(0, at), ...add, ...q.slice(at)].slice(0, MAX);
}

/** Moves one queued song to another gap in her queue. The song Spotify already has stays put. */
export function moveInQueue(q: QueuedEntry[], id: string, gap: number): QueuedEntry[] {
  const from = q.findIndex((e) => e.id === id);
  if (from < firstFree(q)) return q;
  let to = Math.min(Math.max(gap, firstFree(q)), q.length);
  if (to === from || to === from + 1) return q;
  const next = q.slice();
  const [moved] = next.splice(from, 1);
  if (to > from) to -= 1;
  next.splice(to, 0, moved);
  return next;
}

/** Takes one song out of her queue (not the one Spotify already has). */
export function removeFromQueue(q: QueuedEntry[], id: string): QueuedEntry[] {
  const i = q.findIndex((e) => e.id === id);
  return i < firstFree(q) ? q : [...q.slice(0, i), ...q.slice(i + 1)];
}

/** The same move for any plain list: the item at `from` goes to the gap `gap` (0..length). */
export function moveItem<T>(list: T[], from: number, gap: number): T[] {
  if (from < 0 || from >= list.length) return list;
  let to = Math.min(Math.max(gap, 0), list.length);
  if (to === from || to === from + 1) return list;
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  if (to > from) to -= 1;
  next.splice(to, 0, moved);
  return next;
}
