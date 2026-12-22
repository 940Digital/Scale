// Drops songs into Next up with the real player code, against a stand-in for Spotify that behaves
// like it: it shows 20 upcoming songs, repeats them with Loop, and won't list other people's playlists.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ zones: {} as Record<string, unknown>, toast: vi.fn() }));
vi.mock('../auth/session', () => ({
  session: { getAccessToken: async () => 't', forceRefresh: async () => 't' },
  SignedOutError: class extends Error {},
}));
vi.mock('./DragDrop', () => ({
  useDropZone: (id: string | null, spec: unknown) => {
    if (id) h.zones[id] = spec;
  },
}));
vi.mock('./SongActions', () => ({
  useSongActions: () => ({ pickPlaylistForQueue() {}, createPlaylistFromQueue() {}, toast: h.toast }),
}));
vi.mock('./TrackRow', () => ({ TrackRow: ({ track }: { track: { name: string } }) => <li>{track.name}</li> }));

import { PlayerProvider, usePlayer } from '../player/PlayerProvider';
import { UpNext } from './UpNext';

const uri = (n: number | string) => `spotify:track:s${n}`;
const track = (u: string) => ({ id: u.slice(14), uri: u, name: u.slice(14), duration_ms: 200000, explicit: false, artists: [{ id: 'x', name: 'A' }] });

let sp: { list: string[]; at: number; context: string | null; loop: boolean; shared: string[] | null; maxUris: number; plays: number; pos: number };
let player: ReturnType<typeof usePlayer>;
function Probe() {
  player = usePlayer();
  return null;
}
let emit: () => void;
let root: Root;

function sdkState() {
  return {
    paused: false, position: sp.pos, duration: 200000, timestamp: Date.now(), shuffle: false, repeat_mode: sp.loop ? 1 : 0,
    context: { uri: sp.context }, disallows: {},
    track_window: { current_track: track(sp.list[sp.at]), previous_tracks: [], next_tracks: [] },
  };
}
function upcoming() {
  const out: string[] = [];
  for (let i = sp.at + 1; out.length < 20 && (sp.loop || i < sp.list.length); i += 1) out.push(sp.list[i % sp.list.length]);
  return out;
}
const json = (v: unknown, status = 200) => new Response(v == null ? null : JSON.stringify(v), { status });

async function fakeFetch(input: string, init: RequestInit = {}) {
  const u = new URL(input);
  const p = u.pathname.replace('/v1', '');
  if (p === '/me/player/queue' && !init.method) return json({ queue: upcoming().map(track) });
  if (p === '/me/player/play') {
    const b = JSON.parse(init.body as string);
    if (b.uris.length > sp.maxUris) return json({ error: { message: 'too large' } }, 413);
    Object.assign(sp, { list: b.uris, at: b.offset.position, context: null, plays: sp.plays + 1 });
    emit();
    return json(null, 204);
  }
  if (/^\/playlists\/.*\/items$/.test(p)) {
    if (!sp.shared) return json({ error: { message: 'Forbidden' } }, 403);
    const off = Number(u.searchParams.get('offset'));
    return json({
      items: sp.shared.slice(off, off + 50).map((x) => ({ item: track(x) })),
      offset: off, total: sp.shared.length, next: off + 50 < sp.shared.length ? 'more' : null,
    });
  }
  if (p === '/me/player/devices') return json({ devices: [] });
  return json(null, 204);
}

const settle = (ms = 700) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function start(s: Partial<typeof sp>) {
  sp = { list: [], at: 0, context: null, loop: true, shared: null, maxUris: 5000, plays: 0, pos: 5000, ...s };
  const el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
  await act(async () => root.render(<PlayerProvider><UpNext open docked onClose={() => {}} /><Probe /></PlayerProvider>));
  await settle();
  await act(async () => emit());
  await settle();
}
const drop = async (gap: number) => {
  await act(async () => (h.zones.nextup as { drop: (item: unknown, gap: number) => void }).drop({ list: 'liked', index: 0, track: track(uri('NEW')) }, gap));
  await settle(1500);
};

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  h.zones = {};
  h.toast.mockClear();
  HTMLMediaElement.prototype.play = async () => {};
  HTMLMediaElement.prototype.pause = () => {};
  HTMLMediaElement.prototype.load = () => {};
  vi.stubGlobal('fetch', fakeFetch);
  class Player {
    on: Record<string, (x: unknown) => void> = {};
    constructor() {
      emit = () => this.on.player_state_changed?.(sdkState());
    }
    addListener(n: string, f: (x: unknown) => void) {
      this.on[n] = f;
      return true;
    }
    removeListener() {}
    async connect() {
      this.on.ready?.({ device_id: 'here' });
      return true;
    }
    disconnect() {}
    async setVolume() {}
    async togglePlay() {}
    async activateElement() {}
    async getCurrentState() {
      return sdkState();
    }
  }
  vi.stubGlobal('Spotify', { Player });
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const list = Array.from({ length: 120 }, (_, i) => uri(i));
const withNew = (at: number) => [...list.slice(0, at), uri('NEW'), ...list.slice(at)];

