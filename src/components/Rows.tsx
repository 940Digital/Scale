import { memo } from 'react';
import { pickImage, playlistSongCount, type Playlist, type Track } from '../api/spotify';
import { MusicIcon } from './icons';

function Cover({ src }: { src?: string }) {
  return src ? (
    <img className="cover" src={src} alt="" loading="lazy" decoding="async" />
  ) : (
    <span className="cover cover--empty">
      <MusicIcon />
    </span>
  );
}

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
        className={`row${isCurrent ? ' row--current' : ''}`}
        onClick={() => onPlay(index)}
        aria-label={`Play ${track.name} by ${artists}`}
        aria-current={isCurrent ? 'true' : undefined}
      >
        <Cover src={pickImage(track.album.images)} />
        <span className="row__text">
          <span className="row__title">{track.name}</span>
          <span className="row__sub">{isCurrent ? `Now playing · ${artists}` : artists}</span>
        </span>
      </button>
    </li>
  );
});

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
  const sub = count != null ? `Playlist · ${count} ${count === 1 ? 'song' : 'songs'}` : 'Playlist';
  return (
    <li>
      <button
        type="button"
        className={`row${isCurrent ? ' row--current' : ''}`}
        onClick={() => onPlay(playlist)}
        aria-label={`Play playlist ${playlist.name}`}
        aria-current={isCurrent ? 'true' : undefined}
      >
        <Cover src={pickImage(playlist.images)} />
        <span className="row__text">
          <span className="row__title">{playlist.name}</span>
          <span className="row__sub">{isCurrent ? `Now playing · ${sub}` : sub}</span>
        </span>
      </button>
    </li>
  );
});
