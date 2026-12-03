import { beforeEach, describe, expect, it } from 'vitest';
import {
  TOKEN_STORAGE_KEY,
  buildAuthorizeUrl,
  clearTokens,
  isExpiringSoon,
  loadTokens,
  msUntilRefresh,
  parseTokenResponse,
  refreshBody,
  saveTokens,
} from './tokens';

const NOW = 1_700_000_000_000;

describe('parseTokenResponse', () => {
  it('converts expires_in seconds to an absolute expiry', () => {
    const t = parseTokenResponse({ access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: 'streaming' }, NOW);
    expect(t).toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: NOW + 3_600_000, scope: 'streaming' });
  });

  it('keeps the previous refresh token when Spotify does not send a new one', () => {
    const t = parseTokenResponse({ access_token: 'a2', expires_in: 3600 }, NOW, 'old-refresh');
    expect(t.refreshToken).toBe('old-refresh');
  });

  it('rejects responses without the required fields', () => {
    expect(() => parseTokenResponse({ access_token: '', expires_in: 3600, refresh_token: 'r' }, NOW)).toThrow();
    expect(() => parseTokenResponse({ access_token: 'a', expires_in: 3600 }, NOW)).toThrow(/refresh_token/);
  });
});

describe('expiry checks', () => {
  const tokens = { accessToken: 'a', refreshToken: 'r', expiresAt: NOW + 10 * 60_000, scope: '' };

  it('is not expiring with plenty of time left', () => {
    expect(isExpiringSoon(tokens, NOW)).toBe(false);
  });

  it('is expiring inside the refresh margin', () => {
    expect(isExpiringSoon(tokens, NOW + 6 * 60_000)).toBe(true);
  });

  it('schedules the refresh at expiry minus the margin, never negative', () => {
    expect(msUntilRefresh(tokens, NOW)).toBe(5 * 60_000);
    expect(msUntilRefresh(tokens, NOW + 60 * 60_000)).toBe(0);
  });
});

describe('token storage', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips through localStorage', () => {
    const t = { accessToken: 'a', refreshToken: 'r', expiresAt: NOW, scope: 's' };
    saveTokens(t);
    expect(loadTokens()).toEqual(t);
    clearTokens();
    expect(loadTokens()).toBeNull();
  });

  it('treats corrupt data as signed out and cleans it up', () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, '{not json');
    expect(loadTokens()).toBeNull();
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });
});

describe('request builders', () => {
  it('builds an authorize URL with PKCE parameters', () => {
    const url = new URL(
      buildAuthorizeUrl({
        authorizeUrl: 'https://accounts.spotify.com/authorize',
        clientId: 'cid',
        redirectUri: 'http://127.0.0.1:5173/callback',
        scopes: ['streaming', 'user-read-email'],
        codeChallenge: 'chal',
        state: 'st',
      }),
    );
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toBe('chal');
    expect(url.searchParams.get('scope')).toBe('streaming user-read-email');
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5173/callback');
    expect(url.searchParams.has('client_secret')).toBe(false);
  });

  it('builds a refresh body without a client secret', () => {
    const body = refreshBody({ clientId: 'cid', refreshToken: 'r' });
    expect(body.get('grant_type')).toBe('refresh_token');
    expect(body.get('refresh_token')).toBe('r');
    expect(body.has('client_secret')).toBe(false);
  });
});
