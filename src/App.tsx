import { useCallback, useEffect, useState } from 'react';
import { getLikedSongs, getMe, getMyPlaylists, type Playlist } from './api/spotify';
import { session } from './auth/session';
import { MenuIcon } from './components/icons';
import { NowPlayingBar } from './components/NowPlayingBar';
import { DebugPanel } from './components/DebugPanel';
import { DragProvider } from './components/DragDrop';
import { Search } from './components/Search';
import { Sidebar, type View } from './components/Sidebar';
import { SignIn } from './components/SignIn';
import { usePagedList } from './components/usePagedList';
import { useMediaQuery } from './components/useMediaQuery';
import { AlbumView, ArtistView, LikedView, PlaylistView } from './components/Views';
import { SongActionsProvider } from './components/SongActions';
import { UpNext } from './components/UpNext';
import { PlayerProvider, usePlayer } from './player/PlayerProvider';

const UPNEXT_KEY = 'broskify.upNext';

type AuthState = { kind: 'callback' } | { kind: 'signedOut'; message?: string } | { kind: 'signedIn' };

// The code in the callback URL can only be used once, so never exchange it twice
// (React StrictMode runs effects twice in development).
let callbackPromise: Promise<void> | null = null;
function completeLoginOnce(): Promise<void> {
  callbackPromise ??= session.completeLogin(window.location.href);
  return callbackPromise;
}

function initialAuth(): AuthState {
  if (window.location.pathname === '/callback') return { kind: 'callback' };
  return session.isSignedIn() ? { kind: 'signedIn' } : { kind: 'signedOut' };
}

export function App() {
  const [auth, setAuth] = useState<AuthState>(initialAuth);

  useEffect(() => {
    session.resume();
    return session.onSignedOut(() =>
      setAuth({ kind: 'signedOut', message: 'You were signed out. Please sign in again.' }),
    );
  }, []);

  useEffect(() => {
    if (auth.kind !== 'callback') return;
    completeLoginOnce()
      .then(() => setAuth({ kind: 'signedIn' }))
      .catch((err: Error) => setAuth({ kind: 'signedOut', message: err.message }))
      .finally(() => window.history.replaceState(null, '', '/'));
  }, [auth.kind]);

  if (auth.kind === 'callback') {
    return (
      <main className="center">
        <p role="status">Signing you in...</p>
      </main>
    );
  }
  if (auth.kind === 'signedOut') return <SignIn message={auth.message} />;

  return (
    <PlayerProvider>
      <Shell onSignOut={() => session.signOut()} />
    </PlayerProvider>
  );
}

