import { bool, enumOf, num, readSchema, str, url, type EnvSource } from './lib/env.js';

// Every setting comes from the environment and is read only here. `.env.example` lists the same names.

export const schema = {
  // ── public face ──
  DOMAIN: str({ optional: true, describe: 'Public host; SITE_URL defaults to https://DOMAIN.', example: 'portal.example.com' }),
  SITE_URL: url({ optional: true, describe: 'Public origin of the portal. Empty: https://DOMAIN, without DOMAIN http://localhost:3000.', example: 'https://portal.example.com' }),
  SITE_FILE: str({ optional: true, describe: 'JSON file with the portal name, description, city and privacy page. Empty: neutral built-in defaults.', example: '/app/site/site.json' }),
  CONTACT_EMAIL: str({ optional: true, describe: 'Contact address: shown on the site and sent in the map tile fetcher User-Agent. Overrides contactEmail of SITE_FILE.', example: 'support@example.com' }),
  DEMO_CONTENT: bool({ default: false, describe: 'true: on an empty database insert one sample quiz, two announcements, one event and one info page, once.' }),

  // ── data ──
  DATABASE_URL: url({ optional: true, protocols: ['postgresql', 'postgres'], describe: 'Postgres; dbmate reads the same name.', example: 'postgresql://portal:<password>@postgres:5432/portal?sslmode=disable' }),
  DATA_DIR: str({ default: '/app/data', describe: 'Uploaded files: question images, materials, valentine media.' }),
  TILE_CACHE_MAX_MB: num({ default: 512, min: 1, describe: 'Disk cap of the map tile cache under DATA_DIR/tiles, MB; past it the tiles that expire first are removed.' }),

  // ── sign-in of the admin ──
  AUTH_MODE: enumOf(['token', 'oidc'] as const, { default: 'token', describe: 'token: one admin with ADMIN_TOKEN. oidc: any OpenID Connect provider.' }),
  SESSION_SECRET: str({ min: 32, secret: true, describe: 'Flow-cookie HMAC and the key of stored refresh tokens: openssl rand -base64 48. A new value signs everyone out.' }),
  SESSION_DAYS: num({ default: 30, min: 1, describe: 'Session lifetime, days.' }),
  SECURE_COOKIE: bool({ optional: true, describe: 'Secure cookie flag. Empty: true when SITE_URL is https, false when it is http. false with an https SITE_URL refuses the start.' }),
  ADMIN_TOKEN: str({ default: '', secret: true, describe: 'token mode: the admin sign-in token, at least 32 characters (openssl rand -hex 32). A new value ends token sessions.' }),
  ADMIN_EMAIL: str({ default: 'admin@localhost', describe: 'token mode: the address shown for the admin.' }),
  OIDC_ISSUER: url({ optional: true, describe: 'oidc mode: issuer URL; endpoints come from its /.well-known/openid-configuration.', example: 'https://id.example.com' }),
  OIDC_CLIENT_ID: str({ default: '', describe: 'oidc mode: client id.' }),
  OIDC_CLIENT_SECRET: str({ default: '', secret: true, describe: 'oidc mode: client secret.' }),
  OIDC_NAME: str({ default: 'oidc', describe: 'oidc mode: route name; the redirect URI is <SITE_URL>/api/account/callback/<name>.' }),
  OIDC_LABEL: str({ default: 'Single sign-on', describe: 'oidc mode: the sign-in button says "Continue with <label>".' }),
  OIDC_SCOPES: str({ default: 'openid email profile', describe: 'oidc mode: scopes. Add offline_access for a refresh token: the session is then re-checked every 10 minutes.' }),
  OIDC_LEVEL_CLAIM: str({ default: '', describe: 'oidc mode: ID token claim with the level (owner, admin, member); owner and admin are admins, a missing level is refused. Empty: OIDC_ADMIN_EMAILS decides.' }),
  OIDC_ADMIN_EMAILS: str({ default: '', describe: 'oidc mode without a level claim: comma-separated verified addresses that are admins; everyone else signs in without admin rights.' }),
  OIDC_ACCOUNT_EVENTS: str({ default: '', describe: 'oidc mode, optional: event URI prefix of provider-signed erase/export requests. Empty: those routes are off.' }),
  OIDC_ALLOW_HTTP: bool({ default: false, describe: 'oidc mode: accept an http issuer (a local test issuer only).' }),

  SENTRY_DSN: str({ optional: true, secret: true, describe: 'Sentry DSN. Empty: no reporting, errors go to the log only.', example: 'https://<key>@<org>.ingest.sentry.io/<project>' }),

  // ── from the image and compose ──
  PORT: num({ default: 3000, describe: 'HTTP port.' }),
  HOST: str({ default: '0.0.0.0', describe: 'Interface.' }),
  APP_VERSION: str({ default: 'dev', describe: 'Build version: the version field in /health/*.' }),
  WEB_DIST: str({ optional: true, describe: 'Where to serve the SPA from. Empty: apps/web/dist next to it.' }),
  TRUST_PROXY: str({ default: '0', describe: 'Proxies in front that set X-Forwarded-For: a hop count (1 behind one reverse proxy) or comma-separated CIDRs. 0: trust none, the socket address is the client.' }),
  LOG_LEVEL: enumOf(['debug', 'info', 'warn', 'error'] as const, { default: 'info', describe: 'Log level.' }),
  NODE_ENV: enumOf(['development', 'test', 'production'] as const, { default: 'development', describe: 'Mode.' }),
};

export type AuthConfig =
  | { mode: 'token'; token: string; email: string }
  | {
      mode: 'oidc';
      issuer: string;
      clientId: string;
      clientSecret: string;
      name: string;
      label: string;
      scopes: string;
      levelClaim: string | null;
      adminEmails: string[];
      accountEvents: string | null;
      allowHttp: boolean;
    };

