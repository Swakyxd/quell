// A small fetch wrapper: attaches the JWT, unwraps { data, meta }, and turns API errors
// ({ error: { code, message, details } }) into thrown ApiErrors with a readable message.
const BASE = import.meta.env.VITE_API_URL || '';
const TOKEN_KEY = 'quell.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(status, { code, message, details } = {}) {
    super(message || 'Something went wrong');
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, {
      code: 'NETWORK',
      message: 'Cannot reach the server. Is the API running?',
    });
  }

  if (res.status === 204) return { data: null };
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    // An expired or invalid session anywhere logs the user out (AuthContext listens for this).
    if (res.status === 401 && token) window.dispatchEvent(new Event('quell:unauthorized'));
    throw new ApiError(res.status, json.error);
  }
  return json;
}
