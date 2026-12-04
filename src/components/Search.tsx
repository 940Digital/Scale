import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { searchPlaylists, searchTracks, type Playlist } from '../api/spotify';
import { usePlayer } from '../player/PlayerProvider';
import { ListStatus } from './ListStatus';
import { Ornament } from './Ornament';
import { PlaylistRow } from './Rows';
import { TrackRow } from './TrackRow';
import { usePagedList } from './usePagedList';

export function Search({ onOpenPlaylist }: { onOpenPlaylist: (p: Playlist) => void }) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const { playback, playTracks } = usePlayer();

  // Search as the user types, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 450);
    return () => clearTimeout(t);
  }, [text]);

  const fetchTracks = useCallback((offset: number) => searchTracks(query, offset), [query]);
  const fetchPlaylists = useCallback((offset: number) => searchPlaylists(query, offset), [query]);
  const tracks = usePagedList(fetchTracks, query || null);
  const playlists = usePagedList(fetchPlaylists, query || null);

  const loadTracks = tracks.loadMore;
  const loadPlaylists = playlists.loadMore;
  useEffect(() => {
    if (!query) return;
    loadTracks();
    loadPlaylists();
  }, [query, loadTracks, loadPlaylists]);

  const currentUri = playback?.track_window.current_track?.uri;
  const contextUri = playback?.context.uri;
  const trackUris = useMemo(() => tracks.items.map((t) => t.uri), [tracks.items]);
  const playTrack = useCallback((i: number) => playTracks(trackUris, i), [playTracks, trackUris]);

  const nothingFound =
    query && !tracks.loading && !playlists.loading && !tracks.error && !playlists.error &&
    tracks.total !== null && playlists.total !== null &&
    tracks.items.length === 0 && playlists.items.length === 0;

  return (
    <div className="screen">
      <form
        role="search"
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(text.trim());
          inputRef.current?.blur(); // closes the phone keyboard so results are visible
        }}
      >
        <label htmlFor="search-input" className="chapter__title search-form__label">
          Find a song or playlist
        </label>
        <div className="search-form__row">
          <input
            ref={inputRef}
            id="search-input"
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Song, artist, or playlist"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {text && (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setText('');
                setQuery('');
                inputRef.current?.focus();
              }}
            >
              Clear
            </button>
          )}
        </div>
      </form>

      {!query && <p className="status status--hint">Type the name of a song, a singer, or a playlist.</p>}
      {nothingFound && <p className="status">Nothing found for "{query}". Try different words.</p>}

      {query && !nothingFound && (
        <>
          <section aria-labelledby="song-results">
            <header className="chapter">
              <h2 id="song-results" className="chapter__title">
                Songs
              </h2>
            </header>
            <ol className="contents">
              {tracks.items.map((t, i) => (
                <TrackRow key={`${t.id}-${i}`} track={t} index={i} isCurrent={t.uri === currentUri} onPlay={playTrack} dragList="search" />
              ))}
            </ol>
            <ListStatus
              list={tracks}
              emptyText="No songs found."
              errorText="Songs didn't load. Check your internet connection."
              moreLabel="Show more songs"
            />
          </section>
          <Ornament />
          <section aria-labelledby="playlist-results">
            <header className="chapter">
              <h2 id="playlist-results" className="chapter__title">
                Playlists
              </h2>
            </header>
            <ul className="shelf">
              {playlists.items.map((p, i) => (
                <PlaylistRow key={`${p.id}-${i}`} playlist={p} isCurrent={p.uri === contextUri} onOpen={onOpenPlaylist} />
              ))}
            </ul>
            <ListStatus
              list={playlists}
              emptyText="No playlists found."
              errorText="Playlists didn't load. Check your internet connection."
              moreLabel="Show more playlists"
            />
          </section>
        </>
      )}
    </div>
  );
}
