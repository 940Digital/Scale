// Thin Spotify Web API client. Only the endpoints this app needs.

import { API_BASE } from '../config';
import { session } from '../auth/session';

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

export interface Image {
  url: string;
  width: number | null;
  height: number | null;
}

export interface Track {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  artists: { name: string }[];
  album: { name: string; images: Image[] };
}

export interface Playlist {
  id: string;
  uri: string;
  name: string;
  images: Image[] | null;
  owner?: { display_name?: string | null };
  /** Renamed from `tracks` in Spotify's Feb 2026 API update; both are read. */
  items?: { total: number } | null;
  tracks?: { total: number } | null;
}

export interface Page<T> {
  items: T[];
  offset: number;
  total: number;
  next: string | null;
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

function notNull<T>(x: T | null | undefined): x is T {
  return x != null;
}

export async function getLikedSongs(offset: number, limit = 50): Promise<Page<Track>> {
  const page = await request<Page<{ track: Track | null }>>(`/me/tracks?limit=${limit}&offset=${offset}`);
  return { ...page, items: page.items.map((i) => i.track).filter(notNull) };
}

export async function getMyPlaylists(offset: number, limit = 50): Promise<Page<Playlist>> {
  const page = await request<Page<Playlist | null>>(`/me/playlists?limit=${limit}&offset=${offset}`);
  return { ...page, items: page.items.filter(notNull) };
}

/** Spotify caps search pages at 10 results (Feb 2026 change). */
export const SEARCH_PAGE_SIZE = 10;

export async function searchTracks(q: string, offset: number): Promise<Page<Track>> {
  const res = await request<{ tracks: Page<Track | null> }>(
    `/search?type=track&market=from_token&limit=${SEARCH_PAGE_SIZE}&offset=${offset}&q=${encodeURIComponent(q)}`,
  );
  return { ...res.tracks, items: res.tracks.items.filter(notNull) };
}

export async function searchPlaylists(q: string, offset: number): Promise<Page<Playlist>> {
  const res = await request<{ playlists: Page<Playlist | null> }>(
    `/search?type=playlist&limit=${SEARCH_PAGE_SIZE}&offset=${offset}&q=${encodeURIComponent(q)}`,
  );
  return { ...res.playlists, items: res.playlists.items.filter(notNull) };
}

export type PlayBody =
  | { uris: string[]; offset?: { position: number } }
  | { context_uri: string; offset?: { position: number } | { uri: string } };

export function startPlayback(deviceId: string, body: PlayBody): Promise<null> {
  return request<null>(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export function transferPlayback(deviceId: string): Promise<null> {
  return request<null>('/me/player', {
    method: 'PUT',
    body: JSON.stringify({ device_ids: [deviceId], play: false }),
  });
}

export function playlistSongCount(p: Playlist): number | null {
  return p.items?.total ?? p.tracks?.total ?? null;
}

/** Smallest image that is still at least `min` pixels wide, for crisp but light thumbnails. */
export function pickImage(images: Image[] | null | undefined, min = 64): string | undefined {
  if (!images || images.length === 0) return undefined;
  const sorted = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return (sorted.find((i) => (i.width ?? 0) >= min) ?? sorted[sorted.length - 1]).url;
}
