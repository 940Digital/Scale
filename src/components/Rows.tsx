import { memo } from 'react';
import { playlistSongCount, type Playlist, type Track } from '../api/spotify';
import { formatTime } from './time';

/** A song laid out like a line in a book's table of contents. Never shows artwork. */
export const TrackRow = memo(function TrackRow({
  track,
  index,
  isCurrent,
  onPlay,
}: {
  track: Track;
  index: number;
  isCurrent: boolean;
  onPlay: (index: number) => void;
}) {
  const artists = track.artists.map((a) => a.name).join(', ');
  return (
    <li>
      <button
        type="button"
        className={`entry${isCurrent ? ' entry--current' : ''}`}
        onClick={() => onPlay(index)}
        aria-label={`Play ${track.name} by ${artists}`}
        aria-current={isCurrent ? 'true' : undefined}
      >
        <span className="entry__num" aria-hidden="true">
          {index + 1}
        </span>
        <span className="entry__body">
          <span className="entry__line">
            <span className="entry__title">{track.name}</span>
            <span className="entry__leader" aria-hidden="true" />
            <span className="entry__time" aria-hidden="true">
              {formatTime(track.duration_ms)}
            </span>
          </span>
          <span className="entry__by">{isCurrent ? <><b>Now playing</b> · {artists}</> : artists}</span>
        </span>
      </button>
    </li>
  );
});

/** A playlist shown as a titled volume. Tapping plays it from the start. Never shows a cover image. */
export const PlaylistRow = memo(function PlaylistRow({
  playlist,
  isCurrent,
  onPlay,
}: {
  playlist: Playlist;
  isCurrent: boolean;
  onPlay: (p: Playlist) => void;
}) {
  const count = playlistSongCount(playlist);
  const sub = count != null ? `${count} ${count === 1 ? 'song' : 'songs'}` : 'Playlist';
  return (
    <li>
      <button
        type="button"
        className={`volume${isCurrent ? ' volume--current' : ''}`}
        onClick={() => onPlay(playlist)}
        aria-label={`Play playlist ${playlist.name}`}
        aria-current={isCurrent ? 'true' : undefined}
      >
        <span className="volume__text">
          <span className="volume__name">{playlist.name}</span>
          <span className="volume__sub">{isCurrent ? `Now playing · ${sub}` : sub}</span>
        </span>
        <span className="volume__play" aria-hidden="true">
          Play
        </span>
      </button>
    </li>
  );
});
