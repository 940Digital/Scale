import { memo } from 'react';
import { playlistSongCount, type Playlist } from '../api/spotify';

/** A playlist card (search results). Tapping opens it. Never shows a cover image. */
export const PlaylistRow = memo(function PlaylistRow({
  playlist,
  isCurrent,
  onOpen,
}: {
  playlist: Playlist;
  isCurrent: boolean;
  onOpen: (p: Playlist) => void;
}) {
  const count = playlistSongCount(playlist);
  const sub = count != null ? `${count} ${count === 1 ? 'song' : 'songs'}` : 'Playlist';
  return (
    <li>
      <button
        type="button"
        className={`volume${isCurrent ? ' volume--current' : ''}`}
        onClick={() => onOpen(playlist)}
        aria-label={`Open playlist ${playlist.name}`}
        aria-current={isCurrent ? 'true' : undefined}
      >
        <span className="volume__text">
          <span className="volume__name">{playlist.name}</span>
          <span className="volume__sub">{isCurrent ? `Now playing · ${sub}` : sub}</span>
        </span>
        <span className="volume__play" aria-hidden="true">
          Open
        </span>
      </button>
    </li>
  );
});
