// Thin Spotify Web API client. Only the endpoints this app needs.

import { API_BASE } from '../config';
import { session } from '../auth/session';
import { rememberTracks } from '../player/explicit';
import { queueWindow } from '../player/nextUp';

export class ApiError extends Error {
  constructor(
    public status: number,
    public reason: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface Track {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  artists: { id?: string; name: string }[];
  /** Spotify's explicit-lyrics flag. Explicit songs are shown but never played. */
  explicit?: boolean;
  /** Set when Spotify swapped in a version for her country. The playlist itself holds this one. */
  linked_from?: { uri?: string };
  /** Only the id, for "Go to album". The album's artwork is deliberately not modelled: Broskify never shows it. */
  album?: { id: string };
}

export interface AlbumInfo {
  id: string;
  uri: string;
  name: string;
  artists: { id?: string; name: string }[];
  total_tracks?: number;
  // images deliberately not modelled
}

export interface ArtistInfo {
  id: string;
  uri: string;
  name: string;
}

export interface Playlist {
  id: string;
  uri: string;
  name: string;
  owner?: { id?: string; display_name?: string | null };
  collaborative?: boolean;
  /** Renamed from `tracks` in Spotify's Feb 2026 API update; both are read. */
  items?: { total: number } | null;
  tracks?: { total: number } | null;
}

export interface Page<T> {
  items: T[];
  offset: number;
  total: number;
  next: string | null;
  /** Where the next page starts. Counts items left out of this page, so none are loaded twice. */
  nextOffset?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function request<T>(path: string, init: RequestInit = {}, attempt = 0): Promise<T> {
  const token = attempt === 1 ? await session.forceRefresh() : await session.getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });

  if (res.status === 401 && attempt === 0) return request<T>(path, init, 1);
  if (res.status === 429 && attempt < 2) {
    const wait = Math.min(Number(res.headers.get('Retry-After') ?? '1'), 10) * 1000;
    await sleep(wait);
    return request<T>(path, init, 2);
  }
  if (res.status === 204 || res.status === 202) return null as T;

  const text = await res.text();
  const json = text ? safeJson(text) : null;
  if (!res.ok) {
    const err = (json as { error?: { message?: string; reason?: string } } | null)?.error;
    throw new ApiError(res.status, err?.reason ?? '', err?.message ?? `Spotify returned ${res.status}`);
  }
  return json as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Where the page after this one starts, counted before anything is left out of it. */
function after(page: Page<unknown>): number {
  return page.offset + Math.max(page.items.length, 1);
}

function notNull<T>(x: T | null | undefined): x is T {
  return x != null;
}

/** Notes which songs on a page are explicit, so the player can refuse them. */
function remembered(page: Page<Track>): Page<Track> {
  rememberTracks(page.items);
  return page;
}

export async function getLikedSongs(offset: number, limit = 50): Promise<Page<Track>> {
  const page = await request<Page<{ track: Track | null }>>(`/me/tracks?limit=${limit}&offset=${offset}`);
  return remembered({ ...page, items: page.items.map((i) => i.track).filter(notNull), nextOffset: after(page) });
}

export async function getMyPlaylists(offset: number, limit = 50): Promise<Page<Playlist>> {
  const page = await request<Page<Playlist | null>>(`/me/playlists?limit=${limit}&offset=${offset}`);
  return { ...page, items: page.items.filter(notNull), nextOffset: after(page) };
}

type PlaylistEntry = {
  is_local?: boolean;
  /** Renamed from `track` in Spotify's Feb 2026 API update; both are read. */
  item?: (Track & { type?: string }) | null;
  track?: (Track & { type?: string }) | null;
};

/**
 * Songs in one playlist. Podcast episodes and local files are left out.
 * Since Feb 2026 Spotify only returns this for playlists the user owns or collaborates on;
 * for followed playlists it answers 403, which callers treat as "can play, can't list".
 */
export async function getPlaylistSongs(playlistId: string, offset: number, limit = 50): Promise<Page<Track>> {
  const page = await request<Page<PlaylistEntry | null>>(
    `/playlists/${encodeURIComponent(playlistId)}/items?limit=${limit}&offset=${offset}&market=from_token`,
  );
  const songs = page.items.map(songOf);
  const items = songs.filter(notNull);
  if (items.length < songs.length) partlyShown.add(playlistId);
  return remembered({ ...page, items, nextOffset: after(page) });
}

function songOf(e: PlaylistEntry | null): Track | null {
  const t = e && !e.is_local ? (e.item ?? e.track ?? null) : null;
  return t && (t.type === undefined || t.type === 'track') && t.uri ? t : null;
}

/** Playlists with podcasts or local files in them, which Broskify leaves out of the list. */
const partlyShown = new Set<string>();

/**
 * Spotify's own positions for songs at these places in the list Broskify shows. They differ once a
 * podcast or local file sits above the song, and using the wrong one would move a different song.
 */
export async function playlistPositions(playlistId: string, shown: number[]): Promise<number[]> {
  if (!partlyShown.has(playlistId)) return shown;
  const real: number[] = []; // real[i] is Spotify's position for the i-th song shown
  const last = Math.max(...shown);
  let end = 0;
  for (;;) {
    const page = await request<Page<PlaylistEntry | null>>(
      `/playlists/${encodeURIComponent(playlistId)}/items?limit=50&offset=${end}&market=from_token`,
    );
    page.items.forEach((e, i) => songOf(e) && real.push(end + i));
    end += page.items.length;
    if (real.length > last || page.next === null || !page.items.length) break;
  }
  return shown.map((i) => real[i] ?? end);
}

/** True when Spotify refuses to list a playlist's songs (it is someone else's playlist). */
export function isListingNotAllowed(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 403 || err.status === 404);
}

/** Spotify caps search pages at 10 results (Feb 2026 change). */
export const SEARCH_PAGE_SIZE = 10;

export async function searchTracks(q: string, offset: number): Promise<Page<Track>> {
  const res = await request<{ tracks: Page<Track | null> }>(
    `/search?type=track&market=from_token&limit=${SEARCH_PAGE_SIZE}&offset=${offset}&q=${encodeURIComponent(q)}`,
  );
  return remembered({ ...res.tracks, items: res.tracks.items.filter(notNull), nextOffset: after(res.tracks) });
}

export async function searchPlaylists(q: string, offset: number): Promise<Page<Playlist>> {
  const res = await request<{ playlists: Page<Playlist | null> }>(
    `/search?type=playlist&limit=${SEARCH_PAGE_SIZE}&offset=${offset}&q=${encodeURIComponent(q)}`,
  );
  return { ...res.playlists, items: res.playlists.items.filter(notNull), nextOffset: after(res.playlists) };
}

export type PlayBody = (
  | { uris: string[]; offset?: { position: number } }
  | { context_uri: string; offset?: { position: number } | { uri: string } }
) & { position_ms?: number };

/** Spotify doesn't say how many songs it takes at once. This many has always worked. */
const SAFE_URIS = 300;

export async function startPlayback(deviceId: string, body: PlayBody): Promise<null> {
  const send = (b: PlayBody) =>
    request<null>(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
      method: 'PUT',
      body: JSON.stringify(b),
    });
  try {
    return await send(body);
  } catch (err) {
    const tooLong = err instanceof ApiError && (err.status === 400 || err.status === 413 || err.status >= 500);
    if (!tooLong || !('uris' in body) || body.uris.length <= SAFE_URIS) throw err;
    const w = queueWindow(body.uris, body.offset?.position ?? 0, SAFE_URIS);
    return send({ ...body, uris: w.uris, offset: { position: w.position } });
  }
}