/** Wide screens: playlists fixed on the left, songs in the middle. Phones: playlists slide in from the left. */
function Shell({ onSignOut }: { onSignOut: () => void }) {
  const wide = useMediaQuery('(min-width: 760px)');
  // Picking from the left column starts fresh; going to an album, artist or a playlist from search
  // remembers where you were, so Back can return there.
  const [history, setHistory] = useState<View[]>([{ kind: 'liked' }]);
  const view = history[history.length - 1];
  const [meId, setMeId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Up Next sits on the right as its own column on wide screens and is remembered there.
  const docked = useMediaQuery('(min-width: 1100px)');
  const [queueOpen, setQueueOpen] = useState(() => docked && localStorage.getItem(UPNEXT_KEY) === '1');
  const { notice, dismissNotice } = usePlayer();

  const liked = usePagedList(getLikedSongs, 'liked');
  const playlists = usePagedList(getMyPlaylists, 'playlists');
  const loadPlaylists = playlists.loadMore;
  useEffect(() => {
    loadPlaylists(); // fill the left column straight away
  }, [loadPlaylists]);

  useEffect(() => {
    getMe()
      .then((me) => setMeId(me.id))
      .catch(() => {});
  }, []);

  const select = useCallback((v: View) => {
    setHistory([v]);
    setDrawerOpen(false);
  }, []);
  const go = useCallback((v: View) => setHistory((h) => [...h.slice(-19), v]), []);
  const back = useCallback(() => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h)), []);
  const openPlaylist = useCallback((p: Playlist) => go({ kind: 'playlist', playlist: p }), [go]);
  const openAlbum = useCallback((albumId: string) => go({ kind: 'album', albumId }), [go]);
  const openArtist = useCallback((artist: { id: string; name: string }) => go({ kind: 'artist', artist }), [go]);
  const onBack = history.length > 1 ? back : undefined;
  const { updateWhere: updatePlaylists } = playlists;
  const onPlaylistRenamed = useCallback(
    (p: Playlist) => {
      updatePlaylists((x) => x.id === p.id, (x) => ({ ...x, name: p.name }));
      setHistory((h) =>
        h.map((v) => (v.kind === 'playlist' && v.playlist.id === p.id ? { ...v, playlist: { ...v.playlist, name: p.name } } : v)),
      );
    },
    [updatePlaylists],
  );
  const onPlaylistGone = useCallback((p: Playlist) => {
    setHistory((h) => {
      const left = h.filter((v) => !(v.kind === 'playlist' && v.playlist.id === p.id));
      return left.length ? left : [{ kind: 'liked' }];
    });
  }, []);
  const openFromLibrary = useCallback((p: Playlist) => select({ kind: 'playlist', playlist: p }), [select]);

  useEffect(() => {
    if (wide) setDrawerOpen(false);
  }, [wide]);

  useEffect(() => {
    setQueueOpen(docked && localStorage.getItem(UPNEXT_KEY) === '1');
  }, [docked]);

  const toggleQueue = useCallback(() => {
    setQueueOpen((o) => {
      if (docked) localStorage.setItem(UPNEXT_KEY, o ? '0' : '1');
      return !o;
    });
    setDrawerOpen(false);
  }, [docked]);
  const closeQueue = useCallback(() => {
    setQueueOpen(false);
    if (docked) localStorage.setItem(UPNEXT_KEY, '0');
    document.getElementById('upnext-toggle')?.focus({ preventScroll: true });
  }, [docked]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // While a song is dragged: holding it at the right edge opens Up next, at the left edge closes the
  // Up next panel (when it covers the page) so the song can be dropped into the playlist behind it.
  const onDragEdge = useCallback(
    (side: 'left' | 'right') => {
      if (side === 'right' && !queueOpen) {
        setQueueOpen(true);
        if (docked) localStorage.setItem(UPNEXT_KEY, '1');
      } else if (side === 'left' && !docked && queueOpen) setQueueOpen(false);
    },
    [queueOpen, docked],
  );

  const sidebarHidden = !wide && !drawerOpen;

  return (
    <SongActionsProvider
      meId={meId}
      liked={liked}
      playlists={playlists}
      onOpenAlbum={openAlbum}
      onOpenArtist={openArtist}
      onOpenPlaylist={openFromLibrary}
      onPlaylistRenamed={onPlaylistRenamed}
      onPlaylistGone={onPlaylistGone}
    >
    <DragProvider onEdge={onDragEdge}>
    <div className="app">
      <header className="masthead">
        {!wide && (
          <button
            type="button"
            className="btn btn--ghost masthead__menu"
            aria-expanded={drawerOpen}
            aria-controls="library"
            onClick={() => setDrawerOpen(true)}
          >
            <MenuIcon size={22} /> Playlists
          </button>
        )}
        <div className="masthead__brand" aria-hidden="true">
          <img className="masthead__logo" src="/logo.png" alt="" width={480} height={405} />
          <span className="masthead__name">Broskify</span>
        </div>
      </header>

      <div className={`layout${docked && queueOpen ? ' layout--queue' : ''}`}>
        <nav
          id="library"
          className={`sidebar${!wide ? ' sidebar--drawer' : ''}${drawerOpen ? ' sidebar--open' : ''}`}
          aria-label="Library"
          aria-hidden={sidebarHidden || undefined}
          inert={sidebarHidden || undefined}
        >
          <Sidebar
            view={view}
            onSelect={select}
            liked={liked}
            playlists={playlists}
            onSignOut={onSignOut}
            onClose={wide ? undefined : () => setDrawerOpen(false)}
          />
        </nav>
        {!wide && drawerOpen && <div className="scrim" onClick={() => setDrawerOpen(false)} aria-hidden="true" />}

        {/* Liked Songs and Search stay loaded so switching keeps your place and your search. */}
        <main className="pane" hidden={view.kind !== 'liked'}>
          <LikedView liked={liked} />
        </main>
        <main className="pane" hidden={view.kind !== 'search'}>
          <Search onOpenPlaylist={openPlaylist} />
        </main>
        {view.kind === 'playlist' && (
          <main className="pane" key={view.playlist.id}>
            <PlaylistView playlist={view.playlist} onBack={onBack} />
          </main>
        )}
        {view.kind === 'album' && (
          <main className="pane" key={`album-${view.albumId}`}>
            <AlbumView albumId={view.albumId} onBack={onBack} />
          </main>
        )}
        {view.kind === 'artist' && (
          <main className="pane" key={`artist-${view.artist.id}`}>
            <ArtistView artist={view.artist} onBack={onBack} />
          </main>
        )}

        <UpNext open={queueOpen} docked={docked} onClose={closeQueue} />
        {!docked && queueOpen && <div className="scrim" onClick={closeQueue} aria-hidden="true" />}
      </div>

      {notice && (
        <div className={`notice notice--${notice.kind} notice--docked`} role={notice.kind === 'error' ? 'alert' : 'status'}>
          <p>{notice.text}</p>
          <button type="button" className="btn btn--ghost" onClick={dismissNotice}>
            OK
          </button>
        </div>
      )}

      <NowPlayingBar queueOpen={queueOpen} onToggleQueue={toggleQueue} />
      <DebugPanel />
    </div>
    </DragProvider>
    </SongActionsProvider>
  );
}
