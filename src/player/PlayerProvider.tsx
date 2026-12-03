import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PLAYER_NAME } from '../config';
import { session, SignedOutError } from '../auth/session';
import { ApiError, startPlayback, transferPlayback, type PlayBody } from '../api/spotify';

export const MESSAGES = {
  premium:
    'This player only works with Spotify Premium. This account can\'t play music here, but you can still listen in the regular Spotify app.',
  browser: "This browser can't play Spotify music. Please open this page in an up-to-date Chrome or Safari.",
  starting: 'The player is still getting ready. Please wait a few seconds and try again.',
  reconnecting: 'The player lost its connection and is reconnecting. Please tap the song again in a moment.',
  playFailed: "Spotify couldn't play that right now. Please try again.",
  songFailed: "Spotify couldn't play that song. Please pick another one.",
  tapPlay: 'Tap the play button to start the music.',
};

export type Notice = { kind: 'error' | 'info'; text: string };
export type PlayerStatus = 'loading' | 'ready' | 'error';

interface PlayerContextValue {
  status: PlayerStatus;
  playback: Spotify.PlaybackState | null;
  /** Date.now() when `playback` arrived, used to advance the progress bar smoothly. */
  receivedAt: number;
  notice: Notice | null;
  dismissNotice: () => void;
  playTracks: (uris: string[], index: number) => void;
  playContext: (contextUri: string, offset?: { uri: string }) => void;
  togglePlay: () => void;
  next: () => void;
  previous: () => void;
  seek: (ms: number) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

let sdkPromise: Promise<void> | null = null;
function loadSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve, reject) => {
      window.onSpotifyWebPlaybackSDKReady = () => resolve();
      const script = document.createElement('script');
      script.src = 'https://sdk.scdn.co/spotify-player.js';
      script.async = true;
      script.onerror = () => {
        sdkPromise = null;
        reject(new Error('sdk load failed'));
      };
      document.head.appendChild(script);
    });
  }
  return sdkPromise;
}

/** Spotify's play endpoint takes a list of URIs; keep it to a reasonable window around the tapped song. */
export function queueWindow(uris: string[], index: number, before = 50, total = 300) {
  const start = Math.max(0, index - before);
  return { uris: uris.slice(start, start + total), position: index - start };
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const playerRef = useRef<Spotify.Player | null>(null);
  const deviceRef = useRef<string | null>(null);
  const [status, setStatus] = useState<PlayerStatus>('loading');
  const [playback, setPlayback] = useState<Spotify.PlaybackState | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const premiumBlocked = useRef(false);

  const showError = useCallback((text: string) => setNotice({ kind: 'error', text }), []);

  useEffect(() => {
    let cancelled = false;
    let player: Spotify.Player | null = null;

    loadSdk()
      .then(() => {
        if (cancelled || !window.Spotify) return;
        player = new window.Spotify.Player({
          name: PLAYER_NAME,
          volume: 0.8,
          getOAuthToken: (cb) => {
            session.getAccessToken().then(cb).catch(() => {});
          },
        });
        playerRef.current = player;

        player.addListener('ready', ({ device_id }) => {
          deviceRef.current = device_id;
          setStatus('ready');
          transferPlayback(device_id).catch((err) => {
            if (err instanceof ApiError && err.reason === 'PREMIUM_REQUIRED') {
              premiumBlocked.current = true;
              showError(MESSAGES.premium);
            }
          });
        });
        player.addListener('not_ready', () => {
          deviceRef.current = null;
          setStatus('loading');
        });
        player.addListener('player_state_changed', (state) => {
          setPlayback(state);
          setReceivedAt(Date.now());
        });
        player.addListener('initialization_error', () => {
          setStatus('error');
          showError(MESSAGES.browser);
        });
        player.addListener('authentication_error', () => {
          session
            .forceRefresh()
            .then(() => playerRef.current?.connect())
            .catch(() => {});
        });
        player.addListener('account_error', () => {
          premiumBlocked.current = true;
          setStatus('error');
          showError(MESSAGES.premium);
        });
        player.addListener('playback_error', () => showError(MESSAGES.songFailed));
        player.addListener('autoplay_failed', () => setNotice({ kind: 'info', text: MESSAGES.tapPlay }));
        player.connect();
      })
      .catch(() => {
        if (!cancelled) {
          setStatus('error');
          showError(MESSAGES.browser);
        }
      });

    return () => {
      cancelled = true;
      player?.disconnect();
      playerRef.current = null;
      deviceRef.current = null;
    };
  }, [showError]);

  const play = useCallback(
    (body: PlayBody) => {
      if (premiumBlocked.current) return showError(MESSAGES.premium);
      const deviceId = deviceRef.current;
      if (!deviceId) return setNotice({ kind: 'info', text: MESSAGES.starting });
      // Mobile browsers only allow audio after a tap; this must run inside the tap handler.
      playerRef.current?.activateElement().catch(() => {});
      setNotice(null);
      startPlayback(deviceId, body).catch((err) => {
        if (err instanceof SignedOutError) return;
        if (err instanceof ApiError && err.reason === 'PREMIUM_REQUIRED') {
          premiumBlocked.current = true;
          return showError(MESSAGES.premium);
        }
        if (err instanceof ApiError && err.status === 404) {
          playerRef.current?.disconnect();
          playerRef.current?.connect();
          return showError(MESSAGES.reconnecting);
        }
        showError(MESSAGES.playFailed);
      });
    },
    [showError],
  );

  const value = useMemo<PlayerContextValue>(
    () => ({
      status,
      playback,
      receivedAt,
      notice,
      dismissNotice: () => setNotice(null),
      playTracks: (uris, index) => {
        const w = queueWindow(uris, index);
        play({ uris: w.uris, offset: { position: w.position } });
      },
      playContext: (contextUri, offset) => play(offset ? { context_uri: contextUri, offset } : { context_uri: contextUri }),
      togglePlay: () => {
        playerRef.current?.activateElement().catch(() => {});
        playerRef.current?.togglePlay().catch(() => showError(MESSAGES.playFailed));
      },
      next: () => void playerRef.current?.nextTrack().catch(() => {}),
      previous: () => void playerRef.current?.previousTrack().catch(() => {}),
      seek: (ms) => {
        setPlayback((p) => (p ? { ...p, position: ms } : p));
        setReceivedAt(Date.now());
        playerRef.current?.seek(ms).catch(() => {});
      },
    }),
    [status, playback, receivedAt, notice, play, showError],
  );

  // Lock-screen / headphone controls on phones. Title and artist only: no album name and no artwork,
  // and this runs after every track change so it replaces anything the Spotify player set.
  const currentUri = playback?.track_window.current_track?.uri;
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const t = playback?.track_window.current_track;
    navigator.mediaSession.metadata = t
      ? new MediaMetadata({ title: t.name, artist: t.artists.map((a) => a.name).join(', '), album: '', artwork: [] })
      : null;
    const p = playerRef.current;
    navigator.mediaSession.setActionHandler('play', () => p?.resume());
    navigator.mediaSession.setActionHandler('pause', () => p?.pause());
    navigator.mediaSession.setActionHandler('nexttrack', () => p?.nextTrack());
    navigator.mediaSession.setActionHandler('previoustrack', () => p?.previousTrack());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUri, playback?.paused]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
