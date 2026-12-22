import { describe, expect, it } from 'vitest';
import { matchesList, planNextUp, queueWindow, type NextUpChange } from './nextUp';

const songs = (n: number) => Array.from({ length: n }, (_, i) => `s${i}`);
const L = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const plan = (c: Partial<NextUpChange>, rand?: () => number) =>
  planNextUp({ current: 'a', before: [], after: [], full: L, shuffle: false, loop: false, ...c }, rand);

describe('planNextUp', () => {
  it('adding a song to a 100-song list leaves 101 songs, in order', () => {
    const full = songs(100);
    const before = full.slice(31, 51);
    const after = [...before.slice(0, 3), 'X', ...before.slice(3)];
    const p = plan({ current: 's30', before, after, full })!;
    expect(p.uris).toEqual([...full.slice(0, 34), 'X', ...full.slice(34)]);
    expect(p.index).toBe(30);
  });

  it('never replaces a list it cannot see', () => {
    const before = songs(20);
    expect(plan({ before, after: ['X', ...before], full: null })).toBeNull();
    expect(plan({ before: ['b'], after: ['X', 'b'], full: null, loop: true })).toBeNull();
  });

  it('still edits an unseen list when everything left is showing', () => {
    expect(plan({ before: ['b'], after: ['X', 'b'], full: null })).toEqual({ uris: ['a', 'X', 'b'], index: 0 });
  });

  it('keeps the whole list when a song from her queue is playing', () => {
    const p = plan({ current: 'Q', before: ['d', 'e'], after: ['X', 'd', 'e'] })!;
    expect(p).toEqual({ uris: ['a', 'b', 'c', 'Q', 'X', 'd', 'e', 'f', 'g'], index: 3 });
  });

  it('with Loop, a list that wraps round keeps one copy of each song', () => {
    const p = plan({ current: 'f', before: ['g', 'a', 'b'], after: ['g', 'X', 'a', 'b'], loop: true })!;
    expect(p).toEqual({ uris: ['c', 'd', 'e', 'f', 'g', 'X', 'a', 'b'], index: 3 });
    const before = ['g', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'a'];
    expect(plan({ current: 'f', before, after: ['X', ...before], loop: true })!.uris).toEqual([
      'f', 'X', 'g', 'a', 'b', 'c', 'd', 'e',
    ]);
  });

  it('follows the right copy of a repeated song', () => {
    const full = ['x', 'a', 'y', 'z', 'a', 'b', 'c'];
    expect(plan({ before: ['b'], after: ['b'], full })).toEqual({ uris: full, index: 4 });
  });

  it('removing a song takes out only that song', () => {
    expect(plan({ current: 'b', before: ['c', 'd'], after: ['d'] })!.uris).toEqual(['a', 'b', 'd', 'e', 'f', 'g']);
  });

  it('with shuffle, keeps every song once', () => {
    const p = plan({ current: 'c', before: ['f', 'a'], after: ['f', 'X', 'a'], shuffle: true }, () => 0)!;
    expect(p.uris.slice(0, 4)).toEqual(['c', 'f', 'X', 'a']);
    expect(p.uris.slice().sort()).toEqual(['X', ...L]);
  });
});

describe('matchesList', () => {
  it('needs half of what shows to be in the list', () => {
    expect(matchesList(['b', 'q'], L)).toBe(true);
    expect(matchesList(['b', 'q', 'r'], L)).toBe(false);
    expect(matchesList([], L)).toBe(false);
  });
});

describe('queueWindow', () => {
  it('sends the whole list when it fits, wherever the song is', () => {
    expect(queueWindow(songs(400), 390)).toEqual({ uris: songs(400), position: 390 });
  });
  it('cuts a very long list around the song', () => {
    const w = queueWindow(songs(3000), 2000);
    expect(w.uris.length).toBe(1000);
    expect(w.uris[w.position]).toBe('s2000');
    const end = queueWindow(songs(3000), 2990);
    expect(end.uris.length).toBe(1000);
    expect(end.uris[end.position]).toBe('s2990');
  });
});
