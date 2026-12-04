import { addToPlaylist, playlistSongCount, type Playlist, type Track } from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { useDropZone } from './DragDrop';
import { CloseIcon, LikedIcon, SearchIcon } from './icons';
import { ListStatus } from './ListStatus';
import { LoadMoreSentinel } from './LoadMoreSentinel';
import { useSongActions } from './SongActions';
import type { PagedList } from './usePagedList';

export type View =
  | { kind: 'liked' }
  | { kind: 'search' }
  | { kind: 'playlist'; playlist: Playlist }
  | { kind: 'album'; albumId: string }
  | { kind: 'artist'; artist: { id: string; name: string } };

/** Left column: Search, Liked Songs, then every playlist. Choosing one shows it in the middle. */
export function Sidebar({
  view,
  onSelect,
  liked,
  playlists,
  onSignOut,
  onClose,
}: {
  view: View;
  onSelect: (v: View) => void;
  liked: PagedList<Track>;
  playlists: PagedList<Playlist>;
  onSignOut: () => void;
  /** Present on phones, where the sidebar slides in over the page. */
  onClose?: () => void;
}) {
  const { playback } = usePlayer();
  const { canEdit, isLiked, toggleLike, toast, fail } = useSongActions();
  const contextUri = playback?.context.uri;
  // A song dropped on Liked Songs is liked.
  useDropZone('card:liked', {
    whole: true,
    accepts: (item) => item.list !== 'liked' && isLiked(item.track.uri) !== true,
    drop: (item) => toggleLike(item.track),
  });
  const current = (v: View) => {
    if (v.kind !== view.kind) return false;
    return v.kind !== 'playlist' || (view.kind === 'playlist' && view.playlist.id === v.playlist.id);
  };

  return (
    <>
      {onClose && (
        <div className="sidebar__top">
          <span className="sidebar__title">Library</span>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            <CloseIcon size={20} /> Close
          </button>
        </div>
      )}

      <ul className="side-list">
        <li>
          <button
            type="button"
            className="side-item"
            aria-current={current({ kind: 'search' }) ? 'page' : undefined}
            onClick={() => onSelect({ kind: 'search' })}
          >
            <span className="side-item__icon">
              <SearchIcon size={22} />
            </span>
            <span className="side-item__text">
              <span className="side-item__name">Search</span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className="side-item"
            data-drop="card:liked"
            aria-current={current({ kind: 'liked' }) ? 'page' : undefined}
            onClick={() => onSelect({ kind: 'liked' })}
          >
            <span className="side-item__icon">
              <LikedIcon size={22} />
            </span>
            <span className="side-item__text">
              <span className="side-item__name">Liked Songs</span>
              {liked.total != null && <span className="side-item__sub">{liked.total} songs</span>}
            </span>
          </button>
        </li>
      </ul>

      <h2 className="side-head">Playlists</h2>
      <ul className="side-list">
        {playlists.items.map((p, i) => (
          <PlaylistCard
            key={`${p.id}-${i}`}
            playlist={p}
            isPlaying={p.uri === contextUri}
            isCurrent={current({ kind: 'playlist', playlist: p })}
            editable={canEdit(p)}
            onSelect={() => onSelect({ kind: 'playlist', playlist: p })}
            onAdded={() =>
              playlists.updateWhere(
                (x) => x.id === p.id,
                (x) => {
                  const n = playlistSongCount(x);
                  return n == null ? x : { ...x, items: { total: n + 1 } };
                },
              )
            }
            toast={toast}
            fail={fail}
          />
        ))}
      </ul>
      <ListStatus
        list={playlists}
        emptyText="You have no playlists yet."
        errorText="Your playlists didn't load. Check your internet connection."
      />
      <LoadMoreSentinel
        onVisible={() => {
          if (playlists.hasMore && !playlists.error) playlists.loadMore();
        }}
        armKey={`${playlists.items.length}-${playlists.loading}-${playlists.hasMore}`}
      />

      <div className="sidebar__foot">
        <button type="button" className="btn btn--ghost" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </>
  );
}

/** A playlist in the left column. Her own playlists take songs dropped on them (added at the end). */
function PlaylistCard({
  playlist: p,
  isPlaying,
  isCurrent,
  editable,
  onSelect,
  onAdded,
  toast,
  fail,
}: {
  playlist: Playlist;
  isPlaying: boolean;
  isCurrent: boolean;
  editable: boolean;
  onSelect: () => void;
  onAdded: () => void;
  toast: (text: string) => void;
  fail: (err: unknown) => void;
}) {
  const count = playlistSongCount(p);
  const dropId = editable ? `card:${p.id}` : null;
  useDropZone(dropId, {
    whole: true,
    // Its own songs are moved inside the open playlist instead.
    accepts: (item) => item.list !== `playlist:${p.id}`,
    drop: (item) => {
      addToPlaylist(p.id, [item.track.uri])
        .then(() => {
          onAdded();
          toast(`Added "${item.track.name}" to ${p.name}.`);
        })
        .catch(fail);
    },
  });
  return (
    <li>
      <button
        type="button"
        className={`side-item side-item--playlist${isPlaying ? ' side-item--playing' : ''}`}
        data-drop={dropId ?? undefined}
        aria-current={isCurrent ? 'page' : undefined}
        onClick={onSelect}
      >
        <span className="side-item__text">
          <span className="side-item__name">{p.name}</span>
          <span className="side-item__sub">
            {isPlaying ? 'Now playing' : count != null ? `${count} ${count === 1 ? 'song' : 'songs'}` : 'Playlist'}
          </span>
        </span>
      </button>
    </li>
  );
}
