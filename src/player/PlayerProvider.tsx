import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PLAYER_NAME } from '../config';
import { session, SignedOutError } from '../auth/session';
import {
  addToQueue,
  ApiError,
  getAlbumSongs,
  getAllSongs,
  getLikedSongs,
  getPlaylistSongs,
  getPlayerState,
  getQueue,
  pausePlayback,
  resumePlayback,
  seekTo,
  setRepeat,
  setShuffle,
  skipNext,
  skipPrevious,
  getDevices,
  isListingNotAllowed,
  startPlayback,
  transferPlayback,
  type Device,
  type PlayBody,
  type RemoteState,
  type RepeatMode,
  type Track,
} from '../api/spotify';
import {
  advanceQueue,
  appendToQueue,
  insertIntoQueue,
  makeEntries,
  moveInQueue,
  markSent,
  readQueue,
  reconcileQueue,
  removeFromQueue,
  saveQueue,
  shuffleQueue,
  type QueuedEntry,
} from './userQueue';
import { explicitStatus, isExplicit, withoutExplicit } from './explicit';
import { onOutputChange } from './audioOutput';
import { matchesList, planNextUp, queueWindow, readList, saveList } from './nextUp';
import { DEBUG, debugLog } from './debugLog';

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
  repeatFailed: "Loop didn't change. Please try again.",
  explicit: "Songs marked Explicit can't be played here.",
  skippedExplicit: 'Skipped a song marked Explicit.',
  gone: "That device stopped answering, so the music will play here. Tap a song to start.",
  tooManyExplicit: 'Paused: the next songs are all marked Explicit. Pick something else to play.',
  restricted: "Spotify doesn't let other apps control that device. Use its own buttons, or pick another device.",
  switchFailed: "The music didn't move to that device. Make sure Spotify is open on it and try again.",
};

export type Notice = { kind: 'error' | 'info'; text: string };
export type NextUpResult = 'done' | 'failed' | 'unseen';
export type PlayerStatus = 'loading' | 'ready' | 'error';

/** Where the music is coming out. */
export interface ListeningOn {
  id: string | null;
  name: string;
  type: string;
  /** This browser tab (Broskify's own player). */
  isThis: boolean;
}

interface PlayerContextValue {
  status: PlayerStatus;
  playback: Spotify.PlaybackState | null;
  /** Date.now() when `playback` arrived, used to advance the progress bar smoothly. */
  receivedAt: number;
  notice: Notice | null;
  dismissNotice: () => void;
  /**
   * Plays a list from the song at `index`. `more` brings the rest of a long list that is still loading
   * (added after `uris`); the music waits a few seconds for it.
   */
  playTracks: (uris: string[], index: number, more?: Promise<string[]>) => void;
  /** `position` picks one copy of a song that is in the playlist more than once. */
  playContext: (contextUri: string, offset?: { uri: string; position?: Promise<number> }) => void;
  togglePlay: () => void;
  next: () => void;
  previous: () => void;
  seek: (ms: number) => void;
  /** Adds songs to the end of her queue. Explicit songs are left out. */
  queueSongs: (tracks: Track[]) => void;
  /** Puts songs into her queue at a gap (0 is the top), after a drag. Explicit songs are left out. */
  insertQueued: (tracks: Track[], gap: number) => void;
  /** Moves a queued song (by its entry id) to another gap in her queue. */
  moveQueued: (id: string, gap: number) => void;
  /** Takes a song out of her queue (when it is dragged into Next up). */
  removeQueued: (id: string) => void;
  /**
   * Changes Next up: `before` is what Next up showed, `after` what she made it. Spotify can't edit
   * its list, so the song playing starts again at the same spot with the new list behind it.
   * 'failed' if it couldn't be done (nothing playing, the song changed meanwhile, an error); 'unseen'
   * if Spotify won't show the whole list, so changing it would cut it short. Neither changes anything.
   */
  replaceNextUp: (before: string[], after: string[]) => Promise<NextUpResult>;
  /** Shuffles her queue (not the playlist). */
  shuffleQueue: () => void;
  shuffle: boolean;
  toggleShuffle: () => void;
  /** Loop: off, the whole playlist or album, or the one song. */
  repeat: RepeatMode;
  cycleRepeat: () => void;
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
  /** The device the music plays on, or null when nothing is playing anywhere. */
  listeningOn: ListeningOn | null;
  /** This browser's own player id, once it is ready. */
  thisDeviceId: string | null;
  /** Moves the music to another device, or back to this browser. */
  switchDevice: (device: Device) => void;
  /**
   * While the music plays here: the name of another device with the Spotify app open (the Spotify app
   * on this computer shows up as the computer's name). That app can take the headphone buttons.
   */
  spotifyAppOpenOn: string | null;
}

/** Hand the next queued song to Spotify this long before the current song ends. */
const FEED_BEFORE_END_MS = 15000;
const PLAYER_VOLUME = 0.8;
/** The longest a tapped song waits for the rest of its list. */
const MORE_WAIT_MS = 5000;
/** How often to ask Spotify what another device is playing. */
const POLL_MS = 3000;
const POLL_HIDDEN_MS = 15000;
const DEVICE_KEY = 'broskify.device';
/** While the music is in this browser, check this often whether a Spotify app is open too. */
const APP_CHECK_MS = 10000;
/**
 * One headphone press can reach both the Spotify app and this page, and the player can also act on a
 * press by itself. Acting twice undoes it (pause, then play straight away). So a press waits a moment
 * to see whether something else already did it: longer while a Spotify app is open, since its
 * command comes over the internet.
 */
const PRESS_SETTLE_MS = 700;
const PRESS_SETTLE_QUICK_MS = 200;
/** A change from elsewhere at most this long before a press can count as that press. */
const PRESS_LOOKBACK_MS = 800;
/**
 * The Spotify app, holding the headphone buttons, turns every press into "play". While the music
 * already plays, that arrives here as an update that changes nothing. After real changes, the player
 * sends a few such updates of its own, so only ones this long after any change count.
 */
const APP_PRESS_QUIET_MS = 2500;
/** A change this soon after Broskify sent a command is Broskify's own. */
const OWN_COMMAND_MS = 2000;

