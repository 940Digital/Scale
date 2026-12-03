import { useCallback, useMemo, useState } from 'react';
import { getLikedSongs, getMyPlaylists, type Playlist } from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { LoadMoreSentinel } from './LoadMoreSentinel';
import { PlaylistRow, TrackRow } from './Rows';
import { ListStatus } from './ListStatus';
import { Ornament } from './Ornament';
import { usePagedList } from './usePagedList';

export function Home({ onSignOut }: { onSignOut: () => void }) {
  const liked = usePagedList(getLikedSongs, 'liked');
  const playlists = usePagedList(getMyPlaylists, 'playlists');
  const [likedOpen, setLikedOpen] = useState(true);
  const { playback, playTracks, playContext } = usePlayer();

  const currentUri = playback?.track_window.current_track?.uri;
  const contextUri = playback?.context.uri;
  const likedUris = useMemo(() => liked.items.map((t) => t.uri), [liked.items]);

  const playLiked = useCallback((i: number) => playTracks(likedUris, i), [playTracks, likedUris]);
  const playPlaylist = useCallback((p: Playlist) => playContext(p.uri), [playContext]);

  // Liked Songs load first; once they are all loaded (or hidden), playlists continue the list.
  const likedFinished = !likedOpen || !liked.hasMore;
  const onNearEnd = () => {
    if (!likedFinished) {
      if (!liked.error) liked.loadMore();
    } else if (playlists.hasMore && !playlists.error) {
      playlists.loadMore();
    }
  };
  const armKey = [liked.items.length, liked.loading, liked.hasMore, likedOpen, playlists.items.length, playlists.loading].join();

  const songCount = liked.total != null ? `${liked.total} ${liked.total === 1 ? 'song' : 'songs'}` : '';

  return (
    <div className="screen">
      <section aria-labelledby="liked-heading">
        <header className="chapter">
          <div>
            <h2 id="liked-heading" className="chapter__title">
              Liked Songs
            </h2>
            {songCount && <p className="chapter__sub">{songCount}</p>}
          </div>
          <button
            type="button"
            className="btn btn--ghost"
            aria-expanded={likedOpen}
            aria-controls="liked-list"
            onClick={() => setLikedOpen((o) => !o)}
          >
            {likedOpen ? 'Hide songs' : 'Show songs'}
          </button>
        </header>
        {likedOpen && (
          <>
            <ol className="contents" id="liked-list">
              {liked.items.map((t, i) => (
                <TrackRow key={`${t.id}-${i}`} track={t} index={i} isCurrent={t.uri === currentUri} onPlay={playLiked} />
              ))}
            </ol>
            <ListStatus
              list={liked}
              emptyText="You have no liked songs yet."
              errorText="Your liked songs didn't load. Check your internet connection."
            />
          </>
        )}
      </section>

      <Ornament />

      <section aria-labelledby="playlists-heading">
        <header className="chapter">
          <div>
            <h2 id="playlists-heading" className="chapter__title">
              Playlists
            </h2>
            <p className="chapter__sub">Tap one to play it from the start</p>
          </div>
        </header>
        <ul className="shelf">
          {playlists.items.map((p, i) => (
            <PlaylistRow key={`${p.id}-${i}`} playlist={p} isCurrent={p.uri === contextUri} onPlay={playPlaylist} />
          ))}
        </ul>
        {likedFinished && (
          <ListStatus
            list={playlists}
            emptyText="You have no playlists yet."
            errorText="Your playlists didn't load. Check your internet connection."
          />
        )}
      </section>

      <LoadMoreSentinel onVisible={onNearEnd} armKey={armKey} />

      {likedFinished && !playlists.hasMore && (
        <div className="screen-foot">
          <Ornament />
          <button type="button" className="btn btn--ghost" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
