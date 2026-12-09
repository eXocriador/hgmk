/**
 * The admin sign-in client over the server's `/api/account` routes. Players never sign in; this is only the admin
 * door (a local token, or one OpenID Connect provider). Every POST is same-origin JSON: the server's CSRF rule.
 */

export type AuthMode = { mode: 'token' } | { mode: 'oidc'; label: string; start: string };

export interface AccountInfo {
  user: { id: string; email: string; name: string | null; level: string | null; role: 'admin' | 'user'; sessionId: string } | null;
  /** 'unavailable' while the identity provider cannot be reached. */
  signIn: 'ok' | 'unavailable';
  auth: AuthMode;
}

/** A refusal: `code` is the server's (`WRONG_TOKEN`, `TOO_MANY_TRIES`, `INVALID_ORIGIN`, …) or `network`. */
export class AuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

const BASE = '/api/account';

async function call<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      credentials: 'same-origin',
      ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new AuthError(0, 'network');
  }
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text === '' ? null : JSON.parse(text);
  } catch {
    /* not JSON */
  }
  if (!response.ok) {
    const code = (parsed as { code?: unknown } | null)?.code;
    throw new AuthError(response.status, typeof code === 'string' ? code : `http-${response.status}`);
  }
  return parsed as T;
}

export const auth = {
  me: () => call<AccountInfo>('/me'),
  signInWithToken: (token: string) => call<{ success: boolean }>('/sign-in/token', { token }),
  signOut: () => call<{ success: boolean }>('/sign-out', {}),
};

/**
 * Where the provider button goes: the server's start route, back to `returnTo` after sign-in and to
 * `/login?login=failed&reason=…` after a refusal.
 */
export function providerUrl(start: string, returnTo: string): string {
  const query = new URLSearchParams({ rd: returnTo, error_rd: '/login?login=failed' });
  return `${start}?${query.toString()}`;
}
