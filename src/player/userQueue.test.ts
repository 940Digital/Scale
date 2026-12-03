// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { advanceQueue, pruneQueue, splitQueue, type QueuedEntry } from './userQueue';

const t = (id: string) => ({ uri: `spotify:track:${id}` });
const e = (id: string, at = 0): QueuedEntry => ({ uri: `spotify:track:${id}`, at });

describe('splitQueue', () => {
  it('puts the songs she added first and the rest under Next up', () => {
    const { queued, upcoming } = splitQueue([t('q1'), t('q2'), t('a'), t('b')], [e('q1'), e('q2')]);
    expect(queued.map((x) => x.uri)).toEqual(['spotify:track:q1', 'spotify:track:q2']);
    expect(upcoming.map((x) => x.uri)).toEqual(['spotify:track:a', 'spotify:track:b']);
  });

  it('treats everything as Next up when nothing was added', () => {
    const { queued, upcoming } = splitQueue([t('a'), t('b')], []);
    expect(queued).toEqual([]);
    expect(upcoming).toHaveLength(2);
  });

  it('does not count a later playlist copy of a queued song as queued', () => {
    const { queued, upcoming } = splitQueue([t('q1'), t('a'), t('q1')], [e('q1')]);
    expect(queued).toHaveLength(1);
    expect(upcoming.map((x) => x.uri)).toEqual(['spotify:track:a', 'spotify:track:q1']);
  });

  it('handles the same song queued twice', () => {
    const { queued } = splitQueue([t('q1'), t('q1'), t('a')], [e('q1'), e('q1')]);
    expect(queued).toHaveLength(2);
  });
});

describe('pruneQueue', () => {
  it('forgets songs Spotify no longer lists', () => {
    expect(pruneQueue([e('q1'), e('gone')], ['spotify:track:q1'], 10_000)).toEqual([e('q1')]);
  });

  it('keeps a song added a moment ago even if Spotify has not listed it yet', () => {
    expect(pruneQueue([e('new', 9_000)], [], 10_000)).toEqual([e('new', 9_000)]);
  });
});

describe('advanceQueue', () => {
  it('drops a queued song once it starts, and anything skipped before it', () => {
    expect(advanceQueue([e('q1'), e('q2'), e('q3')], 'spotify:track:q2')).toEqual([e('q3')]);
  });

  it('leaves the queue alone for other songs', () => {
    const q = [e('q1')];
    expect(advanceQueue(q, 'spotify:track:a')).toBe(q);
  });
});
