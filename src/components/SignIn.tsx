import { useState } from 'react';
import { CLIENT_ID } from '../config';
import { session } from '../auth/session';

export function SignIn({ message }: { message?: string }) {
  const [busy, setBusy] = useState(false);

  if (!CLIENT_ID) {
    return (
      <main className="center">
        <h1 className="wordmark">Scale</h1>
        <p>This player isn't set up yet.</p>
        <p className="muted">
          Setup step missing: add <code>VITE_SPOTIFY_CLIENT_ID</code> to the environment and rebuild. See the README.
        </p>
      </main>
    );
  }

  return (
    <main className="center">
      <img className="logo" src="/logo.png" alt="" width={480} height={405} />
      <h1 className="wordmark">Scale</h1>
      <p>Sign in with your Spotify account to play your music.</p>
      {message && (
        <p className="notice notice--error" role="alert">
          {message}
        </p>
      )}
      <button
        type="button"
        className="btn btn--primary btn--large"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          window.location.assign(await session.beginLogin());
        }}
      >
        {busy ? 'Opening Spotify...' : 'Sign in with Spotify'}
      </button>
    </main>
  );
}
