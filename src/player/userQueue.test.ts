// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Track } from '../api/spotify';
import {
  advanceQueue,
  insertIntoQueue,
  moveInQueue,
  moveItem,
  removeFromQueue,
  appendToQueue,
  makeEntries,
  markSent,
  nextUpFrom,
  reconcileQueue,
  shuffleQueue,
  type QueuedEntry,
} from './userQueue';

const track = (id: string): Track => ({
  id,
  uri: `spotify:track:${id}`,
  name: `Song ${id}`,
  duration_ms: 1000,
  artists: [{ id: 'a', name: 'Artist' }],
  album: { id: 'al' },
});
const q = (...ids: string[]) => makeEntries(ids.map(track), 0);
const uris = (x: QueuedEntry[]) => x.map((e) => e.track.uri.split(':')[2]);

describe('makeEntries', () => {
  it('gives every entry its own id, even for the same song twice', () => {
    const e = makeEntries([track('1'), track('1')], 5);
    expect(e[0].id).not.toEqual(e[1].id);
  });

  it('keeps only what Up Next shows (no artwork sneaks in)', () => {
    const withArt = { ...track('1'), album: { id: 'al', images: [{ url: 'art.jpg' }] } } as unknown as Track;
    expect(JSON.stringify(makeEntries([withArt], 0))).not.toContain('art.jpg');
  });
});

describe('shuffleQueue', () => {
  it('keeps every song exactly once', () => {
    const s = shuffleQueue(q('1', '2', '3', '4', '5'), () => 0.3);
    expect(uris(s).sort()).toEqual(['1', '2', '3', '4', '5']);
  });

  it('leaves the song already handed to Spotify first', () => {
    const base = q('1', '2', '3', '4');
    const sent = markSent(base, base[0].id, 10);
    for (const r of [0, 0.5, 0.99]) expect(uris(shuffleQueue(sent, () => r))[0]).toBe('1');
  });

  it('does change the order', () => {
    expect(uris(shuffleQueue(q('1', '2', '3', '4'), () => 0))).not.toEqual(['1', '2', '3', '4']);
  });
});

describe('advanceQueue', () => {
  it('removes the first queued song once it starts', () => {
    expect(uris(advanceQueue(q('1', '2'), 'spotify:track:1'))).toEqual(['2']);
  });

  it('ignores other songs', () => {
    const base = q('1', '2');
    expect(advanceQueue(base, 'spotify:track:2')).toBe(base);
  });
});

describe('reconcileQueue', () => {
  it('hands a song over again when Spotify lost it', () => {
    const base = q('1', '2');
    const sent = markSent(base, base[0].id, 0);
    expect(reconcileQueue(sent, [], 10_000)[0].sentAt).toBeUndefined();
  });

  it('waits a few seconds before deciding', () => {
    const base = q('1');
    const sent = markSent(base, base[0].id, 9_000);
    expect(reconcileQueue(sent, [], 10_000)).toBe(sent);
  });
});

describe('nextUpFrom', () => {
  it('hides the queued song Spotify is holding', () => {
    const base = q('1');
    const sent = markSent(base, base[0].id, 0);
    expect(nextUpFrom([{ uri: 'spotify:track:1' }, { uri: 'spotify:track:x' }], sent)).toEqual([{ uri: 'spotify:track:x' }]);
  });

  it('shows Spotify\'s list as is when nothing was handed over', () => {
    const items = [{ uri: 'spotify:track:1' }];
    expect(nextUpFrom(items, q('1'))).toBe(items);
  });
});

describe('appendToQueue', () => {
  it('caps the queue at 1000 songs', () => {
    const big = makeEntries(Array.from({ length: 999 }, (_, i) => track(String(i))), 0);
    expect(appendToQueue(big, q('a', 'b', 'c'))).toHaveLength(1000);
  });
});

describe('drag and drop in her queue', () => {
  const mk = (ids: string[], sentFirst = false): QueuedEntry[] =>
    ids.map((id, i) => ({
      id,
      track: { id, uri: `spotify:track:${id}`, name: id, duration_ms: 1, artists: [] },
      at: 0,
      ...(sentFirst && i === 0 ? { sentAt: 1 } : {}),
    }));
  const ids = (q: QueuedEntry[]) => q.map((e) => e.id);

  it('inserts at a gap, never ahead of the song Spotify already has', () => {
    expect(ids(insertIntoQueue(mk(['a', 'b']), mk(['x']), 1))).toEqual(['a', 'x', 'b']);
    expect(ids(insertIntoQueue(mk(['a', 'b'], true), mk(['x']), 0))).toEqual(['a', 'x', 'b']);
    expect(ids(insertIntoQueue(mk([]), mk(['x']), 5))).toEqual(['x']);
  });

  it('moves a song up and down', () => {
    expect(ids(moveInQueue(mk(['a', 'b', 'c']), 'a', 3))).toEqual(['b', 'c', 'a']);
    expect(ids(moveInQueue(mk(['a', 'b', 'c']), 'c', 0))).toEqual(['c', 'a', 'b']);
    expect(ids(moveInQueue(mk(['a', 'b', 'c']), 'b', 2))).toEqual(['a', 'b', 'c']);
  });

  it('keeps the song Spotify already has first', () => {
    expect(ids(moveInQueue(mk(['a', 'b', 'c'], true), 'c', 0))).toEqual(['a', 'c', 'b']);
    expect(ids(moveInQueue(mk(['a', 'b', 'c'], true), 'a', 3))).toEqual(['a', 'b', 'c']);
    expect(ids(removeFromQueue(mk(['a', 'b'], true), 'a'))).toEqual(['a', 'b']);
    expect(ids(removeFromQueue(mk(['a', 'b'], true), 'b'))).toEqual(['a']);
  });

  it('moves items in a plain list', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'a', 'c', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });
});