export interface Env {
  port: number;
  host: string;
  siteUrl: string;
  siteFile: string | null;
  contactEmail: string | null;
  demoContent: boolean;
  databaseUrl: string | null;
  dataDir: string;
  tileCacheMaxBytes: number;
  sessionSecret: string;
  sessionDays: number;
  secureCookie: boolean;
  auth: AuthConfig;
  sentryDsn: string | null;
  version: string;
  webDist: string;
  logLevel: string;
  trustProxy: number | string[] | false;
  production: boolean;
}

const ROUTE_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;
const EMAIL = /^[^\s@<>()"']+@[^\s@<>()"']+$/;
const trimSlash = (s: string) => s.replace(/\/+$/, '');
const OIDC_REQUIRED = ['OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET'] as const;

function readAuth(raw: ReturnType<typeof readSchema<typeof schema>>): AuthConfig {
  if (raw.AUTH_MODE === 'token') {
    // A leftover OIDC value in token mode is a half config: refuse it rather than ignore it.
    const leftover = OIDC_REQUIRED.filter((name) => raw[name]);
    if (leftover.length) throw new Error(`environment: AUTH_MODE=token, but ${leftover.join(', ')} is set; set AUTH_MODE=oidc or remove it`);
    if (raw.ADMIN_TOKEN.length < 32) throw new Error('environment: AUTH_MODE=token needs ADMIN_TOKEN of at least 32 characters');
    return { mode: 'token', token: raw.ADMIN_TOKEN, email: raw.ADMIN_EMAIL.trim().toLowerCase() };
  }
  const missing = OIDC_REQUIRED.filter((name) => !raw[name]);
  if (missing.length) throw new Error(`environment: AUTH_MODE=oidc needs ${missing.join(', ')}`);
  if (!ROUTE_NAME.test(raw.OIDC_NAME)) throw new Error('environment: OIDC_NAME must match [a-z0-9-]{1,32}');
  const issuer = trimSlash(raw.OIDC_ISSUER!);
  if (!issuer.startsWith('https://') && !(raw.OIDC_ALLOW_HTTP && issuer.startsWith('http://'))) {
    throw new Error('environment: OIDC_ISSUER must be https (http only with OIDC_ALLOW_HTTP)');
  }
  const adminEmails = raw.OIDC_ADMIN_EMAILS.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!raw.OIDC_LEVEL_CLAIM && adminEmails.length === 0) {
    throw new Error('environment: AUTH_MODE=oidc needs OIDC_LEVEL_CLAIM or OIDC_ADMIN_EMAILS, or nobody is an admin');
  }
  return {
    mode: 'oidc',
    issuer,
    clientId: raw.OIDC_CLIENT_ID,
    clientSecret: raw.OIDC_CLIENT_SECRET,
    name: raw.OIDC_NAME,
    label: raw.OIDC_LABEL,
    scopes: raw.OIDC_SCOPES.split(/\s+/).includes('openid') ? raw.OIDC_SCOPES.trim() : `openid ${raw.OIDC_SCOPES.trim()}`,
    levelClaim: raw.OIDC_LEVEL_CLAIM || null,
    adminEmails,
    accountEvents: raw.OIDC_ACCOUNT_EVENTS || null,
    allowHttp: raw.OIDC_ALLOW_HTTP,
  };
}

function readTrustProxy(value: string): number | string[] | false {
  if (/^\d+$/.test(value)) return Number(value) === 0 ? false : Number(value);
  const cidrs = value.split(',').map((s) => s.trim()).filter(Boolean);
  if (cidrs.every((c) => /^[0-9a-f:.]+(\/\d{1,3})?$/i.test(c))) return cidrs;
  throw new Error('environment: TRUST_PROXY must be a hop count or comma-separated CIDRs');
}

export function readEnv(source: EnvSource = process.env): Env {
  const raw = readSchema(schema, source);
  const siteUrl = raw.SITE_URL ?? (raw.DOMAIN ? `https://${raw.DOMAIN}` : 'http://localhost:3000');
  // The cookie follows the scheme of the site; a plain cookie on an https site would leak over any http request.
  const https = siteUrl.startsWith('https://');
  if (https && raw.SECURE_COOKIE === false) throw new Error('environment: SECURE_COOKIE=false with an https SITE_URL; remove SECURE_COOKIE or set it to true');
  if (raw.CONTACT_EMAIL && !EMAIL.test(raw.CONTACT_EMAIL)) throw new Error('environment: CONTACT_EMAIL must be an email address');
  return {
    port: raw.PORT,
    host: raw.HOST,
    siteUrl: trimSlash(siteUrl),
    siteFile: raw.SITE_FILE,
    contactEmail: raw.CONTACT_EMAIL,
    demoContent: raw.DEMO_CONTENT,
    databaseUrl: raw.DATABASE_URL,
    dataDir: raw.DATA_DIR,
    tileCacheMaxBytes: raw.TILE_CACHE_MAX_MB * 1024 * 1024,
    sessionSecret: raw.SESSION_SECRET,
    sessionDays: raw.SESSION_DAYS,
    secureCookie: raw.SECURE_COOKIE ?? https,
    auth: readAuth(raw),
    sentryDsn: raw.SENTRY_DSN,
    version: raw.APP_VERSION,
    webDist: raw.WEB_DIST ?? '',
    logLevel: raw.LOG_LEVEL,
    trustProxy: readTrustProxy(raw.TRUST_PROXY),
    production: raw.NODE_ENV === 'production',
  };
}
