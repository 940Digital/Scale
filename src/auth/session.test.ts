import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignedOutError, createSession } from './session';
import { loadTokens, saveTokens } from './tokens';

const NOW = 1_700_000_000_000;

function makeSession(fetchFn: typeof fetch) {
  return createSession({ storage: localStorage, fetchFn, now: () => NOW, clientId: 'cid', redirectUri: 'http://127.0.0.1:5173/callback' });
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('session.getAccessToken', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('returns the stored token when it is still fresh, without a network call', async () => {
    saveTokens({ accessToken: 'fresh', refreshToken: 'r', expiresAt: NOW + 30 * 60_000, scope: '' });
    const fetchFn = vi.fn();
    expect(await makeSession(fetchFn).getAccessToken()).toBe('fresh');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('refreshes once for concurrent callers when the token is about to expire', async () => {
    saveTokens({ accessToken: 'old', refreshToken: 'r1', expiresAt: NOW + 60_000, scope: '' });
    const fetchFn = vi.fn(async () => jsonResponse({ access_token: 'new', expires_in: 3600 }));
    const s = makeSession(fetchFn as unknown as typeof fetch);
    const [a, b] = await Promise.all([s.getAccessToken(), s.getAccessToken()]);
    expect(a).toBe('new');
    expect(b).toBe('new');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(loadTokens()?.refreshToken).toBe('r1');
  });

  it('signs the user out when the refresh fails', async () => {
    saveTokens({ accessToken: 'old', refreshToken: 'bad', expiresAt: NOW - 1, scope: '' });
    const fetchFn = vi.fn(async () => jsonResponse({ error: 'invalid_grant' }, 400));
    const s = makeSession(fetchFn as unknown as typeof fetch);
    const onOut = vi.fn();
    s.onSignedOut(onOut);
    await expect(s.getAccessToken()).rejects.toBeInstanceOf(SignedOutError);
    expect(loadTokens()).toBeNull();
    expect(onOut).toHaveBeenCalledTimes(1);
  });

  it('stays signed in when there is no internet or Spotify is down', async () => {
    const fail = [async () => Promise.reject(new TypeError('Failed to fetch')), async () => jsonResponse({}, 503)];
    for (const f of fail) {
      saveTokens({ accessToken: 'old', refreshToken: 'r', expiresAt: NOW - 1, scope: '' });
      const s = makeSession(f as unknown as typeof fetch);
      const onOut = vi.fn();
      s.onSignedOut(onOut);
      await expect(s.getAccessToken()).rejects.not.toBeInstanceOf(SignedOutError);
      expect(onOut).not.toHaveBeenCalled();
      expect(loadTokens()?.refreshToken).toBe('r');
      // The old token still works for its last few minutes.
      saveTokens({ accessToken: 'old', refreshToken: 'r', expiresAt: NOW + 60_000, scope: '' });
      expect(await s.getAccessToken()).toBe('old');
    }
  });

  it('uses the tokens another tab just saved instead of signing out', async () => {
    saveTokens({ accessToken: 'old', refreshToken: 'used', expiresAt: NOW - 1, scope: '' });
    const s = makeSession((async () => {
      saveTokens({ accessToken: 'theirs', refreshToken: 'next', expiresAt: NOW + 3_600_000, scope: '' });
      return jsonResponse({ error: 'invalid_grant' }, 400);
    }) as unknown as typeof fetch);
    expect(await s.getAccessToken()).toBe('theirs');
  });

  it('throws SignedOutError when there are no tokens', async () => {
    await expect(makeSession(vi.fn()).getAccessToken()).rejects.toBeInstanceOf(SignedOutError);
  });
});

describe('session.completeLogin', () => {
  beforeEach(() => localStorage.clear());

  it('rejects a callback whose state does not match', async () => {
    const s = makeSession(vi.fn());
    await s.beginLogin();
    await expect(s.completeLogin('http://127.0.0.1:5173/callback?code=abc&state=wrong')).rejects.toThrow(/did not finish/);
  });

  it('exchanges the code and stores tokens when state matches', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }));
    const s = makeSession(fetchFn as unknown as typeof fetch);
    const authUrl = new URL(await s.beginLogin());
    const state = authUrl.searchParams.get('state');
    await s.completeLogin(`http://127.0.0.1:5173/callback?code=abc&state=${state}`);
    expect(loadTokens()?.accessToken).toBe('a');
    const body = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as URLSearchParams;
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code_verifier')).toMatch(/^[A-Za-z0-9\-._~]{64}$/);
  });
});
