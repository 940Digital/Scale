// Spotify's queue endpoint returns one list: songs added to the queue first, then the rest of the
// playlist or album. It does not say where one ends and the other begins, so Broskify remembers the
// songs it added and uses that to split the list, the way the Spotify app shows "Queue" and "Next up".

export type QueuedEntry = { uri: string; at: number };

const KEY = 'broskify.queue';

export function readQueue(): QueuedEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((e) => e && typeof e.uri === 'string' && typeof e.at === 'number') : [];
  } catch {
    return [];
  }
}

export function saveQueue(q: QueuedEntry[]): void {
  try {
    if (q.length) localStorage.setItem(KEY, JSON.stringify(q));
    else localStorage.removeItem(KEY);
  } catch {
    // storage full or blocked: the split just resets on the next visit
  }
}

/** Songs at the front of Spotify's list that she added are the queue; everything after is "Next up". */
export function splitQueue<T extends { uri: string }>(items: T[], mine: QueuedEntry[]): { queued: T[]; upcoming: T[] } {
  const left = mine.map((e) => e.uri);
  let k = 0;
  while (k < items.length) {
    const j = left.indexOf(items[k].uri);
    if (j < 0) break;
    left.splice(j, 1);
    k += 1;
  }
  return { queued: items.slice(0, k), upcoming: items.slice(k) };
}

/**
 * Forgets queued songs Spotify no longer lists (played elsewhere, or the queue was cleared).
 * Songs added in the last few seconds are kept, because Spotify can take a moment to list them.
 */
export function pruneQueue(mine: QueuedEntry[], apiUris: string[], now: number, graceMs = 5000): QueuedEntry[] {
  const counts = new Map<string, number>();
  for (const u of apiUris) counts.set(u, (counts.get(u) ?? 0) + 1);
  return mine.filter((e) => {
    const c = counts.get(e.uri) ?? 0;
    if (c > 0) {
      counts.set(e.uri, c - 1);
      return true;
    }
    return now - e.at < graceMs;
  });
}

/** When a queued song starts, it and anything queued before it have been played or skipped. */
export function advanceQueue(mine: QueuedEntry[], currentUri: string): QueuedEntry[] {
  const j = mine.findIndex((e) => e.uri === currentUri);
  return j < 0 ? mine : mine.slice(j + 1);
}
