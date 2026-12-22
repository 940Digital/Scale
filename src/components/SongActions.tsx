import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  addAllToPlaylist,
  addToPlaylist,
  ApiError,
  areLiked,
  createPlaylist,
  getAllSongs,
  getLikedSongs,
  getPlaylistSongs,
  likeSongs,
  playlistSongCount,
  removePlaylistFromLibrary,
  renamePlaylist as renamePlaylistApi,
  restorePlaylistToLibrary,
  unlikeSongs,
  type Page,
  type Playlist,
  type Track,
} from '../api/spotify';
import { session, SignedOutError } from '../auth/session';
import { usePlayer } from '../player/PlayerProvider';
import { isExplicit } from '../player/explicit';
import { AskDialog, type Ask } from './Dialogs';
import { CloseIcon, LikedIcon } from './icons';
import { ListStatus } from './ListStatus';
import { LoadMoreSentinel } from './LoadMoreSentinel';
import { useMediaQuery } from './useMediaQuery';
import type { PagedList } from './usePagedList';

export type Toast = { id: number; text: string; action?: { label: string; run: () => void } };

interface SongActionsValue {
  /** Mouse or trackpad: songs show a "..." button on hover. Otherwise songs swipe. */
  finePointer: boolean;
  meId: string | null;
  /** true / false once known, undefined while unknown. */
  isLiked: (uri: string) => boolean | undefined;
  checkLiked: (uri: string) => void;
  toggleLike: (track: Track) => void;
  queue: (track: Track) => void;
  /** Adds every song of a list (up to 500) to her queue. */
  queueList: (name: string, fetchPage: (offset: number) => Promise<Page<Track>>) => void;
  /** Opens the list of playlists to add one to her queue. */
  pickPlaylistForQueue: () => void;
  createPlaylistFromQueue: () => void;
  renamePlaylist: (p: Playlist) => void;
  deletePlaylist: (p: Playlist) => void;
  /** Saved in her library (so "Remove" makes sense), as opposed to opened from search. */
  inLibrary: (p: Playlist) => boolean;
  isOwner: (p: Playlist) => boolean;
  choosePlaylistFor: (track: Track) => void;
  openAlbum: (albumId: string) => void;
  openArtist: (artist: { id: string; name: string }) => void;
  toast: (text: string, action?: Toast['action']) => void;
  fail: (err: unknown) => void;
  canEdit: (p: Playlist) => boolean;
  /** Only one swiped-open song at a time: opening one closes the last. */
  claimSwipe: (close: () => void) => void;
  /** Says why an explicit song didn't play. */
  explicitBlocked: () => void;
}

const Ctx = createContext<SongActionsValue | null>(null);

export function useSongActions(): SongActionsValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSongActions must be used inside SongActionsProvider');
  return v;
}

const MSG = {
  permission: 'Broskify needs your OK for this. Please sign in again to allow it.',
  failed: "That didn't work. Please check your internet connection and try again.",
  queueTooBig: 'Your queue is full (1,000 songs).',
  explicit: "Songs marked Explicit can't be played here.",
};

const QUEUE_CAP = 500;

type Picking = { kind: 'add'; track: Track } | { kind: 'queue' };

