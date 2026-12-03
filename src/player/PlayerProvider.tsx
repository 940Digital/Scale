import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PLAYER_NAME } from '../config';
import { session, SignedOutError } from '../auth/session';
import { addToQueue, ApiError, getQueue, setShuffle, startPlayback, transferPlayback, type PlayBody, type Track } from '../api/spotify';
import {
  advanceQueue,
  appendToQueue,
  makeEntries,
  markSent,
  readQueue,
  reconcileQueue,
  saveQueue,
  shuffleQueue,
  type QueuedEntry,
} from './userQueue';

export const MESSAGES = {
  premium:
    'This player only works with Spotify Premium. This account can\'t play music here, but you can still listen in the regular Spotify app.',
  browser: "This browser can't play Spotify music. Please open this page in an up-to-date Chrome or Safari.",
  starting: 'The player is still getting ready. Please wait a few seconds and try again.',
  reconnecting: 'The player lost its connection and is reconnecting. Please tap the song again in a moment.',
  playFailed: "Spotify couldn't play that right now. Please try again.",
  songFailed: "Spotify couldn't play that song. Please pick another one.",
  tapPlay: 'Tap the play button to start the music.',
  shuffleFailed: "Shuffle didn't change. Please try again.",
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
  /** Adds songs to the end of her queue. */
  queueSongs: (tracks: Track[]) => void;
  /** Shuffles her queue (not the playlist). */
  shuffleQueue: () => void;
  shuffle: boolean;
  toggleShuffle: () => void;
  /** Goes up by one whenever the songs coming up change (a song queued, shuffle switched). */
  queueVersion: number;
  /** Her queue, in play order. It plays before Next up. */
  userQueue: QueuedEntry[];
  /** Up Next passes Spotify's latest list here, to check Spotify still holds the song it was handed. */
  reconcile: (apiUris: string[]) => void;
  /** Plays the song at `index` in her queue; the queued songs before it are skipped, as in Spotify. */
  playQueued: (index: number) => void;
  /** Plays a song from Next up. `ahead` is how many songs Spotify has before it (0 for the very next). */
  jumpTo: (uri: string, ahead: number) => void;
}

/** Hand the next queued song to Spotify this long before the current song ends. */
const FEED_BEFORE_END_MS = 15000;

const PlayerContext = createContext<PlayerContextValue | null>(null);

let sdkPromise: Promise<void> | null = null;

/**
 * Spotify's player makes its sound inside its own hidden frame, so headphone, AirPod and keyboard
 * media buttons go there and never reach this page. Playing an inaudible loop here while music plays
 * makes this page the one the phone or computer treats as "playing", so those buttons come to the
 * handlers below. The clip is 20 s long because browsers ignore short clips for media controls, and it
 * sits in the page because Safari only counts audio that is part of the page.
 */
function createKeepAlive(): HTMLAudioElement | null {
  if (typeof document === 'undefined') return null;
  const a = document.createElement('audio');
  a.src = '/keepalive.wav';
  a.loop = true;
  a.preload = 'auto';
  a.setAttribute('playsinline', '');
  a.setAttribute('aria-hidden', 'true');
  a.hidden = true;
  return a;
}

