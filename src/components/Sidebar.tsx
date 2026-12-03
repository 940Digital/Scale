import { playlistSongCount, type Playlist, type Track } from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { CloseIcon, LikedIcon, SearchIcon } from './icons';
import { ListStatus } from './ListStatus';
import { LoadMoreSentinel } from './LoadMoreSentinel';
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
  const contextUri = playback?.context.uri;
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
        {playlists.items.map((p, i) => {
          const count = playlistSongCount(p);
          const isPlaying = p.uri === contextUri;
          return (
            <li key={`${p.id}-${i}`}>
              <button
                type="button"
                className={`side-item side-item--playlist${isPlaying ? ' side-item--playing' : ''}`}
                aria-current={current({ kind: 'playlist', playlist: p }) ? 'page' : undefined}
                onClick={() => onSelect({ kind: 'playlist', playlist: p })}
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
        })}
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
