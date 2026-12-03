// Minimal types for https://sdk.scdn.co/spotify-player.js

declare namespace Spotify {
  interface SdkImage {
    url: string;
    width?: number | null;
    height?: number | null;
  }
  interface SdkTrack {
    id: string | null;
    uri: string;
    name: string;
    duration_ms: number;
    artists: { name: string; uri: string }[];
    album: { name: string; uri: string; images: SdkImage[] };
  }
  interface PlaybackState {
    paused: boolean;
    position: number;
    duration: number;
    timestamp: number;
    context: { uri: string | null };
    disallows: Partial<Record<'pausing' | 'resuming' | 'skipping_prev' | 'skipping_next' | 'seeking', boolean>>;
    track_window: { current_track: SdkTrack | null; previous_tracks: SdkTrack[]; next_tracks: SdkTrack[] };
  }
  interface ErrorPayload {
    message: string;
  }
  interface PlayerInit {
    name: string;
    getOAuthToken: (cb: (token: string) => void) => void;
    volume?: number;
  }
  class Player {
    constructor(options: PlayerInit);
    connect(): Promise<boolean>;
    disconnect(): void;
    addListener(event: 'ready' | 'not_ready', cb: (d: { device_id: string }) => void): boolean;
    addListener(event: 'player_state_changed', cb: (s: PlaybackState | null) => void): boolean;
    addListener(
      event: 'initialization_error' | 'authentication_error' | 'account_error' | 'playback_error' | 'autoplay_failed',
      cb: (e: ErrorPayload) => void,
    ): boolean;
    getCurrentState(): Promise<PlaybackState | null>;
    togglePlay(): Promise<void>;
    resume(): Promise<void>;
    pause(): Promise<void>;
    nextTrack(): Promise<void>;
    previousTrack(): Promise<void>;
    seek(positionMs: number): Promise<void>;
    activateElement(): Promise<void>;
  }
}

interface Window {
  onSpotifyWebPlaybackSDKReady?: () => void;
  Spotify?: typeof Spotify;
}