type PressKind = 'play' | 'pause' | 'toggle' | 'next' | 'previous';
/** This tab's player id, kept across a reload so the old (now gone) player isn't mistaken for another device. */
const OWN_DEVICE_KEY = 'broskify.ownDevice';

const REPEAT_MODES: RepeatMode[] = ['off', 'context', 'track'];

const PlayerContext = createContext<PlayerContextValue | null>(null);

let sdkPromise: Promise<void> | null = null;

/**
 * Spotify's player makes its sound inside its own hidden frame, so headphone, AirPod and keyboard
 * media buttons go there and never reach this page. Playing an inaudible loop here while music plays
 * makes this page the one the phone or computer treats as "playing", so those buttons come to the
 * handlers below. The clip is 20 s long because browsers ignore short clips for media controls, and it
 * sits in the page because Safari only counts audio that is part of the page.
 *
 * When the music plays on another device (the Spotify app, a phone) the loop is unloaded completely,
 * so the headphone buttons go to that app instead of to this page.
 */
const KEEPALIVE_SRC = '/keepalive.wav';
function createKeepAlive(): HTMLAudioElement | null {
  if (typeof document === 'undefined') return null;
  const a = document.createElement('audio');
  a.src = KEEPALIVE_SRC;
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
  // The progress line is an input too, but nothing is typed into it.
  if (el instanceof HTMLInputElement && el.type === 'range') return false;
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

/** The state as it is now: the song has moved on since `at`, when Spotify last reported it. */
function upToNow(s: Spotify.PlaybackState, at: number): Spotify.PlaybackState {
  if (s.paused) return s;
  return { ...s, position: Math.min(s.duration || Infinity, s.position + Math.max(0, Date.now() - at)) };
}

/** Spotify's "what's playing" answer, in the same shape the in-browser player reports. Never artwork. */
export function fromRemote(s: RemoteState): Spotify.PlaybackState {
  const item = s.item;
  return {
    paused: !s.is_playing,
    position: s.progress_ms ?? 0,
    duration: item?.duration_ms ?? 0,
    timestamp: Date.now(),
    shuffle: !!s.shuffle_state,
    repeat_mode: s.repeat_state === 'track' ? 2 : s.repeat_state === 'context' ? 1 : 0,
    context: { uri: s.context?.uri ?? null },
    disallows: {},
    track_window: {
      current_track: item
        ? {
            id: item.id,
            uri: item.uri,
            name: item.name,
            duration_ms: item.duration_ms,
            artists: item.artists.map((a) => ({ name: a.name, uri: a.id ? `spotify:artist:${a.id}` : '' })),
          }
        : null,
      previous_tracks: [],
      next_tracks: [],
    },
  };
}

function readOwnId(): string | null {
  try {
    return sessionStorage.getItem(OWN_DEVICE_KEY);
  } catch {
    return null;
  }
}

function readDevicePref(): string | null {
  try {
    return localStorage.getItem(DEVICE_KEY);
  } catch {
    return null;
  }
}
function saveDevicePref(name: string | null) {
  try {
    if (name) localStorage.setItem(DEVICE_KEY, name);
    else localStorage.removeItem(DEVICE_KEY);
  } catch {
    // ignore
  }
}

type Remote = { state: Spotify.PlaybackState; device: Device; at: number };

export function PlayerProvider({ children }: { children: ReactNode }) {
  const playerRef = useRef<Spotify.Player | null>(null);
  const deviceRef = useRef<string | null>(null);
  const [thisDeviceId, setThisDeviceId] = useState<string | null>(null);
  const [status, setStatus] = useState<PlayerStatus>('loading');
  // What this browser's own player reports. Spotify only sends it while this browser is the device playing.
  const [local, setLocal] = useState<{ state: Spotify.PlaybackState; at: number } | null>(null);
  // What another device (the Spotify app, a phone) is playing, checked every few seconds.
  const [remote, setRemoteState] = useState<Remote | null>(null);
  // The last song this browser played, kept (paused) after Spotify lets the player go idle.
  const [last, setLast] = useState<Spotify.PlaybackState | null>(null);
  const localRef = useRef(local);
  localRef.current = local;
  const remoteRef = useRef(remote);
  remoteRef.current = remote;
  const lastRef = useRef(last);
  lastRef.current = last;
  const setRemote = useCallback((r: Remote | null) => {
    remoteRef.current = r;
    setRemoteState(r);
  }, []);

  const [notice, setNotice] = useState<Notice | null>(null);
  const [spotifyAppOpenOn, setSpotifyAppOpenOn] = useState<string | null>(null);
  const appOpen = useRef(false);
  /** When this page last told the player to play, pause or skip. */
  const ownCommandAt = useRef(0);
  const markOwn = useCallback(() => {
    ownCommandAt.current = Date.now();
  }, []);
  /**
   * When the music last started or stopped, and the song last changed, and whether Broskify did it.
   * `...Used` marks a change already matched to one press, so the next press can't match it too.
   */
  const changes = useRef({
    pausedAt: 0,
    pausedByUs: false,
    pausedUsed: false,
    trackAt: 0,
    trackByUs: false,
    trackUsed: false,
  });
  const lastPress = useRef<{ kind: PressKind; at: number } | null>(null);
  /** When a "play" from the Spotify app was last taken as a press (one press sends several updates). */
  const appPressAt = useRef(0);
  const premiumBlocked = useRef(false);
  const previousOwnId = useRef(readOwnId());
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

  /** The device commands go to: this browser while it plays, else the device that is playing. */
  const targetId = useCallback((): string | null => {
    if (localRef.current) return deviceRef.current;
    return remoteRef.current?.device.id ?? deviceRef.current;
  }, []);

  /** Hands the first queued song to Spotify, once. Resolves when Spotify has it (or refused). */
  const feedHead = useCallback((): Promise<void> => {
    if (feeding.current) return feeding.current;
    // An explicit song never goes to Spotify: drop it from the front of her queue.
    if (queueRef.current.length && isExplicit(queueRef.current[0].track)) {
      setUserQueue((q) => {
        let i = 0;
        while (i < q.length && q[i].sentAt == null && isExplicit(q[i].track)) i += 1;
        return i ? q.slice(i) : q;
      });
    }
    const head = queueRef.current[0];
    if (!head || head.sentAt != null) return Promise.resolve();
    feeding.current = addToQueue(head.track.uri, targetId())
      .then(() => setUserQueue((q) => markSent(q, head.id, Date.now())))
      .catch(() => {})
      .finally(() => {
        feeding.current = null;
      });
    return feeding.current;
  }, [setUserQueue, targetId]);
  /** The song list last started with playTracks, so Up Next can jump within it. */
  const [savedList] = useState(readList);
  const lastUris = useRef<string[]>(savedList);
  const setList = useCallback((uris: string[]) => {
    lastUris.current = uris;
    saveList(uris);
  }, []);
  const keepAlive = useRef<HTMLAudioElement | null>(null);
  const keepAlivePausing = useRef(false);
  if (keepAlive.current === null) keepAlive.current = createKeepAlive();

  /** Must also run inside taps: phones only let audio start from a user action. */
  const startKeepAlive = useCallback(() => {
    const el = keepAlive.current;
    if (!el) return;
    if (!el.getAttribute('src')) el.src = KEEPALIVE_SRC;
    el.play().catch(() => {
      // Refused outside a tap (some phones): try again on her next tap anywhere.
      const retry = () => {
        if (localRef.current && !localRef.current.state.paused && el.paused) el.play().catch(() => {});
      };
      document.addEventListener('pointerdown', retry, { once: true, capture: true });
    });
  }, []);

  /**
   * The computer or phone sends headphone and media-key presses to whichever app most recently
   * started playing. The Spotify app, when open, keeps grabbing that spot (it shows what plays here),
   * so the presses go to it instead of here. Stopping and restarting the inaudible loop makes this
   * page the most recent one again.
   */
  const reclaimTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reclaimButtons = useCallback(() => {
    const el = keepAlive.current;
    const l = localRef.current;
    if (!el || !l || l.state.paused) return;
    clearTimeout(reclaimTimer.current);
    debugLog('taking the buttons back from the Spotify app');
    if (!el.paused) {
      keepAlivePausing.current = true;
      el.pause();
    }
    reclaimTimer.current = setTimeout(() => {
      const now = localRef.current;
      if (!now || now.state.paused) return;
      startKeepAlive();
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    }, 150);
  }, [startKeepAlive]);
  useEffect(() => () => clearTimeout(reclaimTimer.current), []);

  const showError = useCallback((text: string) => setNotice({ kind: 'error', text }), []);
  const handleError = useCallback(
    (err: unknown, fallback = MESSAGES.playFailed) => {
      if (err instanceof SignedOutError) return;
      if (err instanceof ApiError && err.reason === 'PREMIUM_REQUIRED') {
        premiumBlocked.current = true;
        return showError(MESSAGES.premium);
      }
      showError(fallback);
    },
    [showError],
  );

  // Asks Spotify what is playing on other devices. Runs every few seconds while this browser isn't playing.
  const pollRef = useRef<() => void>(() => {});
  const applyRemote = useCallback(
    (s: RemoteState | null) => {
      // This browser is the one playing: its own player reports that, not this.
      if (!s || !s.device.id || s.device.id === deviceRef.current || localRef.current) return setRemote(null);
      // This tab's player from before a reload: it is gone, and the new one takes over once ready.
      if (s.device.id === previousOwnId.current) return setRemote(null);
      setRemote({ state: fromRemote(s), device: s.device, at: Date.now() });
    },
    [setRemote],
  );
  /** Checks again shortly, after a command, so the screen catches up quickly. */
  const refreshSoon = useCallback((ms = 600) => {
    setTimeout(() => pollRef.current(), ms);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let player: Spotify.Player | null = null;

    loadSdk()
      .then(() => {
        if (cancelled || !window.Spotify) return;
        player = new window.Spotify.Player({
          name: PLAYER_NAME,
          volume: PLAYER_VOLUME,
          getOAuthToken: (cb) => {
            session.getAccessToken().then(cb).catch(() => {});
          },
        });
        playerRef.current = player;

        player.addListener('ready', ({ device_id }) => {
          deviceRef.current = device_id;
          setThisDeviceId(device_id);
          setStatus('ready');
          const before = previousOwnId.current;
          try {
            sessionStorage.setItem(OWN_DEVICE_KEY, device_id);
          } catch {
            // ignore
          }
          // Don't take the music from a device that is playing (the Spotify app, a phone), or from the
          // device she last picked. Otherwise, get this browser ready to play.
          getPlayerState()
            .catch(() => null)
            .then((s) => {
              const pref = readDevicePref();
              // The page was reloaded while playing: carry on here.
              if (s && before && s.device.id === before) {
                previousOwnId.current = null;
                return transferPlayback(device_id, s.is_playing).then(() => undefined);
              }
              previousOwnId.current = null;
              if (s && s.device.id && s.device.id !== device_id && (s.is_playing || (pref && s.device.name === pref))) {
                applyRemote(s);
                return;
              }
              return transferPlayback(device_id).then(() => undefined);
            })
            .catch((err) => {
              if (err instanceof ApiError && err.reason === 'PREMIUM_REQUIRED') {
                premiumBlocked.current = true;
                showError(MESSAGES.premium);
              }
            });
        });
        player.addListener('not_ready', () => {
          deviceRef.current = null;
          setThisDeviceId(null);
          setStatus('loading');
        });
        player.addListener('player_state_changed', (state) => {
          if (state) {
            const prev = localRef.current?.state;
            // Every update, even ones that change nothing: shows whether the Spotify app's commands arrive.
            if (DEBUG) {
              const fresh = Date.now() - ownCommandAt.current < OWN_COMMAND_MS ? 'after Broskify command' : 'not from Broskify';
              debugLog(`  update: ${state.paused ? 'paused' : 'playing'} at ${(state.position / 1000).toFixed(1)}s (${fresh})`);
            }
            if (prev) {
              const now = Date.now();
              const ours = now - ownCommandAt.current < OWN_COMMAND_MS;
              const who = ours ? 'Broskify' : 'from elsewhere';
              if (prev.paused !== state.paused) {
                changes.current.pausedAt = now;
                changes.current.pausedByUs = ours;
                changes.current.pausedUsed = false;
                debugLog(`player ${state.paused ? 'paused' : 'playing'} (${who})`);
              }
              const prevUri = prev.track_window.current_track?.uri;
              const uri = state.track_window.current_track?.uri;
              // A new song, or "previous" starting the same song again from the top.
              const restarted = prevUri === uri && prev.position > state.position + 3000 && state.position < 3000;
              if (prevUri !== uri || restarted) {
                changes.current.trackAt = now;
                changes.current.trackByUs = ours;
                changes.current.trackUsed = false;
                debugLog(`${restarted ? 'song restarted' : 'song changed'} (${who})`);
              }
              // The Spotify app passing on a headphone press as "play" while the music plays: it
              // changes nothing, so it meant pause.
              const c = changes.current;
              const lp = lastPress.current;
              const sameSong = prevUri === uri && !restarted;
              const sinceChange = Math.min(now - c.pausedAt, now - c.trackAt, now - ownCommandAt.current);
              if (
                appOpen.current &&
                !prev.paused &&
                !state.paused &&
                sameSong &&
                sinceChange > APP_PRESS_QUIET_MS &&
                !(lp && now - lp.at < APP_PRESS_QUIET_MS) &&
                now - appPressAt.current > APP_PRESS_QUIET_MS
              ) {
                // Moving the playhead also sends an update; this one must sit where the song already was.
                const prevAt = localRef.current?.at ?? now;
                const expected = prev.position + (now - prevAt);
                const unmoved =
                  Math.abs(state.position - prev.position) < 1000 || Math.abs(state.position - expected) < 2500;
                if (unmoved) {
                  appPressAt.current = now;
                  setTimeout(() => {
                    const l = localRef.current;
                    const p2 = lastPress.current;
                    // This page got the press itself, or the music stopped anyway: nothing to do.
                    if (!l || l.state.paused || (p2 && p2.at >= now - 500)) return;
                    debugLog('Spotify app sent "play" while playing: taking it as a headphone press, pausing');
                    ownCommandAt.current = Date.now();
                    void playerRef.current?.pause();
                  }, 300);
                }
              }
            }
            setRemote(null);
            setLocal({ state, at: Date.now() });
            setLast(null);
          } else {
            // Spotify moved the music elsewhere, or let this player go idle. Keep the last song on
            // screen (paused) until something else is playing.
            const prev = localRef.current;
            if (prev?.state.track_window.current_track) setLast({ ...upToNow(prev.state, prev.at), paused: true });
            setLocal(null);
            refreshSoon(300);
          }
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
  }, [showError, applyRemote, setRemote, refreshSoon]);

  // While this browser isn't the one playing, keep an eye on what Spotify plays elsewhere.
  const localActive = local !== null;
  useEffect(() => {
    if (localActive) {
      setRemote(null);
      pollRef.current = () => {};
      return;
    }
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    const tick = () => {
      clearTimeout(timer);
      if (stop) return;
      if (!busy && !premiumBlocked.current) {
        busy = true;
        getPlayerState()
          .then((s) => {
            if (!stop) applyRemote(s);
          })
          .catch(() => {})
          .finally(() => {
            busy = false;
          });
      }
      timer = setTimeout(tick, document.hidden ? POLL_HIDDEN_MS : POLL_MS);
    };
    pollRef.current = tick;
    tick();
    const onVisible = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [localActive, applyRemote, setRemote]);

  /** Goes up with everything she starts, so a list still loading never replaces a later choice. */
  const playSeq = useRef(0);
  const play = useCallback(
    (body: PlayBody) => {
      playSeq.current += 1;
      if (premiumBlocked.current) return showError(MESSAGES.premium);
      const r = remoteRef.current;
      // Another device is playing: start the song there. Otherwise, here.
      if (!localRef.current && r) {
        if (r.device.is_restricted) return showError(MESSAGES.restricted);
        setNotice(null);
        startPlayback(r.device.id ?? '', body)
          .then(() => refreshSoon())
          .catch((err) => {
            if (err instanceof ApiError && err.status === 404) {
              // That device has gone (closed, asleep): play here instead.
              saveDevicePref(null);
              setRemote(null);
              return playRef.current(body);
            }
            handleError(err);
          });
        return;
      }
      const deviceId = deviceRef.current;
      if (!deviceId) return setNotice({ kind: 'info', text: MESSAGES.starting });
      ownCommandAt.current = Date.now();
      // Mobile browsers only allow audio after a tap; this must run inside the tap handler.
      playerRef.current?.activateElement().catch(() => {});
      startKeepAlive();
      setNotice(null);
      startPlayback(deviceId, body).catch((err) => {
        if (err instanceof ApiError && err.status === 404) {
          playerRef.current?.disconnect();
          playerRef.current?.connect();
          return showError(MESSAGES.reconnecting);
        }
        handleError(err);
      });
    },
    [showError, startKeepAlive, handleError, refreshSoon, setRemote],
  );
  const playRef = useRef(play);
  playRef.current = play;

  /** Starts the last song again in this browser, where it stopped, after Spotify let the player go idle. */
  const resumeHere = useCallback(() => {
    const s = lastRef.current;
    const t = s?.track_window.current_track;
    if (!s || !t) return;
    const at = { position_ms: s.position };
    const ctx = s.context.uri;
    const inList = lastUris.current.indexOf(t.uri);
    if (ctx && /^spotify:(playlist|album):/.test(ctx)) play({ context_uri: ctx, offset: { uri: t.uri }, ...at });
    else if (!ctx && inList >= 0) {
      const w = queueWindow(lastUris.current, inList);
      play({ uris: w.uris, offset: { position: w.position }, ...at });
    } else play({ uris: [t.uri], ...at });
  }, [play]);

  /** Runs a player command on whichever device is playing. */
  const command = useCallback(
    (onThis: (p: Spotify.Player) => Promise<void>, onOther: (deviceId: string | null) => Promise<void>) => {
      if (localRef.current && playerRef.current) {
        onThis(playerRef.current).catch(() => {});
        return;
      }
      const r = remoteRef.current;
      if (!r) return;
      if (r.device.is_restricted) return showError(MESSAGES.restricted);
      onOther(r.device.id)
        .then(() => refreshSoon())
        .catch((err) => {
          if (err instanceof ApiError && err.status === 404) {
            saveDevicePref(null);
            setRemote(null);
            return showError(MESSAGES.gone);
          }
          handleError(err);
        });
    },
    [showError, handleError, refreshSoon, setRemote],
  );

  /** Shows a change straight away; the player confirms it a moment later. */
  const patchState = useCallback(
    (fn: (s: Spotify.PlaybackState) => Spotify.PlaybackState) => {
      if (localRef.current) {
        setLocal((l) => (l ? { state: fn(upToNow(l.state, l.at)), at: Date.now() } : l));
      } else if (remoteRef.current) {
        const r = remoteRef.current;
        setRemote({ ...r, state: fn(upToNow(r.state, r.at)), at: Date.now() });
      }
    },
    [setRemote],
  );

  const skipForward = useCallback(
    (ahead: number) => {
      void (async () => {
        for (let i = 0; i <= ahead; i += 1) {
          if (localRef.current) await playerRef.current?.nextTrack().catch(() => {});
          else if (remoteRef.current) await skipNext(remoteRef.current.device.id).catch(() => {});
        }
        refreshSoon();
      })();
    },
    [refreshSoon],
  );

  /** Which way she last skipped, so a skipped explicit song keeps going the same way. */
  const lastSkip = useRef<{ dir: 'next' | 'prev'; at: number }>({ dir: 'next', at: 0 });
  /** Times explicit songs were skipped lately, to stop if a whole playlist is explicit. */
  const explicitSkips = useRef<number[]>([]);

  const togglePlay = useCallback(() => {
    markOwn();
    if (localRef.current) {
      playerRef.current?.activateElement().catch(() => {});
      if (localRef.current.state.paused) startKeepAlive();
      playerRef.current?.togglePlay().catch(() => showError(MESSAGES.playFailed));
      return;
    }
    const r = remoteRef.current;
    if (r) {
      const paused = r.state.paused;
      patchState((s) => ({ ...s, paused: !paused }));
      command(
        () => Promise.resolve(),
        (id) => (paused ? resumePlayback(id) : pausePlayback(id)),
      );
      return;
    }
    // Nothing is playing anywhere: start the last song again here.
    resumeHere();
  }, [startKeepAlive, showError, patchState, command, resumeHere, markOwn]);

  const next = useCallback(() => {
    lastSkip.current = { dir: 'next', at: Date.now() };
    markOwn();
    // Her queue comes first: make sure Spotify has the next queued song before skipping.
    void feedHead().then(() =>
      command(
        (p) => p.nextTrack(),
        (id) => skipNext(id),
      ),
    );
  }, [feedHead, command, markOwn]);

  const previous = useCallback(() => {
    lastSkip.current = { dir: 'prev', at: Date.now() };
    markOwn();
    command(
      (p) => p.previousTrack(),
      (id) => skipPrevious(id),
    );
  }, [command, markOwn]);

  const replaceNextUp = useCallback(
    async (before: string[], after: string[]): Promise<NextUpResult> => {
      const live = localRef.current ?? remoteRef.current;
      const current = live?.state.track_window.current_track?.uri;
      const target = targetId();
      if (!live || !current || !target) return 'failed';
      if (!localRef.current && remoteRef.current?.device.is_restricted) {
        showError(MESSAGES.restricted);
        return 'failed';
      }
      // The whole list being played, so none of its songs are lost.
      const ctx = live.state.context?.uri ?? '';
      const started = lastUris.current;
      let full: string[] | null = null;
      const m = /^spotify:(playlist|album):([A-Za-z0-9]+)$/.exec(ctx);
      const liked = /^spotify:(user:[^:]+:)?collection$/.test(ctx);
      if (m || liked) {
        const page = liked
          ? (off: number) => getLikedSongs(off)
          : (off: number) => (m![1] === 'playlist' ? getPlaylistSongs(m![2], off) : getAlbumSongs(m![2], off));
        try {
          full = (await getAllSongs(page, 2000)).songs.map((t) => t.uri);
        } catch (err) {
          // Someone else's playlist: Spotify won't list it. Anything else is worth trying again.
          if (!isListingNotAllowed(err)) return 'failed';
        }
      } else if ((!ctx && started.includes(current)) || matchesList(before, started)) full = started;
      const plan = planNextUp({
        current,
        before,
        after,
        full,
        shuffle: !!live.state.shuffle,
        loop: live.state.repeat_mode === 1,
      });
      if (!plan) return 'unseen';
      const f = withoutExplicit(plan.uris, plan.index);
      // Read the player again: the song may have moved on while the list loaded.
      const now = localRef.current ?? remoteRef.current;
      const s = now?.state;
      if (!now || !s || s.track_window.current_track?.uri !== current || f.index < 0) {
        bumpQueue();
        return 'failed';
      }
      const paused = s.paused;
      const position = Math.max(0, Math.round(s.position + (paused ? 0 : Date.now() - now.at)));
      const here = !!localRef.current;
      markOwn();
      // Her order should stick, so Spotify's shuffle goes off.
      if (s.shuffle) {
        patchState((x) => ({ ...x, shuffle: false }));
        await setShuffle(false, target).catch(() => {});
      }
      // Starting again while paused would play a moment of music; keep it silent here.
      const muted = paused && here;
      if (muted) await playerRef.current?.setVolume(0).catch(() => {});
      setList(f.uris);
      const w = queueWindow(f.uris, f.index);
      try {
        markOwn();
        await startPlayback(target, { uris: w.uris, offset: { position: w.position }, position_ms: position });
      } catch (err) {
        if (muted) void playerRef.current?.setVolume(PLAYER_VOLUME).catch(() => {});
        handleError(err);
        bumpQueue();
        return 'failed';
      }
      if (paused) {
        await new Promise((r) => setTimeout(r, 400));
        markOwn();
        if (here) await playerRef.current?.pause().catch(() => {});
        else await pausePlayback(target).catch(() => {});
        // Back to the exact spot it was paused at.
        if (here) await playerRef.current?.seek(position).catch(() => {});
        else await seekTo(position, target).catch(() => {});
        if (muted) {
          await new Promise((r) => setTimeout(r, 200));
          void playerRef.current?.setVolume(PLAYER_VOLUME).catch(() => {});
        }
      }
      bumpQueue();
      refreshSoon();
      return 'done';
    },
    [targetId, showError, bumpQueue, markOwn, patchState, handleError, refreshSoon, setList],
  );

  const value = useMemo<PlayerContextValue>(() => {
    const playback = local?.state ?? remote?.state ?? last;
    const receivedAt = local ? local.at : remote ? remote.at : 0;
    const listeningOn: ListeningOn | null = local
      ? { id: thisDeviceId, name: 'This browser', type: 'Computer', isThis: true }
      : remote
        ? { id: remote.device.id, name: remote.device.name, type: remote.device.type, isThis: false }
        : null;
    return {
      status,
      playback,
      receivedAt,
      notice,
      dismissNotice: () => setNotice(null),
      playTracks: (uris, index, more) => {
        const start = (all: string[]) => {
          const f = withoutExplicit(all, index);
          if (f.index < 0) return setNotice({ kind: 'info', text: MESSAGES.explicit });
          setList(f.uris);
          const w = queueWindow(f.uris, f.index);
          play({ uris: w.uris, offset: { position: w.position } });
        };
        if (!more || explicitStatus(uris[index])) return start(uris);
        playSeq.current += 1;
        const seq = playSeq.current;
        // Phones only allow sound that starts inside the tap, and the wait would end it.
        if (localRef.current || !remoteRef.current) {
          playerRef.current?.activateElement().catch(() => {});
          startKeepAlive();
        }
        const tooSlow = new Promise<string[]>((r) => setTimeout(() => r([]), MORE_WAIT_MS));
        void Promise.race([more.catch(() => []), tooSlow]).then((rest) => {
          if (playSeq.current === seq) start([...uris, ...rest]);
        });
      },
      playContext: (contextUri, offset) => {
        if (offset && explicitStatus(offset.uri)) return setNotice({ kind: 'info', text: MESSAGES.explicit });
        if (!offset) return play({ context_uri: contextUri });
        const byUri = { context_uri: contextUri, offset: { uri: offset.uri } };
        if (!offset.position) return play(byUri);
        playSeq.current += 1;
        const seq = playSeq.current;
        // Phones only allow sound that starts inside the tap, and the wait would end it.
        if (localRef.current || !remoteRef.current) {
          playerRef.current?.activateElement().catch(() => {});
          startKeepAlive();
        }
        void offset.position.then(
          (position) => playSeq.current === seq && play({ context_uri: contextUri, offset: { position } }),
          () => playSeq.current === seq && play(byUri),
        );
      },
      togglePlay,
      next,
      previous,
      seek: (ms) => {
        patchState((s) => ({ ...s, position: ms }));
        command(
          (p) => p.seek(ms),
          (id) => seekTo(ms, id),
        );
      },
      queueSongs: (tracks) => {
        const ok = tracks.filter((t) => !isExplicit(t));
        if (ok.length) setUserQueue((q) => appendToQueue(q, makeEntries(ok, Date.now())));
      },
      insertQueued: (tracks, gap) => {
        const ok = tracks.filter((t) => !isExplicit(t));
        if (ok.length) setUserQueue((q) => insertIntoQueue(q, makeEntries(ok, Date.now()), gap));
      },
      moveQueued: (id, gap) => setUserQueue((q) => moveInQueue(q, id, gap)),
      removeQueued: (id) => setUserQueue((q) => removeFromQueue(q, id)),
      replaceNextUp,
      shuffleQueue: () => setUserQueue((q) => shuffleQueue(q)),
      userQueue,
      reconcile: (apiUris) => setUserQueue((q) => reconcileQueue(q, apiUris, Date.now())),
      playQueued: (index) => {
        const target = queueRef.current[index];
        if (!target) return;
        if (isExplicit(target.track)) return setNotice({ kind: 'info', text: MESSAGES.explicit });
        void (async () => {
          // A song already handed to Spotify will play first whatever happens, so let it go by.
          if (index > 0 && queueRef.current[0]?.sentAt != null) {
            await new Promise<void>((res) => {
              command(
                (p) => p.nextTrack(),
                (id) => skipNext(id),
              );
              setTimeout(res, 300);
            });
          }
          setUserQueue((q) => {
            const i = q.findIndex((e) => e.id === target.id);
            return i < 0 ? q : q.slice(i);
          });
          await feedHead();
          command(
            (p) => p.nextTrack(),
            (id) => skipNext(id),
          );
        })();
      },
      shuffle: !!playback?.shuffle,
      toggleShuffle: () => {
        if (!playback || (!local && !remote)) return;
        const on = !playback.shuffle;
        patchState((s) => ({ ...s, shuffle: on }));
        setShuffle(on, targetId())
          .then(() => {
            bumpQueue();
            refreshSoon();
          })
          .catch((err) => {
            patchState((s) => ({ ...s, shuffle: !on }));
            handleError(err, MESSAGES.shuffleFailed);
          });
      },
      repeat: REPEAT_MODES[playback?.repeat_mode ?? 0] ?? 'off',
      cycleRepeat: () => {
        if (!playback || (!local && !remote)) return;
        const from = playback.repeat_mode ?? 0;
        const to = ((from + 1) % 3) as 0 | 1 | 2;
        patchState((s) => ({ ...s, repeat_mode: to }));
        setRepeat(REPEAT_MODES[to], targetId())
          .then(() => {
            bumpQueue();
            refreshSoon();
          })
          .catch((err) => {
            patchState((s) => ({ ...s, repeat_mode: from }));
            handleError(err, MESSAGES.repeatFailed);
          });
      },
      queueVersion,
      jumpTo: (uri, ahead) => {
        if (explicitStatus(uri)) return setNotice({ kind: 'info', text: MESSAGES.explicit });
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
      listeningOn,
      thisDeviceId,
      spotifyAppOpenOn: local ? spotifyAppOpenOn : null,
      switchDevice: (device) => {
        if (premiumBlocked.current) return showError(MESSAGES.premium);
        if (!device.id) return;
        if (device.is_restricted) return showError(MESSAGES.restricted);
        const playing = playback ? !playback.paused : false;
        setNotice(null);
        if (device.id === deviceRef.current) {
          saveDevicePref(null);
          if (localRef.current) return;
          // Inside the tap: lets this browser make sound, and brings the headphone buttons back here.
          playerRef.current?.activateElement().catch(() => {});
          if (playing) startKeepAlive();
          if (!remoteRef.current && lastRef.current) return resumeHere();
          transferPlayback(device.id, playing).catch((err) => handleError(err, MESSAGES.switchFailed));
          return;
        }
        saveDevicePref(device.name);
        // Show the new device straight away; the next check fills in the rest.
        if (playback) {
          setRemote({ state: upToNow(playback, receivedAt || Date.now()), device: { ...device, is_active: true }, at: Date.now() });
        }
        transferPlayback(device.id, playing)
          .then(() => {
            refreshSoon(800);
            refreshSoon(2500);
          })
          .catch((err) => {
            refreshSoon(0);
            handleError(err, MESSAGES.switchFailed);
          });
      },
    };
  }, [
    local,
    remote,
    last,
    thisDeviceId,
    spotifyAppOpenOn,
    status,
    notice,
    play,
    togglePlay,
    next,
    previous,
    patchState,
    command,
    setUserQueue,
    userQueue,
    feedHead,
    targetId,
    bumpQueue,
    refreshSoon,
    handleError,
    queueVersion,
    skipForward,
    showError,
    startKeepAlive,
    resumeHere,
    setRemote,
    replaceNextUp,
  ]);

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

  /**
   * A play, pause or skip from headphones, media keys or the lock screen. While a Spotify app is open
   * it may get the same press and pass it on to this player, so wait a moment and only act if it
   * hasn't already been done.
   */
  const press = useCallback(
    (kind: PressKind, via: string) => {
      const at = Date.now();
      const skip = kind === 'next' || kind === 'previous';
      const lp = lastPress.current;
      // The same press can arrive twice here (as a key and as a media button): count it once.
      if (lp && at - lp.at < 400 && (lp.kind === kind || (!skip && lp.kind !== 'next' && lp.kind !== 'previous'))) {
        debugLog(`press ${kind} (${via}): same press twice, ignored`);
        return;
      }
      lastPress.current = { kind, at };
      const wait = appOpen.current && localRef.current ? PRESS_SETTLE_MS : PRESS_SETTLE_QUICK_MS;
      debugLog(`press ${kind} (${via}), checking for ${wait} ms`);
      setTimeout(() => {
        const c = changes.current;
        const doneElsewhere = skip
          ? c.trackAt >= at - PRESS_LOOKBACK_MS && !c.trackByUs && !c.trackUsed
          : c.pausedAt >= at - PRESS_LOOKBACK_MS && !c.pausedByUs && !c.pausedUsed;
        if (doneElsewhere) {
          if (skip) c.trackUsed = true;
          else c.pausedUsed = true;
          debugLog(`  ${kind}: already done elsewhere, so not repeated`);
          return;
        }
        const v = latest.current;
        const l = localRef.current;
        const p = playerRef.current;
        if (kind === 'next') return v.next();
        if (kind === 'previous') return v.previous();
        if (!l || !p) {
          // Not playing here (idle, or on another device).
          const playing = !!v.playback && !v.playback.paused;
          if (kind === 'pause' && !playing) return;
          if (kind === 'play' && playing) return;
          if (!playing) startKeepAlive();
          return v.togglePlay();
        }
        markOwn();
        if (kind === 'pause') {
          if (!l.state.paused) void p.pause();
          return;
        }
        // A single "play/pause" press on headphones arrives as "play" when the computer thought the
        // music was paused. If it is actually playing (and nothing else just started it), it meant pause.
        if (!l.state.paused) {
          debugLog(`  ${kind}: music is playing, so pausing`);
          void p.pause();
          return;
        }
        startKeepAlive();
        void p.resume();
      }, wait);
    },
    [startKeepAlive, markOwn],
  );
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const v = latest.current;
      switch (e.key) {
        case 'MediaPlayPause':
          pressRef.current('toggle', 'media key');
          break;
        case 'MediaStop':
          pressRef.current('pause', 'media key');
          break;
        case 'MediaTrackNext':
          pressRef.current('next', 'media key');
          break;
        case 'MediaTrackPrevious':
          pressRef.current('previous', 'media key');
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
  // player at the moment it is pressed. These only reach this page while it plays the music here.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const p = () => playerRef.current;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => pressRef.current('play', 'headphones')],
      ['pause', () => pressRef.current('pause', 'headphones')],
      ['stop', () => pressRef.current('pause', 'headphones (stop)')],
      ['nexttrack', () => pressRef.current('next', 'headphones')],
      ['previoustrack', () => pressRef.current('previous', 'headphones')],
      ['seekto', (d) => { if (d.seekTime != null) latest.current.seek(Math.round(d.seekTime * 1000)); }],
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
      debugLog('silent loop paused by the system (headphones removed?)');
      if (localRef.current) void p()?.pause();
    };
    el?.addEventListener('pause', onSystemPause);
    const onLoopPlay = () => debugLog('silent loop playing');
    const onLoopPause = () => debugLog('silent loop paused');
    if (DEBUG) {
      el?.addEventListener('play', onLoopPlay);
      el?.addEventListener('pause', onLoopPause);
    }
    return () => {
      el?.removeEventListener('play', onLoopPlay);
      el?.removeEventListener('pause', onLoopPause);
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

  const playback = value.playback;
  const currentTrack = playback?.track_window.current_track;
  const currentUri = currentTrack?.uri;
  const repeatMode = playback?.repeat_mode ?? 0;
  const elsewhere = !local && remote !== null;

  // The first queued song starting means it has played: take it off her queue.
  useEffect(() => {
    if (currentUri) setUserQueue((q) => advanceQueue(q, currentUri));
  }, [currentUri, setUserQueue]);

  // The same song twice in a row (she queued the one that is playing): its name doesn't change, but it
  // starts from the top again. Without this it would stay in her queue and keep coming back.
  const heard = useRef<{ uri?: string; state: Spotify.PlaybackState; at: number } | null>(null);
  const liveAt = local?.at ?? remote?.at;
  useEffect(() => {
    if (!playback || liveAt == null) return;
    const was = heard.current;
    heard.current = { uri: currentUri, state: playback, at: liveAt };
    if (!was || !currentUri || was.uri !== currentUri || playback.position > 5000) return;
    const before = was.state.paused ? was.state.position : was.state.position + (liveAt - was.at);
    if (before > playback.position + 5000 && queueRef.current[0]?.sentAt != null) {
      setUserQueue((q) => advanceQueue(q, currentUri));
    }
  }, [playback, liveAt, currentUri, setUserQueue]);

  // Explicit songs never play. If Spotify starts one (a playlist played from the top, a radio mix),
  // skip it the way she was going. A song not seen before is checked with Spotify, with this
  // browser's player muted meanwhile.
  const liveTrack = local || remote ? currentUri : undefined;
  useEffect(() => {
    if (!liveTrack) return;
    let live = true;
    const skip = () => {
      if (!live) return;
      const now = Date.now();
      explicitSkips.current = [...explicitSkips.current.filter((t) => now - t < 15000), now];
      if (explicitSkips.current.length > 8) {
        explicitSkips.current = [];
        setNotice({ kind: 'info', text: MESSAGES.tooManyExplicit });
        const v = latest.current;
        if (v.playback && !v.playback.paused) v.togglePlay();
        return;
      }
      setNotice({ kind: 'info', text: MESSAGES.skippedExplicit });
      const goBack = lastSkip.current.dir === 'prev' && Date.now() - lastSkip.current.at < 4000;
      if (goBack) latest.current.previous();
      else latest.current.next();
    };
    // Learn what comes next too, so the next explicit song is caught the moment it starts.
    const learnAhead = () => getQueue().catch(() => {});
    const known = explicitStatus(liveTrack);
    if (known === true) {
      skip();
      return () => {
        live = false;
      };
    }
    if (known === false) {
      learnAhead();
      return () => {
        live = false;
      };
    }
    const muted = !!localRef.current;
    if (muted) void playerRef.current?.setVolume(0).catch(() => {});
    getPlayerState()
      .then((s) => {
        if (s?.item?.uri === liveTrack && s.item.explicit) skip();
      })
      .catch(() => {})
      .finally(() => {
        if (muted) void playerRef.current?.setVolume(PLAYER_VOLUME).catch(() => {});
        learnAhead();
      });
    return () => {
      live = false;
    };
  }, [liveTrack]);

  // Near the end of each song, hand Spotify the next queued song so it plays straight after. When
  // another device plays, hand it over straight away, so that device's own buttons play it next.
  const hasUnsent = userQueue.length > 0 && userQueue[0].sentAt == null;
  const isPaused = playback ? playback.paused : true;
  useEffect(() => {
    if (!hasUnsent || isPaused || !playback || repeatMode === 2 || (!local && !remote)) return;
    if (elsewhere) {
      void feedHead();
      return;
    }
    const at = local?.at ?? 0;
    const check = () => {
      const left = playback.duration - (playback.position + (Date.now() - at));
      if (left <= FEED_BEFORE_END_MS) void feedHead();
    };
    check();
    const id = setInterval(check, 1000);
    return () => clearInterval(id);
  }, [hasUnsent, isPaused, playback, local, remote, elsewhere, repeatMode, feedHead]);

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

  // Keep the inaudible loop and the lock screen in step with the music in this browser.
  // Title and artist only: no album name and no artwork, ever.
  const paused = playback ? playback.paused : true;
  useEffect(() => {
    const el = keepAlive.current;
    const hasMs = 'mediaSession' in navigator;
    if (elsewhere) {
      // Another device plays the music: let go of the headphone buttons completely, so they reach it.
      if (el) {
        if (!el.paused) {
          keepAlivePausing.current = true;
          el.pause();
        }
        if (el.getAttribute('src')) {
          el.removeAttribute('src');
          el.load();
        }
      }
      if (hasMs) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      }
      return;
    }
    if (el) {
      if (!paused && el.paused) startKeepAlive();
      if (paused && !el.paused) {
        keepAlivePausing.current = true;
        el.pause();
      }
    }
    if (!hasMs) return;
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
  }, [currentUri, paused, elsewhere]);

  // While the music is in this browser, look for a Spotify app open elsewhere (it shows up as a device).
  const inThisBrowser = local !== null;
  useEffect(() => {
    if (!inThisBrowser) {
      appOpen.current = false;
      return;
    }
    let stop = false;
    const check = () => {
      getDevices()
        .then((ds) => {
          if (stop) return;
          const app = ds.find(
            (d) =>
              d.id &&
              d.id !== deviceRef.current &&
              d.name !== PLAYER_NAME &&
              !d.is_restricted &&
              /^(computer|smartphone|tablet)$/i.test(d.type),
          );
          if (appOpen.current !== !!app) debugLog(app ? `Spotify app found open on ${app.name}` : 'no Spotify app open');
          appOpen.current = !!app;
          setSpotifyAppOpenOn(app?.name ?? null);
        })
        .catch(() => {});
    };
    check();
    const id = setInterval(check, APP_CHECK_MS);
    // Quitting or opening the Spotify app usually means switching windows: check again then.
    window.addEventListener('focus', check);
    window.addEventListener('blur', check);
    return () => {
      stop = true;
      clearInterval(id);
      window.removeEventListener('focus', check);
      window.removeEventListener('blur', check);
    };
  }, [inThisBrowser]);

  // Take the buttons back at the moments the Spotify app is likely to have grabbed them: a new song
  // (it updates what it shows), and coming back to this page. Headphones being connected always counts:
  // the computer picks an app for them afresh.
  useEffect(() => {
    if (appOpen.current) reclaimButtons();
  }, [currentUri, reclaimButtons]);
  useEffect(() => {
    const maybe = () => {
      if (appOpen.current && !document.hidden) reclaimButtons();
    };
    window.addEventListener('focus', maybe);
    document.addEventListener('visibilitychange', maybe);
    const onFocus = () => debugLog('Broskify window focused');
    const onBlur = () => debugLog('Broskify window lost focus');
    if (DEBUG) {
      window.addEventListener('focus', onFocus);
      window.addEventListener('blur', onBlur);
    }
    const off = onOutputChange(() => {
      // Give the computer a moment to finish switching to the headphones.
      setTimeout(reclaimButtons, 800);
    });
    return () => {
      window.removeEventListener('focus', maybe);
      document.removeEventListener('visibilitychange', maybe);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      off();
    };
  }, [reclaimButtons]);

  // Lets the lock screen show the right time and accept scrubbing.
  const duration = playback?.duration ?? 0;
  const position = playback?.position ?? 0;
  useEffect(() => {
    if (elsewhere || !('mediaSession' in navigator) || !navigator.mediaSession.setPositionState || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: duration / 1000,
        position: Math.min(position, duration) / 1000,
        playbackRate: 1,
      });
    } catch {
      // ignore bad values from the player
    }
  }, [duration, position, elsewhere]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