export function SongActionsProvider({
  children,
  meId,
  liked,
  playlists,
  onOpenAlbum,
  onOpenArtist,
  onOpenPlaylist,
  onPlaylistRenamed,
  onPlaylistGone,
}: {
  children: ReactNode;
  meId: string | null;
  liked: PagedList<Track>;
  playlists: PagedList<Playlist>;
  onOpenAlbum: (albumId: string) => void;
  onOpenArtist: (artist: { id: string; name: string }) => void;
  onOpenPlaylist: (p: Playlist) => void;
  onPlaylistRenamed: (p: Playlist) => void;
  onPlaylistGone: (p: Playlist) => void;
}) {
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)');
  const { queueSongs, userQueue } = usePlayer();
  const [ask, setAsk] = useState<Ask | null>(null);
  const askText = useCallback(
    (title: string, label: string, initial: string, confirm: string) =>
      new Promise<string | null>((resolve) => setAsk({ kind: 'text', title, label, initial, confirm, resolve })),
    [],
  );
  const askConfirm = useCallback(
    (title: string, body: string, confirm: string) =>
      new Promise<boolean>((resolve) => setAsk({ kind: 'confirm', title, body, confirm, resolve })),
    [],
  );
  const queueRef = useRef(userQueue);
  queueRef.current = userQueue;
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [toastState, setToast] = useState<Toast | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const toastId = useRef(0);
  const pending = useRef(new Set<string>());
  const openSwipe = useRef<(() => void) | null>(null);

  // Everything in Liked Songs is liked.
  const likedUris = useMemo(() => new Set(liked.items.map((t) => t.uri)), [liked.items]);

  const toast = useCallback((text: string, action?: Toast['action']) => {
    toastId.current += 1;
    setToast({ id: toastId.current, text, action });
  }, []);

  // Must stay the same function: a new one each time would keep restarting the message's timer.
  const clearToast = useCallback(() => setToast(null), []);

  const fail = useCallback(
    (err: unknown) => {
      if (err instanceof SignedOutError) return;
      if (err instanceof ApiError && err.status === 403 && /scope/i.test(err.message)) {
        toast(MSG.permission, {
          label: 'Sign in again',
          run: () => void session.beginLogin().then((url) => window.location.assign(url)),
        });
        return;
      }
      toast(MSG.failed);
    },
    [toast],
  );

  const isLiked = useCallback(
    (uri: string) => (uri in likedMap ? likedMap[uri] : likedUris.has(uri) ? true : undefined),
    [likedMap, likedUris],
  );

  const checkLiked = useCallback(
    (uri: string) => {
      if (uri in likedMap || likedUris.has(uri) || pending.current.has(uri)) return;
      pending.current.add(uri);
      areLiked([uri])
        .then(([v]) => setLikedMap((m) => ({ ...m, [uri]: !!v })))
        .catch(() => {})
        .finally(() => pending.current.delete(uri));
    },
    [likedMap, likedUris],
  );

  const setLiked = useCallback((uri: string, v: boolean) => setLikedMap((m) => ({ ...m, [uri]: v })), []);

  const toggleLike = useCallback(
    (track: Track) => {
      const uri = track.uri;
      const known = isLiked(uri);
      const add = () => {
        setLiked(uri, true);
        liked.insertAt(0, track);
        likeSongs([uri])
          .then(() =>
            toast('Added to Liked Songs.', {
              label: 'Undo',
              run: () => {
                setLiked(uri, false);
                liked.removeWhere((t) => t.uri === uri);
                unlikeSongs([uri]).catch(fail);
              },
            }),
          )
          .catch((err) => {
            setLiked(uri, false);
            liked.removeWhere((t) => t.uri === uri);
            fail(err);
          });
      };
      if (known === undefined) {
        // It may be liked already, further down than what has loaded: adding it again would show it twice.
        areLiked([uri])
          .then(([already]) => {
            if (!already) return add();
            setLiked(uri, true);
            toast('Already in Liked Songs.');
          })
          .catch(fail);
      } else if (known) {
        const at = liked.items.findIndex((t) => t.uri === uri);
        setLiked(uri, false);
        liked.removeWhere((t) => t.uri === uri);
        unlikeSongs([uri])
          .then(() =>
            toast('Removed from Liked Songs.', {
              label: 'Undo',
              run: () => {
                setLiked(uri, true);
                liked.insertAt(at < 0 ? 0 : at, track);
                likeSongs([uri]).catch(fail);
              },
            }),
          )
          .catch((err) => {
            setLiked(uri, true);
            if (at >= 0) liked.insertAt(at, track);
            fail(err);
          });
      } else add();
    },
    [isLiked, liked, setLiked, toast, fail],
  );

  const queue = useCallback(
    (track: Track) => {
      if (queueRef.current.length >= 1000) return toast(MSG.queueTooBig);
      if (isExplicit(track)) return toast(MSG.explicit);
      queueSongs([track]);
      toast(`Added "${track.name}" to your queue.`);
    },
    [queueSongs, toast],
  );

  const queueList = useCallback(
    (name: string, fetchPage: (offset: number) => Promise<Page<Track>>) => {
      toast(`Adding the songs from ${name} to your queue...`);
      getAllSongs(fetchPage, QUEUE_CAP)
        .then(({ songs, capped }) => {
          if (!songs.length) return toast(`${name} has no songs to add.`);
          const clean = songs.filter((t) => !isExplicit(t));
          const left = songs.length - clean.length;
          if (!clean.length) return toast(`Every song in ${name} is marked Explicit, so none were added.`);
          const room = 1000 - queueRef.current.length;
          if (room <= 0) return toast(MSG.queueTooBig);
          const added = clean.slice(0, room);
          queueSongs(added);
          const n = `${added.length} ${added.length === 1 ? 'song' : 'songs'}`;
          if (added.length < clean.length) return toast(`Added the first ${n} from ${name}. ${MSG.queueTooBig}`);
          const skipped = left ? ` ${left} marked Explicit ${left === 1 ? 'was' : 'were'} left out.` : '';
          toast(
            (capped ? `Added the first ${n} from ${name} to your queue.` : `Added ${n} from ${name} to your queue.`) +
              skipped,
          );
        })
        .catch(fail);
    },
    [queueSongs, toast, fail],
  );

  const canEdit = useCallback(
    (p: Playlist) => !!p.collaborative || (!!meId && p.owner?.id === meId),
    [meId],
  );
  const isOwner = useCallback((p: Playlist) => !!meId && p.owner?.id === meId, [meId]);
  const inLibrary = useCallback((p: Playlist) => playlists.items.some((x) => x.id === p.id), [playlists.items]);

  const createPlaylistFromQueue = useCallback(() => {
    const uris = queueRef.current.map((e) => e.track.uri);
    if (!uris.length) return;
    const today = new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
    void askText('Make a playlist from your queue', 'Playlist name', `My queue, ${today}`, 'Make playlist').then(
      (name) => {
        if (!name) return;
        createPlaylist(name)
          .then(async (p) => {
            await addAllToPlaylist(p.id, uris);
            const made: Playlist = { ...p, items: { total: uris.length } };
            playlists.insertAt(0, made);
            toast(`Made the playlist ${name} with ${uris.length} ${uris.length === 1 ? 'song' : 'songs'}.`, {
              label: 'Open it',
              run: () => onOpenPlaylist(made),
            });
          })
          .catch(fail);
      },
    );
  }, [askText, playlists, toast, fail, onOpenPlaylist]);

  const renamePlaylist = useCallback(
    (p: Playlist) => {
      void askText('Rename playlist', 'New name', p.name, 'Rename').then((name) => {
        if (!name || name === p.name) return;
        renamePlaylistApi(p.id, name)
          .then(() => {
            onPlaylistRenamed({ ...p, name });
            toast(`Renamed to ${name}.`);
          })
          .catch(fail);
      });
    },
    [askText, onPlaylistRenamed, toast, fail],
  );

  const deletePlaylist = useCallback(
    (p: Playlist) => {
      const mine = isOwner(p);
      const title = mine ? `Delete ${p.name}?` : `Remove ${p.name} from your library?`;
      const body = mine
        ? 'It disappears from your playlists. You can undo this right after.'
        : 'You can still find it again in Search. You can undo this right after.';
      void askConfirm(title, body, mine ? 'Delete' : 'Remove').then((ok) => {
        if (!ok) return;
        const at = playlists.items.findIndex((x) => x.id === p.id);
        removePlaylistFromLibrary(p.uri)
          .then(() => {
            playlists.removeWhere((x) => x.id === p.id);
            onPlaylistGone(p);
            toast(mine ? `Deleted ${p.name}.` : `Removed ${p.name}.`, {
              label: 'Undo',
              run: () => {
                restorePlaylistToLibrary(p.uri)
                  .then(() => playlists.insertAt(at < 0 ? 0 : at, p))
                  .catch(fail);
              },
            });
          })
          .catch(fail);
      });
    },
    [isOwner, askConfirm, playlists, onPlaylistGone, toast, fail],
  );

  const claimSwipe = useCallback((close: () => void) => {
    if (openSwipe.current && openSwipe.current !== close) openSwipe.current();
    openSwipe.current = close;
  }, []);

  const value = useMemo<SongActionsValue>(
    () => ({
      finePointer,
      meId,
      isLiked,
      checkLiked,
      toggleLike,
      queue,
      queueList,
      pickPlaylistForQueue: () => setPicking({ kind: 'queue' }),
      createPlaylistFromQueue,
      renamePlaylist,
      deletePlaylist,
      inLibrary,
      isOwner,
      choosePlaylistFor: (track: Track) => setPicking({ kind: 'add', track }),
      openAlbum: onOpenAlbum,
      openArtist: onOpenArtist,
      toast,
      fail,
      canEdit,
      claimSwipe,
      explicitBlocked: () => toast(MSG.explicit),
    }),
    [
      finePointer,
      meId,
      isLiked,
      checkLiked,
      toggleLike,
      queue,
      queueList,
      createPlaylistFromQueue,
      renamePlaylist,
      deletePlaylist,
      inLibrary,
      isOwner,
      onOpenAlbum,
      onOpenArtist,
      toast,
      fail,
      canEdit,
      claimSwipe,
    ],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <ToastDock toast={toastState} onDone={clearToast} />
      {picking && (
        <PlaylistPicker
          picking={picking}
          playlists={playlists}
          likedTotal={liked.total}
          canEdit={canEdit}
          onClose={() => setPicking(null)}
          onPicked={(p) => {
            const was = picking;
            setPicking(null);
            if (was.kind === 'queue') {
              if (p === 'liked') queueList('Liked Songs', getLikedSongs);
              else queueList(p.name, (offset) => getPlaylistSongs(p.id, offset));
              return;
            }
            if (p === 'liked') return;
            addToPlaylist(p.id, [was.track.uri])
              .then(() => {
                playlists.updateWhere(
                  (x) => x.id === p.id,
                  (x) => {
                    const n = playlistSongCount(x);
                    return n == null ? x : { ...x, items: { total: n + 1 } };
                  },
                );
                toast(`Added to ${p.name}.`);
              })
              .catch(fail);
          }}
        />
      )}
      {ask && <AskDialog key={ask.title} ask={ask} onDone={() => setAsk(null)} />}
    </Ctx.Provider>
  );
}

