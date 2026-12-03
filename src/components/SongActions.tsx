import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  addToPlaylist,
  ApiError,
  areLiked,
  likeSongs,
  playlistSongCount,
  unlikeSongs,
  type Playlist,
  type Track,
} from '../api/spotify';
import { session, SignedOutError } from '../auth/session';
import { usePlayer } from '../player/PlayerProvider';
import { CloseIcon } from './icons';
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
  choosePlaylistFor: (track: Track) => void;
  openAlbum: (albumId: string) => void;
  openArtist: (artist: { id: string; name: string }) => void;
  toast: (text: string, action?: Toast['action']) => void;
  fail: (err: unknown) => void;
  canEdit: (p: Playlist) => boolean;
  /** Only one swiped-open song at a time: opening one closes the last. */
  claimSwipe: (close: () => void) => void;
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
  noPlayer: 'Start a song first, then you can add songs to the queue.',
};

export function SongActionsProvider({
  children,
  meId,
  liked,
  playlists,
  onOpenAlbum,
  onOpenArtist,
}: {
  children: ReactNode;
  meId: string | null;
  liked: PagedList<Track>;
  playlists: PagedList<Playlist>;
  onOpenAlbum: (albumId: string) => void;
  onOpenArtist: (artist: { id: string; name: string }) => void;
}) {
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)');
  const { queue: queueSong } = usePlayer();
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [toastState, setToast] = useState<Toast | null>(null);
  const [picking, setPicking] = useState<Track | null>(null);
  const toastId = useRef(0);
  const pending = useRef(new Set<string>());
  const openSwipe = useRef<(() => void) | null>(null);

  // Everything in Liked Songs is liked.
  const likedUris = useMemo(() => new Set(liked.items.map((t) => t.uri)), [liked.items]);

  const toast = useCallback((text: string, action?: Toast['action']) => {
    toastId.current += 1;
    setToast({ id: toastId.current, text, action });
  }, []);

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
      if (isLiked(uri)) {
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
      } else {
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
      }
    },
    [isLiked, liked, setLiked, toast, fail],
  );

  const queue = useCallback(
    (track: Track) => {
      queueSong(track.uri)
        .then(() => toast(`Added "${track.name}" to your queue.`))
        .catch((err) => {
          if (err instanceof ApiError && err.status === 404) toast(MSG.noPlayer);
          else fail(err);
        });
    },
    [queueSong, toast, fail],
  );

  const canEdit = useCallback(
    (p: Playlist) => !!p.collaborative || (!!meId && p.owner?.id === meId),
    [meId],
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
      choosePlaylistFor: setPicking,
      openAlbum: onOpenAlbum,
      openArtist: onOpenArtist,
      toast,
      fail,
      canEdit,
      claimSwipe,
    }),
    [finePointer, meId, isLiked, checkLiked, toggleLike, queue, onOpenAlbum, onOpenArtist, toast, fail, canEdit, claimSwipe],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <ToastDock toast={toastState} onDone={() => setToast(null)} />
      {picking && (
        <PlaylistPicker
          track={picking}
          playlists={playlists}
          canEdit={canEdit}
          onClose={() => setPicking(null)}
          onPicked={(p) => {
            const track = picking;
            setPicking(null);
            addToPlaylist(p.id, [track.uri])
              .then(() => toast(`Added to ${p.name}.`))
              .catch(fail);
          }}
        />
      )}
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

/** "Add to playlist": a sheet listing the playlists she can change. */
function PlaylistPicker({
  track,
  playlists,
  canEdit,
  onClose,
  onPicked,
}: {
  track: Track;
  playlists: PagedList<Playlist>;
  canEdit: (p: Playlist) => boolean;
  onClose: () => void;
  onPicked: (p: Playlist) => void;
}) {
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
              Add to playlist
            </h2>
            <p className="picker__song">{track.name}</p>
          </div>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            <CloseIcon size={20} /> Close
          </button>
        </div>
        <ul className="side-list picker__list">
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
