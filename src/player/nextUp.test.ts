import { describe, expect, it } from 'vitest';
import { hiddenTail, takeoverUris } from './nextUp';

const L = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

describe('hiddenTail', () => {
  it('is empty when the whole list is unknown', () => {
    expect(hiddenTail('a', ['b', 'c'], null, false)).toEqual([]);
  });

  it('continues after the songs Spotify shows', () => {
    expect(hiddenTail('b', ['c', 'd'], L, false)).toEqual(['e', 'f', 'g']);
  });

  it('picks the copy of a repeated song that Spotify is following', () => {
    const list = ['x', 'a', 'y', 'z', 'a', 'b', 'c'];
    expect(hiddenTail('a', ['b'], list, false)).toEqual(['c']);
  });

  it('falls back to the rest of the list minus what shows when Spotify does not line up', () => {
    expect(hiddenTail('b', ['q', 'd'], L, false)).toEqual(['c', 'e', 'f', 'g']);
  });

  it('shuffles what is left when shuffle is on, leaving out the song playing and what shows', () => {
    const out = hiddenTail('c', ['f', 'a'], L, true, () => 0);
    expect(out.slice().sort()).toEqual(['b', 'd', 'e', 'g']);
  });
});

describe('takeoverUris', () => {
  it('puts the playing song first and caps the list', () => {
    expect(takeoverUris('a', ['c', 'b'], ['d'])).toEqual(['a', 'c', 'b', 'd']);
    const many = Array.from({ length: 400 }, (_, i) => `s${i}`);
    expect(takeoverUris('a', many, []).length).toBe(300);
  });
});
