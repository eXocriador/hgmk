import { describe, expect, it } from 'vitest';
import { readEnv } from './env.js';

const base = { NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(32) };
const token = { ...base, ADMIN_TOKEN: 't'.repeat(32) };
const oidc = { ...base, AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://id.example.com', OIDC_CLIENT_ID: 'portal', OIDC_CLIENT_SECRET: 's', OIDC_LEVEL_CLAIM: 'level' };

describe('environment', () => {
  it('token mode is the default; demo content is off by default', () => {
    const env = readEnv(token);
    expect(env.auth).toEqual({ mode: 'token', token: 't'.repeat(32), email: 'admin@localhost' });
    expect(env.demoContent).toBe(false);
    expect(env.siteUrl).toBe('http://localhost:3000');
    expect(env.trustProxy).toBe(false);
  });

  it('token mode refuses a missing or short ADMIN_TOKEN, naming it', () => {
    expect(() => readEnv(base)).toThrow(/ADMIN_TOKEN/);
    expect(() => readEnv({ ...base, ADMIN_TOKEN: 'short' })).toThrow(/ADMIN_TOKEN of at least 32/);
  });

  it('token mode refuses a leftover OIDC value (a half config)', () => {
    for (const name of ['OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET']) {
      const value = name === 'OIDC_ISSUER' ? 'https://id.example.com' : 'x';
      expect(() => readEnv({ ...token, [name]: value }), name).toThrow(new RegExp(name));
    }
  });

  it('oidc mode needs all three of issuer, client id and secret, naming the missing ones', () => {
    expect(readEnv(oidc).auth).toMatchObject({ mode: 'oidc', issuer: 'https://id.example.com', name: 'oidc', levelClaim: 'level' });
    for (const name of ['OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET'] as const) {
      const { [name]: _gone, ...rest } = oidc;
      expect(() => readEnv(rest), name).toThrow(new RegExp(`needs .*${name}`));
    }
  });

  it('oidc mode needs a level claim or an admin list, and an https issuer', () => {
    expect(() => readEnv({ ...oidc, OIDC_LEVEL_CLAIM: '' })).toThrow(/OIDC_LEVEL_CLAIM or OIDC_ADMIN_EMAILS/);
    expect(readEnv({ ...oidc, OIDC_LEVEL_CLAIM: '', OIDC_ADMIN_EMAILS: ' A@Example.com , b@example.com' }).auth).toMatchObject({
      levelClaim: null,
      adminEmails: ['a@example.com', 'b@example.com'],
    });
    expect(() => readEnv({ ...oidc, OIDC_ISSUER: 'http://id.example.com' })).toThrow(/OIDC_ISSUER must be https/);
    expect(readEnv({ ...oidc, OIDC_ISSUER: 'http://127.0.0.1:9', OIDC_ALLOW_HTTP: 'true' }).auth).toMatchObject({ issuer: 'http://127.0.0.1:9' });
  });

  it('SECURE_COOKIE follows the scheme of SITE_URL when unset; false on an https site refuses the start', () => {
    expect(readEnv(token).secureCookie, 'http://localhost:3000').toBe(false);
    expect(readEnv({ ...token, SITE_URL: 'https://portal.example.com' }).secureCookie).toBe(true);
    expect(readEnv({ ...token, DOMAIN: 'portal.example.com' }).secureCookie, 'DOMAIN only, as production').toBe(true);
    expect(readEnv({ ...token, SECURE_COOKIE: 'true' }).secureCookie, 'http with an explicit true').toBe(true);
    expect(readEnv({ ...token, SITE_URL: 'https://portal.example.com', SECURE_COOKIE: 'true' }).secureCookie).toBe(true);
    expect(() => readEnv({ ...token, SITE_URL: 'https://portal.example.com', SECURE_COOKIE: 'false' })).toThrow(/SECURE_COOKIE=false with an https SITE_URL/);
    expect(() => readEnv({ ...token, DOMAIN: 'portal.example.com', SECURE_COOKIE: 'false' })).toThrow(/SECURE_COOKIE/);
  });

  it('a short SESSION_SECRET refuses the start', () => {
    expect(() => readEnv({ ...token, SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/);
  });

  it('reads TRUST_PROXY, SITE_FILE, CONTACT_EMAIL and DEMO_CONTENT', () => {
    const env = readEnv({ ...token, TRUST_PROXY: '1', SITE_FILE: '/app/site/site.json', CONTACT_EMAIL: 'ops@example.com', DEMO_CONTENT: 'true' });
    expect(env).toMatchObject({ trustProxy: 1, siteFile: '/app/site/site.json', contactEmail: 'ops@example.com', demoContent: true });
    expect(() => readEnv({ ...token, CONTACT_EMAIL: 'not an address' })).toThrow(/CONTACT_EMAIL/);
    expect(() => readEnv({ ...token, TRUST_PROXY: 'everyone' })).toThrow(/TRUST_PROXY/);
  });
});
