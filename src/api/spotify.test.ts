import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../auth/session', () => ({ session: { getAccessToken: async () => 't' }, SignedOutError: class extends Error {} }));
import { getAllSongs, getPlaylistSongs, playlistPositions } from './spotify';

// 120 entries; the 3rd and all of the second page are podcasts, which Broskify leaves out.
const raw = Array.from({ length: 120 }, (_, i) => ({
  item: { id: `${i}`, uri: `u${i}`, name: `${i}`, duration_ms: 1, artists: [], type: i === 2 || (i >= 50 && i < 100) ? 'episode' : 'track' },
}));

describe('playlists with podcasts in them', () => {
  beforeEach(() =>
    vi.stubGlobal('fetch', async (input: string) => {
      const offset = Number(new URL(input).searchParams.get('offset'));
      return new Response(
        JSON.stringify({ items: raw.slice(offset, offset + 50), offset, total: 120, next: offset + 50 < 120 ? 'x' : null }),
      );
    }),
  );
  afterEach(() => vi.unstubAllGlobals());

  it('loads every song once', async () => {
    const { songs } = await getAllSongs((o) => getPlaylistSongs('p', o));
    expect(songs.map((s) => s.uri)).toEqual(raw.filter((r) => r.item.type === 'track').map((r) => r.item.uri));
  });

  it("finds Spotify's own position for a song on screen", async () => {
    await getPlaylistSongs('p', 0);
    expect(await playlistPositions('p', [1, 2, 49, 69])).toEqual([1, 3, 100, 120]);
  });
});
