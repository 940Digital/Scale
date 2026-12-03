import { useEffect, useState } from 'react';
import { usePlayer } from '../player/PlayerProvider';
import { MusicIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon } from './icons';

export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function NowPlayingBar() {
  const { playback, receivedAt, status, togglePlay, next, previous, seek } = usePlayer();
  const track = playback?.track_window.current_track ?? null;
  const paused = playback?.paused ?? true;
  const duration = playback?.duration ?? 0;

  // Advance the progress bar locally between SDK updates.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (paused || !track) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [paused, track]);

  const livePosition = playback ? Math.min(duration, playback.position + (paused ? 0 : Math.max(0, now - receivedAt))) : 0;
  const [dragValue, setDragValue] = useState<number | null>(null);
  const position = dragValue ?? livePosition;

  const commitSeek = () => {
    if (dragValue !== null) seek(dragValue);
    setDragValue(null);
  };

  const art = track?.album.images.slice().sort((a, b) => (a.width ?? 0) - (b.width ?? 0)).find((i) => (i.width ?? 0) >= 64)?.url
    ?? track?.album.images[0]?.url;
  const artists = track?.artists.map((a) => a.name).join(', ') ?? '';
  const disabled = !track;

  let idleText = 'Tap any song to play it.';
  if (status === 'loading') idleText = 'Getting the player ready...';
  if (status === 'error') idleText = "Music can't play here right now.";

  return (
    <footer className="bar" aria-label="Now playing">
      <div className="bar__info">
        {art ? <img className="bar__art" src={art} alt="" /> : <span className="bar__art cover--empty"><MusicIcon /></span>}
        <div className="bar__text" aria-live="polite">
          {track ? (
            <>
              <span className="bar__title">{track.name}</span>
              <span className="bar__artist">{artists}</span>
            </>
          ) : (
            <span className="bar__artist">{idleText}</span>
          )}
        </div>
      </div>

      <div className="bar__progress">
        <span className="bar__time" aria-hidden="true">{formatTime(position)}</span>
        <input
          type="range"
          className="progress"
          min={0}
          max={Math.max(duration, 1)}
          step={1000}
          value={position}
          disabled={disabled}
          aria-label="Song position"
          aria-valuetext={`${formatTime(position)} of ${formatTime(duration)}`}
          style={{ '--pct': `${duration ? (position / duration) * 100 : 0}%` } as React.CSSProperties}
          onChange={(e) => setDragValue(Number(e.target.value))}
          onPointerUp={commitSeek}
          onTouchEnd={commitSeek}
          onKeyUp={commitSeek}
          onBlur={commitSeek}
        />
        <span className="bar__time" aria-hidden="true">{formatTime(duration)}</span>
      </div>

      <div className="bar__controls">
        <button type="button" className="ctrl" onClick={previous} disabled={disabled} aria-label="Previous song">
          <PrevIcon />
        </button>
        <button
          type="button"
          className="ctrl ctrl--main"
          onClick={togglePlay}
          disabled={disabled}
          aria-label={paused ? 'Play' : 'Pause'}
        >
          {paused ? <PlayIcon size={32} /> : <PauseIcon size={32} />}
        </button>
        <button type="button" className="ctrl" onClick={next} disabled={disabled} aria-label="Next song">
          <NextIcon />
        </button>
      </div>
    </footer>
  );
}