/** Moves the music to another device (a phone, the Spotify app, this browser). */
export function transferPlayback(deviceId: string, play = false): Promise<null> {
  return request<null>('/me/player', {
    method: 'PUT',
    body: JSON.stringify({ device_ids: [deviceId], play }),
  });
}

// ---------- Devices and remote control ----------

export interface Device {
  id: string | null;
  name: string;
  /** "Computer", "Smartphone", "Speaker", "TV" and so on. */
  type: string;
  is_active: boolean;
  /** Spotify won't take commands for this device (some TVs and cars). */
  is_restricted: boolean;
}

export async function getDevices(): Promise<Device[]> {
  const res = await request<{ devices?: Device[] } | null>('/me/player/devices');
  return res?.devices ?? [];
}

/** What Spotify is playing, on any device. Null when nothing is. */
export interface RemoteState {
  device: Device;
  is_playing: boolean;
  progress_ms: number | null;
  shuffle_state: boolean;
  repeat_state: 'off' | 'context' | 'track';
  context: { uri: string } | null;
  item: (Track & { type?: string }) | null;
}

export async function getPlayerState(): Promise<RemoteState | null> {
  const res = await request<RemoteState | null>('/me/player?market=from_token');
  if (res?.item && (res.item.type ?? 'track') === 'track') rememberTracks([res.item]);
  return res && res.device ? res : null;
}

const dev = (deviceId: string | null, first = true) =>
  deviceId ? `${first ? '?' : '&'}device_id=${encodeURIComponent(deviceId)}` : '';

export function resumePlayback(deviceId: string | null): Promise<void> {
  return request<null>(`/me/player/play${dev(deviceId)}`, { method: 'PUT' }).then(() => {});
}

