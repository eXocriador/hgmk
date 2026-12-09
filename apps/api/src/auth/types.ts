export const LEVELS = ['owner', 'admin', 'member'] as const;
export type Level = (typeof LEVELS)[number];
export const isLevel = (v: unknown): v is Level => (LEVELS as readonly unknown[]).includes(v);

/** What a session says about the person; `index.ts` adds the role. */
export interface SessionPrincipal {
  sessionId: string;
  userId: string;
  sub: string;
  email: string;
  name: string | null;
  level: Level;
}

/** `admin`: editor and Arena host. `user`: signed in, no admin rights (the admin pages say "no access"). */
export type Role = 'admin' | 'user';

export interface Principal extends SessionPrincipal {
  role: Role;
}

/** `unavailable`: the provider has not confirmed the session for 12 h; the page says so instead of a sign-in loop. */
export type SignInState = 'ok' | 'unavailable';
