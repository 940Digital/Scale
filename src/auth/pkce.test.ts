// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { base64UrlEncode, createCodeChallenge, generateRandomString } from './pkce';

describe('generateRandomString', () => {
  it('uses only PKCE unreserved characters at the requested length', () => {
    const s = generateRandomString(64);
    expect(s).toHaveLength(64);
    expect(s).toMatch(/^[A-Za-z0-9\-._~]+$/);
  });

  it('is different each time', () => {
    expect(generateRandomString()).not.toEqual(generateRandomString());
  });

  it('rejects lengths outside 43-128', () => {
    expect(() => generateRandomString(42)).toThrow(RangeError);
    expect(() => generateRandomString(129)).toThrow(RangeError);
  });
});

describe('base64UrlEncode', () => {
  it('produces URL-safe output with no padding', () => {
    expect(base64UrlEncode(new Uint8Array([251, 255, 191]))).toBe('-_-_');
    expect(base64UrlEncode(new Uint8Array([1]))).toBe('AQ');
  });
});

describe('createCodeChallenge', () => {
  it('matches the RFC 7636 appendix B example', async () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(await createCodeChallenge(verifier)).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
});
