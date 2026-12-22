// Next up is Spotify's own list (the rest of the playlist, album or song list). Spotify's API can't
// reorder it or put songs into it, so when she drags songs in, out of or around Next up, Broskify
// starts the song that is playing again at the same spot, with her new list behind it.
//
// Spotify only shows the next ~20 songs. The rest are worked out from the whole list being played,
// so a change to Next up keeps every other song: the ones after what shows, and the ones already
// played (Loop and Previous need them). If the whole list can't be seen, nothing is replaced:
// sending only the ~20 songs that show would cut the list down to those.

/** Spotify lists 20 upcoming songs at most. A few fewer than that can mean podcasts were left out. */
const SHOWS_EVERYTHING_BELOW = 18;

function counts(list: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const u of list) m.set(u, (m.get(u) ?? 0) + 1);
  return m;
}

/** Takes one copy of each song counted in `drop` out of `list`, using up the counts. */
function without(list: string[], drop: Map<string, number>): string[] {
  return list.filter((u) => {
    const n = drop.get(u) ?? 0;
    if (!n) return true;
    drop.set(u, n - 1);
    return false;
  });
}

/**
 * Where in `full` the music is: the spot whose following songs best match what Spotify shows,
 * counting past the end back to the top (Loop). A song from her queue isn't in the list, so then
 * this is the song before it. -1 when nothing matches.
 */
function findSpot(current: string, visible: string[], full: string[]): number {
  let best = -1;
  let bestScore = 0;
  for (let p = 0; p < full.length; p += 1) {
    let score = full[p] === current ? visible.length + 1 : 0;
    for (let k = 0; k < visible.length; k += 1) if (full[(p + 1 + k) % full.length] === visible[k]) score += 1;
    if (score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return best;
}

/** True when `list` looks like the list being played: at least half of what Spotify shows is in it. */
export function matchesList(visible: string[], list: string[]): boolean {
  if (!visible.length || !list.length) return false;
  const has = new Set(list);
  return visible.filter((u) => has.has(u)).length * 2 >= visible.length;
}

export interface NextUpChange {
  current: string;
  /** Next up as Spotify showed it before her change, and as she made it. */
  before: string[];
  after: string[];
  /** The whole list being played, or null when Broskify can't see it (a playlist someone else made). */
  full: string[] | null;
  shuffle: boolean;
  loop: boolean;
}

/**
 * The whole list Spotify should play after her change, and where the playing song is in it. Null when
 * there are songs Broskify can't see, which a change would lose.
 */
export function planNextUp(
  { current, before, after, full, shuffle, loop }: NextUpChange,
  rand: () => number = Math.random,
): { uris: string[]; index: number } | null {
  if (!full || !full.length) {
    return loop || before.length >= SHOWS_EVERYTHING_BELOW ? null : { uris: [current, ...after], index: 0 };
  }

  // With Loop on, a short list shows more than once in Spotify's 20. Keep one round of it.
  const inFull = counts(full);
  const seen = counts([current, ...before]);
  const extra = new Map<string, number>();
  for (const [u, n] of seen) {
    const have = inFull.get(u) ?? 0;
    if (have && n > have) extra.set(u, n - have);
  }
  const edited = without([...after].reverse(), extra).reverse();

  const spot = findSpot(current, before, full);
  const showing = counts(before);
  const isCurrent = spot >= 0 && full[spot] === current;
  const later = without(full.slice(spot + 1), showing);
  const earlier = without(full.slice(0, isCurrent ? spot : spot + 1), showing);

  if (shuffle) {
    // Spotify's shuffled order is its own secret, so the songs left are shuffled again.
    const rest = [...earlier, ...later];
    for (let k = rest.length - 1; k > 0; k -= 1) {
      const j = Math.floor(rand() * (k + 1));
      [rest[k], rest[j]] = [rest[j], rest[k]];
    }
    return { uris: [current, ...edited, ...rest], index: 0 };
  }
  return { uris: [...earlier, current, ...edited, ...later], index: earlier.length };
}

/** The most songs handed to Spotify in one go. */
export const MAX_URIS = 1000;

/** The part of a list to hand Spotify around the song at `index`: all of it when it fits. */
export function queueWindow(uris: string[], index: number, total = MAX_URIS, before = 50) {
  const start = Math.max(0, Math.min(index - before, uris.length - total));
  return { uris: uris.slice(start, start + total), position: index - start };
}

// The list last started is remembered, so Next up can still be changed after the page is reloaded.
const KEY = 'broskify.list';

export function readList(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((u) => typeof u === 'string') : [];
  } catch {
    return [];
  }
}

export function saveList(uris: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(uris));
  } catch {
    // storage full or blocked: the list still works until the page closes
  }
}
