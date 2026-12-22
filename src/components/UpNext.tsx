import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getQueue, type Track } from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { isExplicit } from '../player/explicit';
import { moveItem, nextUpFrom } from '../player/userQueue';
import { useDropZone, type DragItem } from './DragDrop';
import { ActionMenu, type Action } from './ActionMenu';
import { AddToListIcon, CloseIcon, QueueIcon, ShuffleIcon } from './icons';
import { useSongActions } from './SongActions';
import { TrackRow } from './TrackRow';

/**
 * Up Next: the song playing now, then her queue (its own card, which always plays first), then
 * Next up (the rest of the playlist, album or list). A column on the right of wide screens, a panel
 * that slides in from the right on smaller ones.
 */
export function UpNext({ open, docked, onClose }: { open: boolean; docked: boolean; onClose: () => void }) {
  const {
    playback,
    shuffle,
    queueVersion,
    jumpTo,
    userQueue,
    reconcile,
    playQueued,
    shuffleQueue,
    insertQueued,
    moveQueued,
    removeQueued,
    replaceNextUp,
    listeningOn,
  } = usePlayer();
  const { pickPlaylistForQueue, createPlaylistFromQueue, toast } = useSongActions();
  const track = playback?.track_window.current_track ?? null;
  const currentUri = track?.uri;
  const [items, setItems] = useState<Track[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const sentHead = userQueue[0]?.sentAt != null ? userQueue[0].id : null;

  // Ask Spotify for Next up whenever the song, shuffle or the queued song it holds changes. The
  // short wait gives Spotify a moment to catch up after a skip.
  useEffect(() => {
    if (!open || !currentUri) return;
    let cancelled = false;
    const t = setTimeout(() => {
      setLoading(true);
      getQueue()
        .then((q) => {
          if (cancelled) return;
          reconcile(q.map((x) => x.uri));
          setItems(q);
          setError(false);
        })
        .catch(() => {
          if (!cancelled) setError(true);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentUri, shuffle, queueVersion, sentHead, retry]);

  // Opening it moves keyboard focus in; it does not steal focus when the page first loads with it open.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) closeRef.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open || docked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open], [role="menu"]')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, docked, onClose]);

  const upcoming = useMemo(() => nextUpFrom(items ?? [], userQueue), [items, userQueue]);
  const queuedTracks = useMemo(() => userQueue.map((e) => e.track), [userQueue]);
  const upcomingRef = useRef(upcoming);
  upcomingRef.current = upcoming;
  const sentRef = useRef(sentHead);
  sentRef.current = sentHead;
  const playUpcoming = useCallback(
    (i: number) => {
      const t = upcomingRef.current[i];
      // Spotify's own list has the queued song it holds in front of these.
      if (t) jumpTo(t.uri, i + (sentRef.current ? 1 : 0));
    },
    [jumpTo],
  );

  /**
   * Changes Next up the way a drag asked. It shows straight away; Spotify catches up a moment later.
   * `undo` runs if Spotify couldn't take it (for a song moved out of her queue, it goes back).
   * `unseen` runs instead when Spotify won't show the whole list, so it has to stay as it is.
   */
  const editNextUp = (change: (list: Track[]) => Track[], unseen: () => void, undo?: () => void) => {
    const before = upcomingRef.current;
    const after = change(before);
    if (after === before) return;
    const wasShuffled = shuffle;
    setItems(after);
    void replaceNextUp(
      before.map((t) => t.uri),
      after.map((t) => t.uri),
    ).then((result) => {
      if (result !== 'done') setItems((now) => (now === after ? before : now));
      if (result === 'unseen') unseen();
      else if (result === 'failed') {
        undo?.();
        toast("Next up didn't change. Please try again.");
      } else if (wasShuffled) toast('Shuffle is off now, so Next up keeps your order.');
    });
  };

  const queueFull = userQueue.length >= 1000;
  // Her queue takes songs from anywhere; songs dragged in from Next up move rather than copy.
  useDropZone('queue', {
    accepts: (item) => !isExplicit(item.track) && (item.list === 'queue' || !queueFull),
    drop: (item: DragItem, gap) => {
      if (item.list === 'queue') {
        if (item.entryId) moveQueued(item.entryId, gap);
        return;
      }
      insertQueued([item.track], gap);
      if (item.list === 'nextup') {
        editNextUp(
          (list) => [...list.slice(0, item.index), ...list.slice(item.index + 1)],
          () => toast(`Added "${item.track.name}" to your queue. It stays in Next up too.`),
        );
      }
    },
  });
  // Next up needs the music on (paused is fine): Spotify can only change it while something plays.
  const canEditNextUp = !!track && !!listeningOn;
  useDropZone(canEditNextUp ? 'nextup' : null, {
    accepts: (item) => !isExplicit(item.track),
    drop: (item: DragItem, gap) => {
      if (item.list === 'nextup') {
        editNextUp(
          (list) => moveItem(list, item.index, gap),
          () => toast("Spotify doesn't let Broskify change the order of this list."),
        );
        return;
      }
      const at = Math.min(gap, upcomingRef.current.length);
      const insert = (list: Track[]) => [...list.slice(0, at), item.track, ...list.slice(at)];
      // Her queue plays right before Next up, and leaves the rest of the list whole.
      const queueInstead = () => {
        insertQueued([item.track], Infinity);
        toast(`"${item.track.name}" is in your queue instead, so it plays before Next up.`);
      };
      if (item.list === 'queue' && item.entryId) {
        const from = item.index;
        removeQueued(item.entryId);
        editNextUp(insert, queueInstead, () => insertQueued([item.track], from));
        return;
      }
      editNextUp(insert, queueInstead);
    },
  });

  const queueActions: Action[] = [
    { key: 'add-playlist', label: 'Add a playlist', icon: <QueueIcon />, tone: 'queue', run: pickPlaylistForQueue },
  ];
  if (userQueue.length > 1) {
    queueActions.push({
      key: 'shuffle',
      label: 'Shuffle queue',
      icon: <ShuffleIcon />,
      tone: 'shuffle',
      run: () => {
        shuffleQueue();
        toast('Your queue is shuffled.');
      },
    });
  }
  if (userQueue.length > 0) {
    queueActions.push({
      key: 'create',
      label: 'Make a playlist from queue',
      icon: <AddToListIcon />,
      tone: 'add',
      run: createPlaylistFromQueue,
    });
  }

  if (docked && !open) return null;
  const hidden = !open;
  const artists = track?.artists.map((a) => a.name).join(', ') ?? '';
  const n = userQueue.length;

  return (
    <aside
      id="up-next"
      className={`upnext${docked ? '' : ' upnext--drawer'}${open ? ' upnext--open' : ''}`}
      aria-label="Up next"
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
    >
      <div className="sidebar__top upnext__top">
        <h2 className="sidebar__title">Up next</h2>
        <button ref={closeRef} type="button" className="btn btn--ghost" onClick={onClose}>
          <CloseIcon size={20} /> Close
        </button>
      </div>

      {track && (
        <section className="upnext__now" aria-label="Now playing">
          <p className="upnext__label">Now playing</p>
          <p className="upnext__song">{track.name}</p>
          <p className="upnext__by">{artists}</p>
        </section>
      )}

      <section className="upnext__queue" aria-label="Your queue" data-drop="queue">
        <div className="upnext__queue-head">
          <span className="upnext__queue-title">Your queue</span>
          {n > 0 && <span className="upnext__count">{`${n} ${n === 1 ? 'song' : 'songs'}`}</span>}
          <ActionMenu label="Queue options" actions={queueActions} className="head-more head-more--small" />
        </div>
        {n > 0 ? (
          <ol className="contents upnext__list">
            {queuedTracks.map((t, i) => (
              <TrackRow
                key={userQueue[i].id}
                track={t}
                index={i}
                isCurrent={false}
                onPlay={playQueued}
                dragList="queue"
                dragId={userQueue[i].id}
                dragLocked={i === 0 && userQueue[i].sentAt != null}
              />
            ))}
          </ol>
        ) : (
          <p className="status upnext__empty">
            Songs you add with Add to queue, or drag here, play first. Use the ... button to add a whole playlist.
          </p>
        )}
      </section>

      {track ? (
        <section className="upnext__next" aria-label="Next up" data-drop={canEditNextUp ? 'nextup' : undefined}>
          <div className="side-head upnext__head">
            <span>Next up</span>
            {shuffle && <span className="upnext__badge">Shuffle is on</span>}
          </div>

          {items === null && loading && <p className="status">Loading what plays next...</p>}
          {error && (
            <div className="status">
              <p>Up next didn't load. Check your internet connection.</p>
              <button type="button" className="btn btn--ghost" onClick={() => setRetry((r) => r + 1)}>
                Try again
              </button>
            </div>
          )}
          {items !== null && !error && upcoming.length === 0 && (
            <p className="status">
              {n > 0
                ? 'Nothing else is lined up. The music stops after your queue.'
                : 'Nothing else is lined up. The music stops after this song.'}
            </p>
          )}
          {upcoming.length > 0 && (
            <ol className="contents upnext__list">
              {upcoming.map((t, i) => (
                <TrackRow
                  key={`n-${t.uri}-${i}`}
                  track={t}
                  index={i}
                  isCurrent={false}
                  onPlay={playUpcoming}
                  dragList="nextup"
                />
              ))}
            </ol>
          )}
        </section>
      ) : (
        <p className="status upnext__idle">Nothing is playing yet. Tap any song to start.</p>
      )}
    </aside>
  );
}
