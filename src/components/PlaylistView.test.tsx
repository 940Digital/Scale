// Plays, removes and restores one copy of a song that is in a playlist twice, with the real player
// and API code, against a stand-in for Spotify that (like the real one) can only remove every copy.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const toast = vi.fn();
  const actions = { canEdit: () => true, isOwner: () => true, inLibrary: () => true, toast, fail: vi.fn(), queueList() {}, renamePlaylist() {}, deletePlaylist() {} };
  return { toast, actions };
});
vi.mock('../auth/session', () => ({
  session: { getAccessToken: async () => 't', forceRefresh: async () => 't' },
  SignedOutError: class extends Error {},
}));
vi.mock('./DragDrop', () => ({ useDropZone() {} }));
vi.mock('./SongActions', () => ({ useSongActions: () => h.actions }));
vi.mock('./LoadMoreSentinel', async () => {
  const { useEffect } = await import('react');
  return { LoadMoreSentinel: ({ onVisible, armKey }: { onVisible: () => void; armKey: string }) => { useEffect(() => { if (armKey.startsWith('0-')) setTimeout(onVisible, 10); }, [armKey]); return null; } };
});
vi.mock('./TrackRow', () => ({
  TrackRow: ({ track, index, onPlay, context }: { track: { name: string }; index: number; onPlay: (i: number) => void; context: { remove: { run: (t: unknown, i: number) => void } } }) => (
    <li>
      <b>{track.name}</b>
      <button className="play" onClick={() => onPlay(index)} />
      <button className="remove" onClick={() => context.remove.run(track, index)} />
    </li>
  ),
}));

import { PlayerProvider } from '../player/PlayerProvider';
import { PlaylistView } from './Views';

type Entry = { uri: string; from?: string; podcast?: boolean };
let server: Entry[];
let plays: unknown[];
let failAdds: number;
let root: Root;
let n = 0;
const names = () => server.map((e) => e.uri);
const songs = (s: string): Entry[] => s.split('').map((uri) => ({ uri }));
const json = (v: unknown, status = 200) => new Response(v == null ? null : JSON.stringify(v), { status });

async function fakeFetch(input: string, init: RequestInit = {}) {
  const u = new URL(input);
  const body = init.body ? JSON.parse(init.body as string) : null;
  if (u.pathname.endsWith('/me/player/play')) {
    plays.push(body.offset);
    return json(null, 204);
  }
  if (/\/playlists\/.*\/items$/.test(u.pathname)) {
    if (init.method === 'DELETE') {
      server = server.filter((e) => (e.from ?? e.uri) !== body.items[0].uri);
      return json({});
    }
    if (init.method === 'POST') {
      if (failAdds-- > 0) return json({ error: { message: 'down' } }, 502);
      server.splice(body.position, 0, ...body.uris.map((uri: string) => ({ uri })));
      return json({});
    }
    const off = Number(u.searchParams.get('offset'));
    const items = server.slice(off, off + 50).map((e) => ({
      item: { id: e.uri, uri: e.uri, name: e.uri, duration_ms: 1, artists: [], type: e.podcast ? 'episode' : 'track', ...(e.from ? { linked_from: { uri: e.from } } : {}) },
    }));
    return json({ items, offset: off, total: server.length, next: off + 50 < server.length ? 'more' : null });
  }
  if (u.pathname.endsWith('/devices')) return json({ devices: [] });
  return json(null, 204);
}

const settle = (ms = 1000) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function open(entries: Entry[]) {
  server = entries;
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const playlist = { id: `p${(n += 1)}`, uri: 'spotify:playlist:p', name: 'Mix' } as never;
  await act(async () => root.render(<PlayerProvider><PlaylistView playlist={playlist} /></PlayerProvider>));
  await settle();
}
const shown = () => [...document.querySelectorAll('b')].map((b) => b.textContent);
const tap = async (kind: string, i: number, ms?: number) => {
  await act(async () => (document.querySelectorAll(`button.${kind}`)[i] as HTMLElement).click());
  await settle(ms);
};
const undo = async () => {
  await act(async () => h.toast.mock.lastCall![1].run());
  await settle();
};

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  h.toast.mockClear();
  h.actions.fail.mockClear();
  plays = [];
  failAdds = 0;
  HTMLMediaElement.prototype.play = async () => {};
  HTMLMediaElement.prototype.pause = () => {};
  HTMLMediaElement.prototype.load = () => {};
  vi.stubGlobal('fetch', fakeFetch);
  class Player {
    on: Record<string, (x: unknown) => void> = {};
    addListener(k: string, f: (x: unknown) => void) { this.on[k] = f; return true; }
    removeListener() {}
    async connect() { this.on.ready?.({ device_id: 'here' }); return true; }
    disconnect() {}
    async setVolume() {}
    async activateElement() {}
    async getCurrentState() { return null; }
  }
  vi.stubGlobal('Spotify', { Player });
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a song that is in the playlist twice', () => {
  it('plays from the copy that was tapped', async () => {
    await open(songs('abcad'));
    await tap('play', 3);
    await tap('play', 0);
    expect(plays).toEqual([{ position: 3 }, { uri: 'a' }]);
  });

  it('counts podcasts Broskify leaves out', async () => {
    await open([{ uri: 'x', podcast: true }, ...songs('aba')]);
    await tap('play', 2);
    expect(plays).toEqual([{ position: 3 }]);
  });

  it.each([[0, 'bcada'], [3, 'abcda'], [5, 'abcad']])('removes only copy at %i, and Undo restores it', async (i, left) => {
    await open(songs('abcada'));
    await tap('remove', i);
    expect(names().join('')).toBe(left);
    expect(shown().join('')).toBe(left);
    await undo();
    expect(names().join('')).toBe('abcada');
    expect(shown().join('')).toBe('abcada');
  });

  it('keeps a copy further down that has not loaded yet', async () => {
    const list = [...songs('a'), ...Array.from({ length: 70 }, (_, i) => ({ uri: `s${i}` })), ...songs('ab')];
    await open(list.slice());
    expect(shown()).toHaveLength(50);
    await tap('remove', 0);
    expect(server).toEqual(list.slice(1));
  });

  it('handles both copies removed quickly', async () => {
    await open(songs('abcad'));
    await act(async () => (document.querySelectorAll('button.remove')[0] as HTMLElement).click());
    await tap('remove', 2);
    expect(names().join('')).toBe('bcd');
    expect(shown().join('')).toBe('bcd');
  });

  it('works when Spotify swapped in another version of the song', async () => {
    await open([{ uri: 'a', from: 'A' }, { uri: 'b' }, { uri: 'a', from: 'A' }]);
    await tap('remove', 2);
    expect(names()).toEqual(['A', 'b']);
  });

  it('tries again when putting a copy back fails, and says so if it never works', async () => {
    await open(songs('abab'));
    failAdds = 2;
    await tap('remove', 0, 20000);
    expect(names().join('')).toBe('bab');
    failAdds = 99;
    await tap('remove', 0, 60000);
    expect(names().join('')).toBe('a');
    await settle(); // the list reloads
    expect(h.toast.mock.lastCall![0]).toMatch(/also removed other copies/);
    expect(shown().join('')).toBe('a');
  });
});
