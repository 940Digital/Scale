import { memo, useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from '../api/spotify';
import {
  AddToListIcon,
  AlbumIcon,
  ArtistIcon,
  LikedFilledIcon,
  LikedIcon,
  QueueIcon,
  TrashIcon,
} from './icons';
import { ActionMenu, type Action } from './ActionMenu';
import { useSongActions } from './SongActions';
import { formatTime } from './time';
import { isExplicit } from '../player/explicit';
import { useDrag } from './DragDrop';

/** What the list a song sits in allows: removing it (from this playlist or from Liked Songs). */
export interface RowContext {
  remove?: { label: string; run: (track: Track, index: number) => void };
  /** In Liked Songs, "remove" already means unlike, so the menu skips the separate Like item. */
  removeIsUnlike?: boolean;
  /** Already on this song's album page. */
  hideAlbum?: boolean;
  /** Already on this artist's page. */
  hideArtistId?: string;
}


/** A song laid out like a line in a book's table of contents. Never shows artwork. */
export const TrackRow = memo(function TrackRow({
  track,
  index,
  isCurrent,
  onPlay,
  context,
  dragList,
  dragId,
  dragLocked,
}: {
  track: Track;
  index: number;
  isCurrent: boolean;
  onPlay: (index: number) => void;
  context?: RowContext;
  /** The list this song can be dragged out of ('queue', 'nextup', 'playlist:<id>'...). */
  dragList?: string;
  /** Her queue's id for this entry. */
  dragId?: string;
  /** Can't be dragged (the queued song Spotify already has). */
  dragLocked?: boolean;
}) {
  const a = useSongActions();
  const dnd = useDrag();
  // Explicit songs stay in the list, marked, but can't be played or queued.
  const blocked = isExplicit(track);
  const artists = track.artists.map((x) => x.name).join(', ');
  const liked = a.isLiked(track.uri);
  const linkedArtists = track.artists.filter(
    (x): x is { id: string; name: string } => !!x.id && x.id !== context?.hideArtistId,
  );
  const albumId = context?.hideAlbum ? undefined : track.album?.id;

  const like: Action = {
    key: 'like',
    label: liked ? 'Remove from Liked Songs' : 'Add to Liked Songs',
    icon: liked ? <LikedFilledIcon /> : <LikedIcon />,
    tone: 'like',
    run: () => a.toggleLike(track),
  };
  const add: Action = {
    key: 'add',
    label: 'Add to playlist',
    icon: <AddToListIcon />,
    tone: 'add',
    run: () => a.choosePlaylistFor(track),
  };
  const queue: Action = { key: 'queue', label: 'Add to queue', icon: <QueueIcon />, tone: 'queue', run: () => a.queue(track) };
  const remove: Action | null = context?.remove
    ? { key: 'remove', label: context.remove.label, icon: <TrashIcon />, tone: 'remove', run: () => context.remove?.run(track, index) }
    : null;
  const album: Action | null = albumId
    ? { key: 'album', label: 'Go to album', icon: <AlbumIcon />, tone: 'album', run: () => a.openAlbum(albumId) }
    : null;
  const artistActions: Action[] = linkedArtists.map((x) => ({
    key: `artist-${x.id}`,
    label: linkedArtists.length > 1 ? `Go to ${x.name}` : 'Go to artist',
    icon: <ArtistIcon />,
    tone: 'artist',
    run: () => a.openArtist(x),
  }));

  // Swipe right shows like / add / queue; swipe left shows delete / album / artist.
  const startActions = blocked ? [like, add] : [like, add, queue];
  const endActions = [remove, album, artistActions[0]].filter((x): x is Action => !!x);
  // The desktop menu lists everything.
  const menuActions = [
    ...(blocked ? [] : [queue]),
    ...(context?.removeIsUnlike ? [] : [like]),
    add,
    ...(remove ? [remove] : []),
    ...(album ? [album] : []),
    ...artistActions,
  ];

  const swipe = useSwipe(
    !a.finePointer,
    startActions.length,
    endActions.length,
    a.claimSwipe,
    () => a.checkLiked(track.uri),
    dnd?.isDragging,
  );
  const canDrag = !!dnd && !!dragList && !dragLocked;
  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    swipe.handlers.onPointerDown?.(e);
    if (canDrag && swipe.open == null) dnd.press(e, { list: dragList, index, track, entryId: dragId }, swipe.wrapRef.current);
  };

  return (
    <li
      ref={swipe.wrapRef}
      className={`entry-wrap${a.finePointer ? ' entry-wrap--menu' : ''}${canDrag ? ' entry-wrap--drag' : ''}`}
      data-row={index}
      onPointerEnter={a.finePointer ? () => a.checkLiked(track.uri) : undefined}
      onFocus={a.finePointer ? () => a.checkLiked(track.uri) : undefined}
    >
      {!a.finePointer && (
        <>
          <SwipeTray side="start" actions={startActions} onDone={swipe.close} hidden={swipe.open !== 'start'} />
          <SwipeTray side="end" actions={endActions} onDone={swipe.close} hidden={swipe.open !== 'end'} />
        </>
      )}
      <button
        ref={swipe.entryRef}
        type="button"
        className={`entry${isCurrent ? ' entry--current' : ''}${blocked ? ' entry--explicit' : ''}`}
        onClick={() => {
          if (swipe.consumeClick()) return;
          if (blocked) return a.explicitBlocked();
          onPlay(index);
        }}
        {...swipe.handlers}
        onPointerDown={onPointerDown}
        title={dragLocked ? 'Plays next. Spotify already has this song, so it stays first.' : undefined}
        aria-disabled={blocked || undefined}
        aria-label={blocked ? `${track.name} by ${artists}. Explicit, can't be played` : `Play ${track.name} by ${artists}`}
        aria-current={isCurrent ? 'true' : undefined}
      >
        <span className="entry__num" aria-hidden="true">
          {index + 1}
        </span>
        <span className="entry__body">
          <span className="entry__line">
            <span className="entry__title">{track.name}</span>
            {blocked && (
              <span className="explicit-tag" aria-hidden="true">
                Explicit
              </span>
            )}
            <span className="entry__leader" aria-hidden="true" />
            <span className="entry__time" aria-hidden="true">
              {formatTime(track.duration_ms)}
            </span>
          </span>
          <span className="entry__by">{isCurrent ? <><b>Now playing</b> · {artists}</> : artists}</span>
        </span>
      </button>
      {a.finePointer && (
        <button
          type="button"
          className={`entry__like${liked ? ' entry__like--on' : ''}`}
          aria-label={liked ? `Remove ${track.name} from Liked Songs` : `Add ${track.name} to Liked Songs`}
          aria-pressed={!!liked}
          title={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
          onClick={() => a.toggleLike(track)}
        >
          {liked ? <LikedFilledIcon size={22} /> : <LikedIcon size={22} />}
        </button>
      )}
      {a.finePointer && (
        <ActionMenu label={`More for ${track.name}`} actions={menuActions} onOpen={() => a.checkLiked(track.uri)} />
      )}
    </li>
  );
});

/* ---------- Desktop: "..." button and its menu ---------- */

/* ---------- Phones and tablets: swipe the song sideways ---------- */

const BUTTON_W = 72;

function SwipeTray({
  side,
  actions,
  onDone,
  hidden,
}: {
  side: 'start' | 'end';
  actions: Action[];
  onDone: () => void;
  hidden: boolean;
}) {
  return (
    <div className={`swipe-tray swipe-tray--${side}`} aria-hidden={hidden || undefined} inert={hidden || undefined}>
      {actions.map((x) => (
        <button
          key={x.key}
          type="button"
          className={`swipe-btn swipe-btn--${x.tone}`}
          aria-label={x.label}
          onClick={() => {
            onDone();
            x.run();
          }}
        >
          {x.icon}
        </button>
      ))}
    </div>
  );
}

function useSwipe(
  enabled: boolean,
  nStart: number,
  nEnd: number,
  claim: (close: () => void) => void,
  onRevealStart: () => void,
  isDragging?: () => boolean,
) {
  const wrapRef = useRef<HTMLLIElement>(null);
  const entryRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<'start' | 'end' | null>(null);
  const g = useRef({ active: false, dragging: false, moved: false, x0: 0, y0: 0, base: 0, x: 0, revealed: false });

  const maxX = nStart * BUTTON_W;
  const minX = -nEnd * BUTTON_W;

  const paint = useCallback((x: number, animate: boolean) => {
    const el = entryRef.current;
    const wrap = wrapRef.current;
    if (!el || !wrap) return;
    g.current.x = x;
    el.style.transition = animate ? 'transform 0.24s cubic-bezier(0.2, 0.7, 0.2, 1)' : 'none';
    el.style.transform = x ? `translateX(${x}px)` : '';
    wrap.dataset.reveal = x > 0 ? 'start' : x < 0 ? 'end' : '';
  }, []);

  const close = useCallback(() => {
    setOpen(null);
    paint(0, true);
  }, [paint]);

  const settle = useCallback(
    (side: 'start' | 'end' | null) => {
      setOpen(side);
      paint(side === 'start' ? maxX : side === 'end' ? minX : 0, true);
      if (side) claim(close);
    },
    [paint, maxX, minX, claim, close],
  );

  const handlers = enabled
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          if (e.button !== 0) return;
          Object.assign(g.current, { active: true, dragging: false, moved: false, x0: e.clientX, y0: e.clientY, base: g.current.x });
        },
        onPointerMove: (e: React.PointerEvent) => {
          const s = g.current;
          if (!s.active) return;
          // The song was held and lifted: it is being dragged to another spot, not swiped.
          if (isDragging?.()) {
            s.active = false;
            if (s.dragging) paint(0, true);
            s.dragging = false;
            return;
          }
          const dx = e.clientX - s.x0;
          const dy = e.clientY - s.y0;
          if (!s.dragging) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            if (Math.abs(dx) <= Math.abs(dy)) {
              s.active = false; // a scroll, not a swipe
              return;
            }
            s.dragging = true;
            s.moved = true;
            entryRef.current?.setPointerCapture(e.pointerId);
          }
          let x = s.base + dx;
          // Resist past the buttons, and barely move toward a side with no buttons.
          if (x > maxX) x = maxX + (x - maxX) * 0.25;
          if (x < minX) x = minX + (x - minX) * 0.25;
          if (x > 0 && s.x <= 0 && !s.revealed) {
            s.revealed = true;
            onRevealStart();
          }
          paint(x, false);
        },
        onPointerUp: () => {
          const s = g.current;
          if (s.dragging) {
            const x = s.x;
            settle(x > maxX * 0.4 && nStart ? 'start' : x < minX * 0.4 && nEnd ? 'end' : null);
          }
          s.active = false;
          s.dragging = false;
          s.revealed = false;
        },
        onPointerCancel: () => {
          const s = g.current;
          if (s.dragging) settle(null);
          s.active = false;
          s.dragging = false;
          s.revealed = false;
        },
      }
    : {};

  /** True when this click ended a swipe, or closed an open row, and should not play the song. */
  const consumeClick = useCallback(() => {
    if (g.current.moved) {
      g.current.moved = false;
      return true;
    }
    if (open) {
      close();
      return true;
    }
    return false;
  }, [open, close]);

  // Switching to mouse mode (or the row's buttons changing) resets the row.
  useEffect(() => {
    if (!enabled && g.current.x) paint(0, false);
  }, [enabled, paint]);

  return { wrapRef, entryRef, open, close, handlers, consumeClick };
}