export function pausePlayback(deviceId: string | null): Promise<void> {
  return request<null>(`/me/player/pause${dev(deviceId)}`, { method: 'PUT' }).then(() => {});
}

export function skipNext(deviceId: string | null): Promise<void> {
  return request<null>(`/me/player/next${dev(deviceId)}`, { method: 'POST' }).then(() => {});
}

export function skipPrevious(deviceId: string | null): Promise<void> {
  return request<null>(`/me/player/previous${dev(deviceId)}`, { method: 'POST' }).then(() => {});
}

export function seekTo(ms: number, deviceId: string | null): Promise<void> {
  return request<null>(`/me/player/seek?position_ms=${Math.max(0, Math.round(ms))}${dev(deviceId, false)}`, {
    method: 'PUT',
  }).then(() => {});
}

export type RepeatMode = 'off' | 'context' | 'track';

/** Loop: off, the whole playlist (context), or one song (track). */
export function setRepeat(mode: RepeatMode, deviceId: string | null): Promise<void> {
  return request<null>(`/me/player/repeat?state=${mode}${dev(deviceId, false)}`, { method: 'PUT' }).then(() => {});
}

export function playlistSongCount(p: Playlist): number | null {
  return p.items?.total ?? p.tracks?.total ?? null;
}

// ---------- Song actions ----------

export function getMe(): Promise<{ id: string }> {
  return request<{ id: string }>('/me');
}

export function addToQueue(uri: string, deviceId: string | null): Promise<void> {
  const device = deviceId ? `&device_id=${encodeURIComponent(deviceId)}` : '';
  return request<null>(`/me/player/queue?uri=${encodeURIComponent(uri)}${device}`, { method: 'POST' }).then(() => {});
}

/** Turns shuffle on or off for the songs playing now. */
export function setShuffle(on: boolean, deviceId: string | null): Promise<void> {
  const device = deviceId ? `&device_id=${encodeURIComponent(deviceId)}` : '';
  return request<null>(`/me/player/shuffle?state=${on}${device}`, { method: 'PUT' }).then(() => {});
}

/**
 * What plays after the current song: songs added with "Play next" first, then the rest of the
 * playlist or album (in shuffled order when shuffle is on). Podcasts are left out.
 */
export async function getQueue(): Promise<Track[]> {
  const res = await request<{ queue?: ((Track & { type?: string }) | null)[] } | null>('/me/player/queue');
  const songs = (res?.queue ?? []).filter((t): t is Track & { type?: string } => !!t && (t.type ?? 'track') === 'track' && !!t.uri);
  rememberTracks(songs);
  return songs;
}

/** Liked Songs. Since Feb 2026 these take Spotify URIs in the query string (max 40). */
export function likeSongs(uris: string[]): Promise<void> {
  return request<null>(`/me/library?uris=${uris.map(encodeURIComponent).join(',')}`, { method: 'PUT' }).then(() => {});
}

export function unlikeSongs(uris: string[]): Promise<void> {
  return request<null>(`/me/library?uris=${uris.map(encodeURIComponent).join(',')}`, { method: 'DELETE' }).then(() => {});
}

export async function areLiked(uris: string[]): Promise<boolean[]> {
  const res = await request<boolean[]>(`/me/library/contains?uris=${uris.map(encodeURIComponent).join(',')}`);
  return Array.isArray(res) ? res : uris.map(() => false);
}

export function addToPlaylist(playlistId: string, uris: string[], position?: number): Promise<unknown> {
  return request(`/playlists/${encodeURIComponent(playlistId)}/items`, {
    method: 'POST',
    body: JSON.stringify(position == null ? { uris } : { uris, position }),
  });
}

/** Moves one song inside a playlist: the song at `from` goes in front of the song now at `before`. */
export function reorderPlaylist(playlistId: string, from: number, before: number): Promise<unknown> {
  return request(`/playlists/${encodeURIComponent(playlistId)}/items`, {
    method: 'PUT',
    body: JSON.stringify({ range_start: from, insert_before: before, range_length: 1 }),
  });
}

const listedUri = (t: Track) => t.linked_from?.uri ?? t.uri;

/** The song was removed, but Spotify wouldn't take its other copies back. */
export class CopiesLostError extends Error {}

/**
 * Removes one copy of a song from a playlist: the `copy`-th from the top (0 is the first).
 * Spotify can only remove every copy at once, so the others are put straight back in their places.
 * `onlyCopy` skips looking for others, for when the whole playlist is on screen and shows just one.
 */
