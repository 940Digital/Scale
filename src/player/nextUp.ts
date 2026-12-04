// Next up is Spotify's own list (the rest of the playlist, album or song list). Spotify's API can't
// reorder it or put songs into it, so when she drags songs in, out of or around Next up, Broskify
// starts the song that is playing again at the same spot, with her new list behind it.
//
// Spotify only shows the next ~20 songs. The songs after those (the hidden tail) are worked out
// from the whole list being played, so changing the top of Next up never cuts the rest off.

/** Takes one copy of each of `drop` out of `list`. */
function without(list: string[], drop: string[]): string[] {
  const left = new Map<string, number>();
  for (const u of drop) left.set(u, (left.get(u) ?? 0) + 1);
  return list.filter((u) => {
    const n = left.get(u) ?? 0;
    if (!n) return true;
    left.set(u, n - 1);
    return false;
  });
}

/**
 * The songs that come after the ones Spotify shows. `visible` is Next up as Spotify showed it before
 * her change, `full` the whole list being played (or null when Broskify can't see it, such as a
 * playlist someone else made). With shuffle on Spotify's order is its own secret, so the songs left
 * are shuffled again.
 */
export function hiddenTail(
  current: string,
  visible: string[],
  full: string[] | null,
  shuffle: boolean,
  rand: () => number = Math.random,
): string[] {
  if (!full || !full.length) return [];
  if (shuffle) {
    const i = full.indexOf(current);
    const rest = without(i < 0 ? full : [...full.slice(0, i), ...full.slice(i + 1)], visible);
    for (let k = rest.length - 1; k > 0; k -= 1) {
      const j = Math.floor(rand() * (k + 1));
      [rest[k], rest[j]] = [rest[j], rest[k]];
    }
    return rest;
  }
  // The playing song can be in the list twice: pick the copy that Spotify's Next up follows.
  let first = -1;
  for (let p = 0; p < full.length; p += 1) {
    if (full[p] !== current) continue;
    if (first < 0) first = p;
    if (visible.every((u, k) => full[p + 1 + k] === u)) return full.slice(p + 1 + visible.length);
  }
  // Spotify's list doesn't line up (loop wrapped round, songs queued in the Spotify app): keep the
  // rest of the list in order, minus what is already showing.
  return without(first < 0 ? full : full.slice(first + 1), visible);
}

/** The most songs Broskify hands Spotify in one go (the same window as playing a song list). */
export const MAX_URIS = 300;

/** What Spotify is told to play: the current song, her edited Next up, then the hidden tail. */
export function takeoverUris(current: string, edited: string[], tail: string[]): string[] {
  return [current, ...edited, ...tail].slice(0, MAX_URIS);
}
