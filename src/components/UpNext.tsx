import { useCallback, useEffect, useRef, useState } from 'react';
import { getQueue, type Track } from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { splitQueue } from '../player/userQueue';
import { CloseIcon } from './icons';
import { TrackRow } from './TrackRow';

/**
 * Up Next: the song playing now, then her queue (songs she added, which always play first), then
 * Next up (the rest of the playlist, album or list). A column on the right of wide
 * screens, a panel that slides in from the right on smaller ones.
 */
export function UpNext({ open, docked, onClose }: { open: boolean; docked: boolean; onClose: () => void }) {
  const { playback, shuffle, queueVersion, jumpTo, userQueue, syncQueue } = usePlayer();
  const track = playback?.track_window.current_track ?? null;
  const currentUri = track?.uri;
  const [items, setItems] = useState<Track[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Ask Spotify again whenever the song, shuffle or the queue changes. The short wait gives
  // Spotify a moment to catch up after a skip.
  useEffect(() => {
    if (!open || !currentUri) return;
    let cancelled = false;
    const t = setTimeout(() => {
      setLoading(true);
      getQueue()
        .then((q) => {
          if (cancelled) return;
          syncQueue(q.map((t) => t.uri));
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
  }, [open, currentUri, shuffle, queueVersion, retry]);

  // Opening it moves keyboard focus in; it does not steal focus when the page first loads with it open.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) closeRef.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open || docked) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, docked, onClose]);

  const list = items ?? [];
  const { queued, upcoming } = splitQueue(list, userQueue);
  const queuedRef = useRef(queued);
  const upcomingRef = useRef(upcoming);
  queuedRef.current = queued;
  upcomingRef.current = upcoming;
  const playQueued = useCallback((i: number) => {
    const t = queuedRef.current[i];
    if (t) jumpTo(t.uri, i, true);
  }, [jumpTo]);
  const playUpcoming = useCallback((i: number) => {
    const t = upcomingRef.current[i];
    if (t) jumpTo(t.uri, queuedRef.current.length + i, false);
  }, [jumpTo]);

  if (docked && !open) return null;
  const hidden = !open;
  const artists = track?.artists.map((a) => a.name).join(', ') ?? '';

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

      {!track ? (
        <p className="status">Nothing is playing yet. Tap any song and the songs that follow it show up here.</p>
      ) : (
        <>
          <section className="upnext__now" aria-label="Now playing">
            <p className="upnext__label">Now playing</p>
            <p className="upnext__song">{track.name}</p>
            <p className="upnext__by">{artists}</p>
          </section>

          {queued.length > 0 && (
            <section className="upnext__queue" aria-label="Your queue">
              <div className="upnext__queue-head">
                <span className="upnext__queue-title">Your queue</span>
                <span className="upnext__note">Plays first</span>
              </div>
              <ol className="contents upnext__list">
                {queued.map((t, i) => (
                  <TrackRow key={`q-${t.uri}-${i}`} track={t} index={i} isCurrent={false} onPlay={playQueued} />
                ))}
              </ol>
            </section>
          )}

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
              {queued.length > 0
                ? 'Nothing else is lined up. The music stops after your queue.'
                : 'Nothing else is lined up. The music stops after this song.'}
            </p>
          )}
          {upcoming.length > 0 && (
            <ol className="contents upnext__list" aria-label="Next up">
              {upcoming.map((t, i) => (
                <TrackRow key={`n-${t.uri}-${i}`} track={t} index={i} isCurrent={false} onPlay={playUpcoming} />
              ))}
            </ol>
          )}
        </>
      )}
    </aside>
  );
}
