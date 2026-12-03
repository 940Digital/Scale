import { useEffect, useState } from 'react';
import { usePlayer } from '../player/PlayerProvider';
import { DevicePicker } from './DevicePicker';
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, QueueIcon, RepeatIcon, RepeatOneIcon, ShuffleIcon } from './icons';
import { formatTime } from './time';

export { formatTime };

/** The Now Playing sheet: song and artist (never artwork), an ink progress line, and the controls. */
export function NowPlayingBar({ queueOpen, onToggleQueue }: { queueOpen: boolean; onToggleQueue: () => void }) {
  const { playback, receivedAt, status, togglePlay, next, previous, seek, shuffle, toggleShuffle, repeat, cycleRepeat } =
    usePlayer();
  const track = playback?.track_window.current_track ?? null;
  const paused = playback?.paused ?? true;
  const duration = playback?.duration ?? 0;

  // Advance the progress line locally between player updates.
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

  const artists = track?.artists.map((a) => a.name).join(', ') ?? '';
  const disabled = !track;

  let idleText = 'Tap any song to play it.';
  if (status === 'loading') idleText = 'Getting the player ready...';
  if (status === 'error') idleText = "Music can't play here right now.";

  return (
    <footer className="sheet" aria-label="Now playing">
      <div className="sheet__inner">
        <div className="sheet__text" aria-live="polite">
          {track ? (
            <>
              <span className="sheet__title">{track.name}</span>
              <span className="sheet__artist">{artists}</span>
            </>
          ) : (
            <span className="sheet__idle">{idleText}</span>
          )}
        </div>

        <div className="sheet__progress">
          <span className="sheet__time" aria-hidden="true">
            {formatTime(position)}
          </span>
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
          <span className="sheet__time" aria-hidden="true">
            {formatTime(duration)}
          </span>
        </div>

        <div className="sheet__controls">
          <button
            type="button"
            className={`ctrl ctrl--toggle${shuffle ? ' ctrl--on' : ''}`}
            onClick={toggleShuffle}
            disabled={disabled}
            aria-pressed={shuffle}
            aria-label="Shuffle"
            title={shuffle ? 'Shuffle is on' : 'Shuffle is off'}
          >
            <ShuffleIcon />
          </button>
          <button type="button" className="ctrl" onClick={previous} disabled={disabled} aria-label="Previous song">
            <PrevIcon />
          </button>
          <button
            type="button"
            className="seal"
            onClick={togglePlay}
            disabled={disabled}
            aria-label={paused ? 'Play' : 'Pause'}
          >
            {paused ? <PlayIcon size={30} /> : <PauseIcon size={30} />}
          </button>
          <button type="button" className="ctrl" onClick={next} disabled={disabled} aria-label="Next song">
            <NextIcon />
          </button>
          <button
            type="button"
            className={`ctrl ctrl--toggle${repeat !== 'off' ? ' ctrl--on' : ''}`}
            onClick={cycleRepeat}
            disabled={disabled}
            aria-label={repeat === 'track' ? 'Loop: this song' : repeat === 'context' ? 'Loop: whole playlist' : 'Loop: off'}
            title={repeat === 'track' ? 'Looping this song' : repeat === 'context' ? 'Looping the playlist' : 'Loop is off'}
          >
            {repeat === 'track' ? <RepeatOneIcon /> : <RepeatIcon />}
          </button>
          <button
            id="upnext-toggle"
            type="button"
            className={`ctrl ctrl--toggle${queueOpen ? ' ctrl--on' : ''}`}
            onClick={onToggleQueue}
            aria-expanded={queueOpen}
            aria-controls="up-next"
            aria-label="Up next"
            title={queueOpen ? 'Hide up next' : 'Show up next'}
          >
            <QueueIcon />
          </button>
        </div>

        <div className="sheet__device">
          <DevicePicker />
        </div>
      </div>
    </footer>
  );
}