export async function removeFromPlaylist(playlistId: string, track: Track, copy: number, onlyCopy: boolean): Promise<void> {
  const path = `/playlists/${encodeURIComponent(playlistId)}/items`;
  let listed = listedUri(track);
  const putBack: number[] = [];
  if (!onlyCopy) {
    const all: (Track | null)[] = [];
    for (;;) {
      const page = await request<Page<PlaylistEntry | null>>(`${path}?limit=50&offset=${all.length}&market=from_token`);
      all.push(...page.items.map(songOf));
      if (page.next === null || !page.items.length) break;
    }
    const target = all.flatMap((t, i) => (t?.uri === track.uri ? [i] : []))[copy];
    if (target === undefined) throw new Error('That song is no longer in the playlist');
    listed = listedUri(all[target]!);
    all.forEach((t, i) => {
      if (t && i !== target && listedUri(t) === listed) putBack.push(i > target ? i - 1 : i);
    });
  }
  await request(path, { method: 'DELETE', body: JSON.stringify({ items: [{ uri: listed }] }) });
  // From the top down, so each one lands exactly where it was.
  for (const position of putBack) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await addToPlaylist(playlistId, [listed], position);
        break;
      } catch {
        if (attempt >= 3) throw new CopiesLostError();
        await sleep(500 * 2 ** attempt);
      }
    }
  }
}

export function getAlbum(id: string): Promise<AlbumInfo> {
  return request<AlbumInfo>(`/albums/${encodeURIComponent(id)}?market=from_token`);
}

export async function getAlbumSongs(id: string, offset: number): Promise<Page<Track>> {
  const page = await request<Page<(Track & { is_playable?: boolean }) | null>>(
    `/albums/${encodeURIComponent(id)}/tracks?limit=50&offset=${offset}&market=from_token`,
  );
  // Album songs come without an album reference; add it so every row can still offer "Go to album".
  return remembered({
    ...page,
    items: page.items.filter(notNull).map((t) => ({ ...t, album: { id } })),
    nextOffset: after(page),
  });
}

export function getArtist(id: string): Promise<ArtistInfo> {
  return request<ArtistInfo>(`/artists/${encodeURIComponent(id)}`);
}

/**
 * Songs by one artist. Spotify removed "artist top tracks" in Feb 2026, so this searches by the
 * artist's name and keeps only songs that really credit this artist.
 */
export async function getArtistSongs(artist: { id: string; name: string }, offset: number): Promise<Page<Track>> {
  const q = `artist:"${artist.name.replace(/"/g, '')}"`;
  const page = await searchTracks(q, offset);
  return {
    ...page,
    items: page.items.filter((t) => t.artists.some((a) => a.id === artist.id)),
  };
}

// ---------- Playlists: make, rename, delete ----------

/** Makes a new private playlist. Since Feb 2026 this is POST /me/playlists. */
export function createPlaylist(name: string): Promise<Playlist> {
  return request<Playlist>('/me/playlists', {
    method: 'POST',
    body: JSON.stringify({ name, public: false, description: 'Made in Broskify.' }),
  });
}

/** Adds any number of songs, 100 at a time (Spotify's limit per request). */
export async function addAllToPlaylist(playlistId: string, uris: string[]): Promise<void> {
  for (let i = 0; i < uris.length; i += 100) await addToPlaylist(playlistId, uris.slice(i, i + 100));
}

export function renamePlaylist(playlistId: string, name: string): Promise<void> {
  return request<null>(`/playlists/${encodeURIComponent(playlistId)}`, {
    method: 'PUT',
    body: JSON.stringify({ name }),
  }).then(() => {});
}

/**
 * Takes a playlist out of her library. For a playlist she made this is Spotify's "Delete";
 * Spotify keeps it for a while, so putting it back (Undo) works. Since Feb 2026 both use /me/library.
 */
export function removePlaylistFromLibrary(playlistUri: string): Promise<void> {
  return request<null>(`/me/library?uris=${encodeURIComponent(playlistUri)}`, { method: 'DELETE' }).then(() => {});
}

export function restorePlaylistToLibrary(playlistUri: string): Promise<void> {
  return request<null>(`/me/library?uris=${encodeURIComponent(playlistUri)}`, { method: 'PUT' }).then(() => {});
}

/** Loads every song of a list, page by page, up to `cap` songs. */
export async function getAllSongs(
  fetchPage: (offset: number) => Promise<Page<Track>>,
  cap = 500,
  from = 0,
): Promise<{ songs: Track[]; capped: boolean }> {
  const songs: Track[] = [];
  let offset = from;
  for (;;) {
    const page = await fetchPage(offset);
    songs.push(...page.items);
    offset = page.nextOffset ?? page.offset + Math.max(page.items.length, 1);
    if (songs.length >= cap) return { songs: songs.slice(0, cap), capped: true };
    if (page.next === null || offset >= page.total) return { songs, capped: false };
  }
}