describe('dropping a song into Next up', () => {
  it('keeps all of her own playlist', async () => {
    await start({ list, at: 10, context: 'spotify:playlist:mine', shared: list });
    await drop(2);
    expect(sp.list).toEqual(withNew(13));
    expect(sp.list[sp.at]).toBe(uri(10));
    // And again, now that Spotify plays Broskify's own list.
    await drop(0);
    expect(sp.list.length).toBe(122);
  });

  it("leaves someone else's playlist whole and queues the song instead", async () => {
    await start({ list, at: 10, context: 'spotify:playlist:theirs' });
    await drop(2);
    expect(sp.plays).toBe(0);
    expect(sp.list).toEqual(list);
    expect(JSON.parse(localStorage.getItem('broskify.queue')!).length).toBe(1);
    expect(h.toast.mock.calls[0][0]).toContain('in your queue instead');
    expect(document.querySelectorAll('.upnext__next li').length).toBe(20);
  });

  it('keeps the whole list after the page was reloaded', async () => {
    localStorage.setItem('broskify.list', JSON.stringify(list));
    await start({ list, at: 10 });
    await drop(0);
    expect(sp.list).toEqual(withNew(11));
  });

  it('sends fewer songs, never 20, if Spotify says the list is too long', async () => {
    const long = Array.from({ length: 600 }, (_, i) => uri(i));
    await start({ list: long, at: 400, context: 'spotify:playlist:mine', shared: long, maxUris: 300 });
    await drop(0);
    expect(sp.list.length).toBe(300);
    expect(sp.list.slice(sp.at, sp.at + 2)).toEqual([uri(400), uri('NEW')]);
  });
});

describe('playing', () => {
  it('a queued copy of the playing song plays once, then leaves the queue', async () => {
    await start({ list, at: 0, pos: 190000 });
    await act(async () => player.queueSongs([track(uri(0))]));
    await settle(1500);
    expect(player.userQueue[0].sentAt).toBeDefined();
    sp.pos = 0; // the same song starts again
    await act(async () => emit());
    expect(player.userQueue).toEqual([]);
  });

  it('switching shuffle does not move the progress line back', async () => {
    await start({ list, at: 0, pos: 10000 });
    await settle(60000);
    await act(async () => player.toggleShuffle());
    expect(player.playback!.position).toBeGreaterThan(69000);
  });

  it('waits for the rest of a long list, unless she picks something else meanwhile', async () => {
    await start({ list, at: 0 });
    let done!: (u: string[]) => void;
    const more = () => new Promise<string[]>((r) => (done = r));
    await act(async () => player.playTracks(list.slice(0, 50), 3, more()));
    expect(sp.plays).toBe(0);
    await act(async () => done(list.slice(50)));
    await settle();
    expect(sp.list).toEqual(list);
    expect(sp.at).toBe(3);
    await act(async () => player.playTracks(list.slice(0, 50), 3, more()));
    await act(async () => player.playTracks([uri('other')], 0));
    await act(async () => done(list.slice(50)));
    await settle();
    expect(sp.list).toEqual([uri('other')]);
  });

  it('Space pauses even after the progress line was used', async () => {
    await start({ list, at: 0 });
    const line = document.body.appendChild(Object.assign(document.createElement('input'), { type: 'range' }));
    const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    await act(async () => line.dispatchEvent(e));
    expect(e.defaultPrevented).toBe(true);
  });
});