/** Typing in a box should never pause the music. */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || !!el.closest?.('[role="menu"]');
}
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
  const [queueVersion, setQueueVersion] = useState(0);
  const bumpQueue = useCallback(() => setQueueVersion((v) => v + 1), []);
  const [userQueue, setUserQueueState] = useState<QueuedEntry[]>(readQueue);
  // A ref copy so async steps (handing songs to Spotify) always see the latest queue.
  const queueRef = useRef(userQueue);
  const setUserQueue = useCallback((fn: (q: QueuedEntry[]) => QueuedEntry[]) => {
    const next = fn(queueRef.current);
    if (next === queueRef.current) return;
    queueRef.current = next;
    setUserQueueState(next);
  }, []);
  useEffect(() => saveQueue(userQueue), [userQueue]);
  const feeding = useRef<Promise<void> | null>(null);

  /** Hands the first queued song to Spotify, once. Resolves when Spotify has it (or refused). */
  const feedHead = useCallback((): Promise<void> => {
    if (feeding.current) return feeding.current;
    const head = queueRef.current[0];
    if (!head || head.sentAt != null) return Promise.resolve();
    feeding.current = addToQueue(head.track.uri, deviceRef.current)
      .then(() => setUserQueue((q) => markSent(q, head.id, Date.now())))
      .catch(() => {})
      .finally(() => {
        feeding.current = null;
      });
    return feeding.current;
  }, [setUserQueue]);
  /** The song list last started with playTracks, so Up Next can jump within it. */
  const lastUris = useRef<string[]>([]);
  const keepAlive = useRef<HTMLAudioElement | null>(null);
  const keepAlivePausing = useRef(false);
  if (keepAlive.current === null) keepAlive.current = createKeepAlive();

  /** Must also run inside taps: phones only let audio start from a user action. */
  const startKeepAlive = useCallback(() => {
    keepAlive.current?.play().catch(() => {});
  }, []);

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
      startKeepAlive();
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
    [showError, startKeepAlive],
  );

  const skipForward = useCallback((ahead: number) => {
    void (async () => {
      for (let i = 0; i <= ahead; i += 1) await playerRef.current?.nextTrack().catch(() => {});
    })();
  }, []);

  const value = useMemo<PlayerContextValue>(
    () => ({
      status,
      playback,
      receivedAt,
      notice,
      dismissNotice: () => setNotice(null),
      playTracks: (uris, index) => {
        lastUris.current = uris;
        const w = queueWindow(uris, index);
        play({ uris: w.uris, offset: { position: w.position } });
      },
      playContext: (contextUri, offset) => play(offset ? { context_uri: contextUri, offset } : { context_uri: contextUri }),
      togglePlay: () => {
        playerRef.current?.activateElement().catch(() => {});
        if (playback?.paused !== false) startKeepAlive();
        playerRef.current?.togglePlay().catch(() => showError(MESSAGES.playFailed));
      },
      next: () => {
        // Her queue comes first: make sure Spotify has the next queued song before skipping.
        void feedHead().then(() => playerRef.current?.nextTrack().catch(() => {}));
      },
      previous: () => void playerRef.current?.previousTrack().catch(() => {}),
      seek: (ms) => {
        setPlayback((p) => (p ? { ...p, position: ms } : p));
        setReceivedAt(Date.now());
        playerRef.current?.seek(ms).catch(() => {});
      },
      queueSongs: (tracks) => setUserQueue((q) => appendToQueue(q, makeEntries(tracks, Date.now()))),
      shuffleQueue: () => setUserQueue((q) => shuffleQueue(q)),
      userQueue,
      reconcile: (apiUris) => setUserQueue((q) => reconcileQueue(q, apiUris, Date.now())),
      playQueued: (index) => {
        const target = queueRef.current[index];
        if (!target) return;
        void (async () => {
          // A song already handed to Spotify will play first whatever happens, so let it go by.
          if (index > 0 && queueRef.current[0]?.sentAt != null) {
            await playerRef.current?.nextTrack().catch(() => {});
          }
          setUserQueue((q) => {
            const i = q.findIndex((e) => e.id === target.id);
            return i < 0 ? q : q.slice(i);
          });
          await feedHead();
          await playerRef.current?.nextTrack().catch(() => {});
        })();
      },
      shuffle: !!playback?.shuffle,
      toggleShuffle: () => {
        if (!playback) return;
        const on = !playback.shuffle;
        // Show the change straight away; the player confirms it a moment later.
        setPlayback((p) => (p ? { ...p, shuffle: on } : p));
        setShuffle(on, deviceRef.current)
          .then(bumpQueue)
          .catch((err) => {
            setPlayback((p) => (p ? { ...p, shuffle: !on } : p));
            if (!(err instanceof SignedOutError)) showError(MESSAGES.shuffleFailed);
          });
      },
      queueVersion,
      jumpTo: (uri, ahead) => {
        const ctx = playback?.context?.uri ?? '';
        const inList = lastUris.current.indexOf(uri);
        if (!ctx && inList >= 0) {
          const w = queueWindow(lastUris.current, inList);
          play({ uris: w.uris, offset: { position: w.position } });
        } else if (/^spotify:(playlist|album):/.test(ctx)) {
          play({ context_uri: ctx, offset: { uri } });
        } else {
          // Anything else (an artist mix): skip forward to it.
          skipForward(ahead);
        }
      },
    }),
    [status, playback, receivedAt, notice, play, showError, startKeepAlive, bumpQueue, queueVersion, userQueue, skipForward, feedHead, setUserQueue],
  );

  // The loop lives in the page while signed in, and is removed on sign-out.
  useEffect(() => {
    const el = keepAlive.current;
    if (el && !el.isConnected) document.body.appendChild(el);
    return () => {
      el?.pause();
      el?.remove();
    };
  }, []);

  // Keyboard: media keys when the browser passes them to the page, plus Space to play or pause and
  // Shift + Right / Left arrow to skip, the same keys the Spotify app uses.
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const v = latest.current;
      switch (e.key) {
        case 'MediaPlayPause':
          v.togglePlay();
          break;
        case 'MediaStop':
          void playerRef.current?.pause();
          break;
        case 'MediaTrackNext':
          v.next();
          break;
        case 'MediaTrackPrevious':
          v.previous();
          break;
        case ' ':
          // Space on a focused song would otherwise restart that song instead of pausing.
          if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
          if (!v.playback) return;
          if (!e.repeat) v.togglePlay();
          break;
        case 'ArrowRight':
        case 'ArrowLeft':
          if (!e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
          if (e.key === 'ArrowRight') v.next();
          else v.previous();
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    // Stops Space from also "clicking" whatever button has focus when the key comes back up.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' && latest.current.playback && !isTyping(e.target) && !document.querySelector('dialog[open]')) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Headphone, AirPod, speaker, keyboard and lock-screen buttons. Set once; each handler reads the
  // player at the moment it is pressed.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const p = () => playerRef.current;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => { startKeepAlive(); void p()?.resume(); }],
      ['pause', () => void p()?.pause()],
      ['stop', () => void p()?.pause()],
      ['nexttrack', () => latest.current.next()],
      ['previoustrack', () => void p()?.previousTrack()],
      ['seekto', (d) => { if (d.seekTime != null) void p()?.seek(Math.round(d.seekTime * 1000)); }],
    ];
    for (const [action, fn] of handlers) {
      try {
        ms.setActionHandler(action, fn);
      } catch {
        // this browser does not support that button
      }
    }
    // If the phone pauses the loop itself (AirPods taken out, headphones unplugged), pause the music too.
    const el = keepAlive.current;
    const onSystemPause = () => {
      if (keepAlivePausing.current) {
        keepAlivePausing.current = false;
        return;
      }
      void p()?.pause();
    };
    el?.addEventListener('pause', onSystemPause);
    return () => {
      for (const [action] of handlers) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // ignore
        }
      }
      el?.removeEventListener('pause', onSystemPause);
    };
  }, [startKeepAlive]);

  // Keep the inaudible loop and the lock screen in step with the music.
  // Title and artist only: no album name and no artwork, ever.
  const currentTrack = playback?.track_window.current_track;
  const currentUri = currentTrack?.uri;

  // The first queued song starting means it has played: take it off her queue.
  useEffect(() => {
    if (currentUri) setUserQueue((q) => advanceQueue(q, currentUri));
  }, [currentUri, setUserQueue]);

  // Near the end of each song, hand Spotify the next queued song so it plays straight after.
  const hasUnsent = userQueue.length > 0 && userQueue[0].sentAt == null;
  const isPaused = playback ? playback.paused : true;
  useEffect(() => {
    if (!hasUnsent || isPaused || !playback) return;
    const check = () => {
      const left = playback.duration - (playback.position + (Date.now() - receivedAt));
      if (left <= FEED_BEFORE_END_MS) void feedHead();
    };
    check();
    const id = setInterval(check, 1000);
    return () => clearInterval(id);
  }, [hasUnsent, isPaused, playback, receivedAt, feedHead]);

  // After starting something new, check Spotify still holds the queued song it was handed.
  const checkedFor = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!currentUri || checkedFor.current === currentUri || queueRef.current[0]?.sentAt == null) return;
    checkedFor.current = currentUri;
    const t = setTimeout(() => {
      getQueue()
        .then((items) => setUserQueue((q) => reconcileQueue(q, items.map((x) => x.uri), Date.now())))
        .catch(() => {});
    }, 6000);
    return () => clearTimeout(t);
  }, [currentUri, setUserQueue]);
  const paused = playback ? playback.paused : true;
  useEffect(() => {
    const el = keepAlive.current;
    if (el) {
      if (!paused && el.paused) el.play().catch(() => {});
      if (paused && !el.paused) {
        keepAlivePausing.current = true;
        el.pause();
      }
    }
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = currentTrack
      ? new MediaMetadata({
          title: currentTrack.name,
          artist: currentTrack.artists.map((a) => a.name).join(', '),
          album: '',
          artwork: [],
        })
      : null;
    navigator.mediaSession.playbackState = currentTrack ? (paused ? 'paused' : 'playing') : 'none';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUri, paused]);

  // Lets the lock screen show the right time and accept scrubbing.
  const duration = playback?.duration ?? 0;
  const position = playback?.position ?? 0;
  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: duration / 1000,
        position: Math.min(position, duration) / 1000,
        playbackRate: 1,
      });
    } catch {
      // ignore bad values from the player
    }
  }, [duration, position]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
