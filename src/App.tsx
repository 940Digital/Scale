import { useCallback, useEffect, useState } from 'react';
import { getLikedSongs, getMyPlaylists, type Playlist } from './api/spotify';
import { session } from './auth/session';
import { MenuIcon } from './components/icons';
import { NowPlayingBar } from './components/NowPlayingBar';
import { Search } from './components/Search';
import { Sidebar, type View } from './components/Sidebar';
import { SignIn } from './components/SignIn';
import { usePagedList } from './components/usePagedList';
import { useMediaQuery } from './components/useMediaQuery';
import { LikedView, PlaylistView } from './components/Views';
import { PlayerProvider, usePlayer } from './player/PlayerProvider';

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
  const [view, setView] = useState<View>({ kind: 'liked' });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { notice, dismissNotice } = usePlayer();

  const liked = usePagedList(getLikedSongs, 'liked');
  const playlists = usePagedList(getMyPlaylists, 'playlists');
  const loadPlaylists = playlists.loadMore;
  useEffect(() => {
    loadPlaylists(); // fill the left column straight away
  }, [loadPlaylists]);

  const select = useCallback((v: View) => {
    setView(v);
    setDrawerOpen(false);
  }, []);
  const openPlaylist = useCallback((p: Playlist) => select({ kind: 'playlist', playlist: p }), [select]);

  useEffect(() => {
    if (wide) setDrawerOpen(false);
  }, [wide]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const sidebarHidden = !wide && !drawerOpen;

  return (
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

      <div className="layout">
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
            <PlaylistView playlist={view.playlist} />
          </main>
        )}
      </div>

      {notice && (
        <div className={`notice notice--${notice.kind} notice--docked`} role={notice.kind === 'error' ? 'alert' : 'status'}>
          <p>{notice.text}</p>
          <button type="button" className="btn btn--ghost" onClick={dismissNotice}>
            OK
          </button>
        </div>
      )}

      <NowPlayingBar />
    </div>
  );
}
