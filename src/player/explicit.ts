// Every song Broskify has seen, and whether Spotify marks it explicit. Explicit songs never play:
// they are left out of play lists and the queue, and skipped if Spotify starts one anyway.

const known = new Map<string, boolean>();

export function rememberTracks(tracks: { uri?: string; explicit?: boolean }[]): void {
  for (const t of tracks) if (t?.uri && typeof t.explicit === 'boolean') known.set(t.uri, t.explicit);
}

/** true or false once Spotify has said; undefined for a song not seen yet. */
export function explicitStatus(uri: string): boolean | undefined {
  return known.get(uri);
}

export function isExplicit(t: { uri?: string; explicit?: boolean } | null | undefined): boolean {
  if (!t) return false;
  if (typeof t.explicit === 'boolean') return t.explicit;
  return !!(t.uri && known.get(t.uri));
}

/** Takes explicit songs out of a list of URIs and moves `index` to the same song in the shorter list. */
export function withoutExplicit(uris: string[], index: number): { uris: string[]; index: number } {
  const out: string[] = [];
  let at = -1;
  uris.forEach((u, i) => {
    if (known.get(u)) return;
    if (i === index) at = out.length;
    out.push(u);
  });
  return { uris: out, index: at };
}

/** For tests. */
export function clearExplicit(): void {
  known.clear();
}
