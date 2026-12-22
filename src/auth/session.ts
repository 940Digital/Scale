// Stateful auth: login redirect, callback handling, and a single always-fresh access token.

import { AUTHORIZE_URL, CLIENT_ID, REDIRECT_URI, SCOPES, TOKEN_URL } from '../config';
import { createCodeChallenge, generateRandomString } from './pkce';
import {
  type TokenResponse,
  type TokenSet,
  buildAuthorizeUrl,
  clearTokens,
  codeExchangeBody,
  isExpiringSoon,
  loadTokens,
  msUntilRefresh,
  parseTokenResponse,
  refreshBody,
  saveTokens,
} from './tokens';

const VERIFIER_KEY = 'broskify.pkce-verifier';
const STATE_KEY = 'broskify.pkce-state';
/** After a refresh that couldn't reach Spotify, try again this much later. */
const RETRY_MS = 30000;

/** Thrown when the user must sign in again. */
export class SignedOutError extends Error {
  constructor(message = 'Please sign in again.') {
    super(message);
    this.name = 'SignedOutError';
  }
}

export interface SessionDeps {
  storage: Storage;
  fetchFn: typeof fetch;
  now: () => number;
  clientId: string;
  redirectUri: string;
}

export function createSession(deps: SessionDeps) {
  const { storage, fetchFn, now, clientId, redirectUri } = deps;
  let refreshing: Promise<TokenSet> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const signedOutListeners = new Set<() => void>();

  async function postToken(body: URLSearchParams, previousRefresh?: string): Promise<TokenSet> {
    const res = await fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    // Only a clear "no" from Spotify ends the sign-in. A Spotify hiccup is worth trying again.
    if (res.status === 429 || res.status >= 500) throw new Error(`Spotify is busy (${res.status})`);
    if (!res.ok) throw new SignedOutError(`Token request failed (${res.status})`);
    const tokens = parseTokenResponse((await res.json()) as TokenResponse, now(), previousRefresh);
    saveTokens(tokens, storage);
    schedule(tokens);
    return tokens;
  }

  function schedule(tokens: TokenSet) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      getAccessToken().catch(() => {});
    }, msUntilRefresh(tokens, now()));
  }

  function signOut() {
    clearTimeout(timer);
    clearTokens(storage);
    refreshing = null;
    signedOutListeners.forEach((fn) => fn());
  }

  /**
   * Refresh now. Concurrent callers share one request. If Spotify refuses, the user is signed out; with
   * no internet (a laptop waking up) they stay signed in and it is tried again.
   */
  function refresh(tokens: TokenSet): Promise<TokenSet> {
    if (!refreshing) {
      refreshing = postToken(refreshBody({ clientId, refreshToken: tokens.refreshToken }), tokens.refreshToken)
        .catch((err) => {
          if (!(err instanceof SignedOutError)) {
            clearTimeout(timer);
            timer = setTimeout(() => void getAccessToken().catch(() => {}), RETRY_MS);
            throw err;
          }
          // Each refresh token works once: another Broskify tab may have just used it and saved new ones.
          const saved = loadTokens(storage);
          if (saved && saved.refreshToken !== tokens.refreshToken) {
            schedule(saved);
            return saved;
          }
          signOut();
          throw err;
        })
        .finally(() => {
          refreshing = null;
        });
    }
    return refreshing;
  }

  /** Returns a valid access token, refreshing first if it is close to expiring. */
  async function getAccessToken(): Promise<string> {
    const tokens = loadTokens(storage);
    if (!tokens) throw new SignedOutError();
    if (isExpiringSoon(tokens, now())) {
      try {
        return (await refresh(tokens)).accessToken;
      } catch (err) {
        // Couldn't reach Spotify, but this one still works for a few minutes.
        if (err instanceof SignedOutError || tokens.expiresAt <= now()) throw err;
      }
    }
    return tokens.accessToken;
  }

  /** Force a refresh, e.g. after a 401 from the API. */
  async function forceRefresh(): Promise<string> {
    const tokens = loadTokens(storage);
    if (!tokens) throw new SignedOutError();
    return (await refresh(tokens)).accessToken;
  }

  async function beginLogin(): Promise<string> {
    const verifier = generateRandomString(64);
    const state = generateRandomString(43);
    storage.setItem(VERIFIER_KEY, verifier);
    storage.setItem(STATE_KEY, state);
    return buildAuthorizeUrl({
      authorizeUrl: AUTHORIZE_URL,
      clientId,
      redirectUri,
      scopes: SCOPES,
      codeChallenge: await createCodeChallenge(verifier),
      state,
    });
  }

  /** Completes the login from the /callback URL. Throws a plain-English error on failure. */
  async function completeLogin(callbackUrl: string): Promise<void> {
    const params = new URL(callbackUrl).searchParams;
    const verifier = storage.getItem(VERIFIER_KEY);
    const expectedState = storage.getItem(STATE_KEY);
    storage.removeItem(VERIFIER_KEY);
    storage.removeItem(STATE_KEY);

    if (params.get('error') === 'access_denied') throw new Error('Sign-in was cancelled.');
    if (params.get('error')) throw new Error('Spotify could not sign you in. Please try again.');
    const code = params.get('code');
    if (!code || !verifier || params.get('state') !== expectedState) {
      throw new Error('Sign-in did not finish properly. Please try again.');
    }
    await postToken(codeExchangeBody({ clientId, redirectUri, code, codeVerifier: verifier }));
  }

  function isSignedIn(): boolean {
    return loadTokens(storage) !== null;
  }

  /** Call once at startup so a stored token keeps itself fresh. */
  function resume() {
    const tokens = loadTokens(storage);
    if (tokens) schedule(tokens);
  }

  function onSignedOut(fn: () => void) {
    signedOutListeners.add(fn);
    return () => {
      signedOutListeners.delete(fn);
    };
  }

  return { getAccessToken, forceRefresh, beginLogin, completeLogin, isSignedIn, resume, signOut, onSignedOut };
}

export type Session = ReturnType<typeof createSession>;

export const session: Session = createSession({
  storage: typeof localStorage !== 'undefined' ? localStorage : (undefined as unknown as Storage),
  fetchFn: (...args) => fetch(...args),
  now: () => Date.now(),
  clientId: CLIENT_ID,
  redirectUri: REDIRECT_URI,
});

// Phones pause timers in the background; check the token as soon as the app is visible again.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && session.isSignedIn()) {
      session.getAccessToken().catch(() => {});
    }
  });
}
