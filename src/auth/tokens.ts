// Token helpers. Pure functions plus thin localStorage wrappers, so they are easy to test.

export interface TokenSet {
  accessToken: string;
  refreshToken: string;
  /** Epoch milliseconds when the access token stops working. */
  expiresAt: number;
  scope: string;
}

export interface TokenResponse {
  access_token: string;
  token_type?: string;
  scope?: string;
  expires_in: number;
  refresh_token?: string;
}

export const TOKEN_STORAGE_KEY = 'simple-player.tokens';
/** Refresh this long before the token actually expires. */
export const REFRESH_MARGIN_MS = 5 * 60 * 1000;

/**
 * Turn Spotify's token endpoint JSON into a TokenSet.
 * Spotify may omit refresh_token on refresh; in that case the previous one stays valid.
 */
export function parseTokenResponse(
  json: TokenResponse,
  now: number,
  previousRefreshToken?: string,
): TokenSet {
  if (!json || typeof json.access_token !== 'string' || !json.access_token) {
    throw new Error('Token response is missing access_token');
  }
  if (typeof json.expires_in !== 'number' || !Number.isFinite(json.expires_in)) {
    throw new Error('Token response is missing expires_in');
  }
  const refreshToken = json.refresh_token || previousRefreshToken;
  if (!refreshToken) throw new Error('Token response is missing refresh_token');
  return {
    accessToken: json.access_token,
    refreshToken,
    expiresAt: now + json.expires_in * 1000,
    scope: json.scope ?? '',
  };
}

export function isExpiringSoon(tokens: TokenSet, now: number, marginMs = REFRESH_MARGIN_MS): boolean {
  return tokens.expiresAt - now <= marginMs;
}

/** Milliseconds to wait before a proactive refresh (never negative). */
export function msUntilRefresh(tokens: TokenSet, now: number, marginMs = REFRESH_MARGIN_MS): number {
  return Math.max(0, tokens.expiresAt - marginMs - now);
}

export function loadTokens(storage: Storage = localStorage): TokenSet | null {
  const raw = storage.getItem(TOKEN_STORAGE_KEY);
  if (!raw) return null;
  try {
    const t = JSON.parse(raw) as Partial<TokenSet>;
    if (
      typeof t.accessToken === 'string' &&
      typeof t.refreshToken === 'string' &&
      typeof t.expiresAt === 'number'
    ) {
      return { accessToken: t.accessToken, refreshToken: t.refreshToken, expiresAt: t.expiresAt, scope: t.scope ?? '' };
    }
  } catch {
    // fall through: corrupt data is treated as signed out
  }
  storage.removeItem(TOKEN_STORAGE_KEY);
  return null;
}

export function saveTokens(tokens: TokenSet, storage: Storage = localStorage): void {
  storage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

export function clearTokens(storage: Storage = localStorage): void {
  storage.removeItem(TOKEN_STORAGE_KEY);
}

export function buildAuthorizeUrl(opts: {
  authorizeUrl: string;
  clientId: string;
  redirectUri: string;
  scopes: string[];
  codeChallenge: string;
  state: string;
}): string {
  const url = new URL(opts.authorizeUrl);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    scope: opts.scopes.join(' '),
    code_challenge_method: 'S256',
    code_challenge: opts.codeChallenge,
    state: opts.state,
  }).toString();
  return url.toString();
}

export function codeExchangeBody(opts: {
  clientId: string;
  redirectUri: string;
  code: string;
  codeVerifier: string;
}): URLSearchParams {
  return new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    code: opts.code,
    code_verifier: opts.codeVerifier,
  });
}

export function refreshBody(opts: { clientId: string; refreshToken: string }): URLSearchParams {
  return new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: opts.clientId,
    refresh_token: opts.refreshToken,
  });
}
