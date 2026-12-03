import { useCallback, useMemo } from 'react';
import { getPlaylistSongs, isListingNotAllowed, playlistSongCount, type Playlist, type Track } from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { SongList } from './SongList';
import { usePagedList, type PagedList } from './usePagedList';

function ViewHeader({
  kicker,
  title,
  meta,
  onPlay,
  playDisabled,
}: {
  kicker: string;
  title: string;
  meta?: string;
  onPlay: () => void;
  playDisabled?: boolean;
}) {
  return (
    <header className="view-head">
      <p className="view-head__kicker">{kicker}</p>
      <h2 className="view-head__title">{title}</h2>
      <div className="view-head__row">
        {meta && <p className="view-head__meta">{meta}</p>}
        <button type="button" className="stamp-btn" onClick={onPlay} disabled={playDisabled}>
          Play
        </button>
      </div>
    </header>
  );
}

function songs(n: number | null) {
  return n == null ? undefined : `${n} ${n === 1 ? 'song' : 'songs'}`;
}

export function LikedView({ liked }: { liked: PagedList<Track> }) {
  const { playTracks } = usePlayer();
  const uris = useMemo(() => liked.items.map((t) => t.uri), [liked.items]);
  const play = useCallback((i: number) => playTracks(uris, i), [playTracks, uris]);
  return (
    <div className="screen">
      <ViewHeader
        kicker="Your library"
        title="Liked Songs"
        meta={songs(liked.total)}
        onPlay={() => play(0)}
        playDisabled={uris.length === 0}
      />
      <SongList
        list={liked}
        onPlay={play}
        emptyText="You have no liked songs yet."
        errorText="Your liked songs didn't load. Check your internet connection."
      />
    </div>
  );
}

export function PlaylistView({ playlist }: { playlist: Playlist }) {
  const { playContext } = usePlayer();
  const fetchPage = useCallback((offset: number) => getPlaylistSongs(playlist.id, offset), [playlist.id]);
  const list = usePagedList(fetchPage, playlist.id);
  const notAllowed = isListingNotAllowed(list.errorDetail);
  const count = playlistSongCount(playlist) ?? list.total;

  const playAt = useCallback(
    (i: number) => {
      const t = list.items[i];
      if (t) playContext(playlist.uri, { uri: t.uri });
    },
    [list.items, playContext, playlist.uri],
  );

  return (
    <div className="screen">
      <ViewHeader kicker="Playlist" title={playlist.name} meta={songs(count)} onPlay={() => playContext(playlist.uri)} />
      {notAllowed ? (
        <div className="status status--note">
          <p>Spotify only shares the song list for playlists you made yourself.</p>
          <p>Tap Play above to listen to this one from the start.</p>
        </div>
      ) : (
        <SongList
          list={list}
          onPlay={playAt}
          emptyText="This playlist has no songs yet."
          errorText="This playlist didn't load. Check your internet connection."
        />
      )}
    </div>
  );
}