/** A short message above the player that fades away on its own. */
function ToastDock({ toast, onDone }: { toast: Toast | null; onDone: () => void }) {
  const [bottom, setBottom] = useState(140);
  useLayoutEffect(() => {
    if (!toast) return;
    const sheet = document.querySelector('.sheet');
    if (sheet) setBottom(sheet.getBoundingClientRect().height + 12);
  }, [toast]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDone, toast.action ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [toast, onDone]);

  return (
    <div className="toast-dock" aria-live="polite" style={{ bottom }}>
      {toast && (
        <div className="toast" key={toast.id}>
          <p>{toast.text}</p>
          {toast.action && (
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                toast.action?.run();
                onDone();
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A sheet listing her own playlists: "Add to playlist" for a song, or "Add a playlist to your queue"
 * (which also offers Liked Songs). Only her own playlists show, because Spotify only shares their songs.
 */
function PlaylistPicker({
  picking,
  playlists,
  likedTotal,
  canEdit,
  onClose,
  onPicked,
}: {
  picking: Picking;
  playlists: PagedList<Playlist>;
  likedTotal: number | null;
  canEdit: (p: Playlist) => boolean;
  onClose: () => void;
  onPicked: (p: Playlist | 'liked') => void;
}) {
  const forQueue = picking.kind === 'queue';
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const mine = playlists.items.filter(canEdit);

  return (
    <dialog
      ref={ref}
      className="picker"
      aria-labelledby="picker-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // tap outside the sheet
      }}
    >
      <div className="picker__inner">
        <div className="picker__head">
          <div>
            <h2 id="picker-title" className="picker__title">
              {forQueue ? 'Add a playlist to your queue' : 'Add to playlist'}
            </h2>
            <p className="picker__song">
              {forQueue ? `Its songs go after the ones already in your queue (up to ${QUEUE_CAP}).` : picking.track.name}
            </p>
          </div>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            <CloseIcon size={20} /> Close
          </button>
        </div>
        <ul className="side-list picker__list">
          {forQueue && (
            <li>
              <button type="button" className="side-item side-item--playlist" onClick={() => onPicked('liked')}>
                <span className="side-item__icon" aria-hidden="true">
                  <LikedIcon size={20} />
                </span>
                <span className="side-item__text">
                  <span className="side-item__name">Liked Songs</span>
                  {likedTotal != null && (
                    <span className="side-item__sub">{`${likedTotal} ${likedTotal === 1 ? 'song' : 'songs'}`}</span>
                  )}
                </span>
              </button>
            </li>
          )}
          {mine.map((p) => {
            const n = playlistSongCount(p);
            return (
              <li key={p.id}>
                <button type="button" className="side-item side-item--playlist" onClick={() => onPicked(p)}>
                  <span className="side-item__text">
                    <span className="side-item__name">{p.name}</span>
                    {n != null && <span className="side-item__sub">{`${n} ${n === 1 ? 'song' : 'songs'}`}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {!playlists.loading && !playlists.hasMore && mine.length === 0 && (
          <p className="status">You have no playlists of your own yet. Make one in the Spotify app first.</p>
        )}
        <ListStatus list={playlists} emptyText="" errorText="Your playlists didn't load. Check your internet connection." />
        <LoadMoreSentinel
          onVisible={() => {
            if (playlists.hasMore && !playlists.error) playlists.loadMore();
          }}
          armKey={`${playlists.items.length}-${playlists.loading}-${playlists.hasMore}`}
        />
      </div>
    </dialog>
  );
}
