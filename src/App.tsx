import { useEffect, useState } from 'react';
import { session } from './auth/session';
import { Home } from './components/Home';
import { HomeIcon, SearchIcon } from './components/icons';
import { NowPlayingBar } from './components/NowPlayingBar';
import { Search } from './components/Search';
import { SignIn } from './components/SignIn';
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

type Tab = 'home' | 'search';

function Shell({ onSignOut }: { onSignOut: () => void }) {
  const [tab, setTab] = useState<Tab>('home');
  const { notice, dismissNotice } = usePlayer();

  return (
    <div className="app">
      <header className="masthead">
        <div className="masthead__brand" aria-hidden="true">
          <img className="masthead__logo" src="/logo.png" alt="" width={480} height={405} />
          <span className="masthead__name">Scale</span>
        </div>
        <nav className="tabs" aria-label="Main">
          <button type="button" className="tab" aria-current={tab === 'home' ? 'page' : undefined} onClick={() => setTab('home')}>
            <HomeIcon /> Home
          </button>
          <button type="button" className="tab" aria-current={tab === 'search' ? 'page' : undefined} onClick={() => setTab('search')}>
            <SearchIcon /> Search
          </button>
        </nav>
      </header>

      {/* Both screens stay mounted so switching keeps your place and your search. */}
      <main className="main" hidden={tab !== 'home'}>
        <Home onSignOut={onSignOut} />
      </main>
      <main className="main" hidden={tab !== 'search'}>
        <Search />
      </main>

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
