// api/client.js: every request goes through it, and it owns the 401 → logout handshake with
// AuthContext ('quell:unauthorized'). If that broke, nothing else would fail. (Code0 PR review #13)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, tokenStore } from '../api/client';

const respond = (status, body) =>
  vi.fn().mockResolvedValue({ ok: status < 400, status, json: () => Promise.resolve(body) });

let unauthorized;
beforeEach(() => {
  unauthorized = vi.fn();
  window.addEventListener('quell:unauthorized', unauthorized);
  localStorage.clear();
});
afterEach(() => {
  window.removeEventListener('quell:unauthorized', unauthorized);
  vi.unstubAllGlobals();
});

describe('api()', () => {
  it('sends the JWT and JSON body, returns the parsed envelope', async () => {
    tokenStore.set('t0k3n');
    const fetch = respond(200, { data: { ok: true } });
    vi.stubGlobal('fetch', fetch);
    expect(await api('/incidents/1/notes', { method: 'POST', body: { message: 'hi' } })).toEqual({
      data: { ok: true },
    });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/incidents/1/notes');
    expect(init.headers.Authorization).toBe('Bearer t0k3n');
    expect(init.body).toBe('{"message":"hi"}');
  });

  it('turns an API error into an ApiError with status, code and message', async () => {
    vi.stubGlobal(
      'fetch',
      respond(409, { error: { code: 'INVALID_TRANSITION', message: 'Cannot resolve' } }),
    );
    const err = await api('/x').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect([err.status, err.code, err.message]).toEqual([
      409,
      'INVALID_TRANSITION',
      'Cannot resolve',
    ]);
  });

  it('a 401 with a token fires quell:unauthorized (AuthContext logs out)', async () => {
    tokenStore.set('expired');
    vi.stubGlobal(
      'fetch',
      respond(401, { error: { code: 'UNAUTHENTICATED', message: 'Session expired' } }),
    );
    await expect(api('/auth/me')).rejects.toThrow('Session expired');
    expect(unauthorized).toHaveBeenCalledTimes(1);
  });

  it('a 401 without a token (wrong password) does not fire it', async () => {
    vi.stubGlobal('fetch', respond(401, { error: { message: 'Email or password is incorrect' } }));
    await expect(api('/auth/login', { method: 'POST', body: {} })).rejects.toThrow();
    expect(unauthorized).not.toHaveBeenCalled();
  });

  it('a network failure becomes a readable NETWORK error and never logs out (bug #5)', async () => {
    tokenStore.set('valid');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const err = await api('/auth/me').catch((e) => e);
    expect(err.code).toBe('NETWORK');
    expect(err.message).toMatch(/Cannot reach the server/);
    expect(unauthorized).not.toHaveBeenCalled();
    expect(tokenStore.get()).toBe('valid');
  });

  it('204 No Content resolves without parsing a body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 204 }));
    expect(await api('/api-keys/1', { method: 'DELETE' })).toEqual({ data: null });
  });
});
