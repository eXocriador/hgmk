import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readEnv } from './env.js';
import { siteDefaults } from './i18n/uk.js';
import { buildServer } from './server.js';
import { defaultSite, readSite, renderShell } from './site.js';

const env = readEnv({ NODE_ENV: 'test', APP_VERSION: 't', SESSION_SECRET: 'x'.repeat(32), ADMIN_TOKEN: 't'.repeat(32), SITE_URL: 'https://portal.example.com' });

function siteDir(file: Record<string, unknown>, privacy = '# Our privacy\n') {
  const dir = mkdtempSync(join(tmpdir(), 'hgmk-site-'));
  writeFileSync(join(dir, 'site.json'), JSON.stringify(file));
  writeFileSync(join(dir, 'privacy.md'), privacy);
  writeFileSync(join(dir, 'og.png'), PNG);
  return { dir, file: join(dir, 'site.json') };
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const full = {
  name: 'Example Portal',
  shortName: 'EP',
  wordmark: ['EP', 'portal'],
  title: 'Example Portal: quizzes and news',
  headline: 'The portal of Example School',
  organization: 'Example School of Weather',
  website: 'https://www.example.edu',
  about: 'An unofficial portal made by students.',
  description: 'A portal of an example school.',
  ogDescription: 'Quizzes and news of an example school.',
  locale: 'en_GB',
  contactEmail: 'hello@example.com',
  league: { city: 'Example City', latitude: 51.5, longitude: -0.12, timezone: 'Europe/London' },
  privacy: 'privacy.md',
  ogImage: 'og.png',
  imgSources: ['https://images.example.com', 'https://*.cdn.example.net'],
};

describe('site config', () => {
  it('without SITE_FILE is the neutral default with a generic privacy page', () => {
    const site = readSite(null);
    expect(site.name).toBe(siteDefaults.name);
    expect(site.title).toBe(siteDefaults.name);
    expect(site.ogDescription).toBe(siteDefaults.description);
    expect(site.lang).toBe('uk');
    expect(site.league).toEqual(siteDefaults.league);
    expect(site.privacy.length).toBeGreaterThan(200);
    expect(site.imgSources).toEqual([]);
    expect(site).toMatchObject({ headline: siteDefaults.name, organization: null, website: null, about: null, ogImage: null });
  });

  it('reads every key of the file and the privacy Markdown next to it', () => {
    const { file } = siteDir(full);
    const site = readSite(file);
    expect(site).toMatchObject({ ...full, privacy: '# Our privacy\n', ogImage: PNG, lang: 'en' });
  });

  it('title defaults to the name, ogDescription to the description', () => {
    const { file } = siteDir({ name: 'Only Name', description: 'Only description.' });
    const site = readSite(file);
    expect(site.title).toBe('Only Name');
    expect(site.headline).toBe('Only Name');
    expect(site).toMatchObject({ organization: null, website: null, about: null, ogImage: null });
    expect(site.ogDescription).toBe('Only description.');
  });

  it('CONTACT_EMAIL wins over the file, and reaches the default privacy page', () => {
    const { file } = siteDir({ name: 'X', contactEmail: 'file@example.com' });
    expect(readSite(file, 'env@example.com').contactEmail).toBe('env@example.com');
    expect(readSite(file).contactEmail).toBe('file@example.com');
    expect(readSite(file).privacy).toContain('file@example.com');
    expect(readSite(null, 'env@example.com').privacy).toContain('env@example.com');
  });

  it('refuses a privacy path outside the directory of the file', () => {
    const { dir, file } = siteDir({ ...full, privacy: '../secret.md' });
    mkdirSync(join(dir, 'sub'));
    expect(() => readSite(file)).toThrow(/privacy must name a file inside/);
    const abs = siteDir({ ...full, privacy: '/etc/passwd' });
    expect(() => readSite(abs.file)).toThrow(/privacy must name a file inside/);
    expect(() => readSite(siteDir({ ogImage: '../og.png' }).file)).toThrow(/ogImage must name a file inside/);
  });

  it('refuses unknown keys, bad values and a broken file, naming the file', () => {
    for (const bad of [{ nam: 'typo' }, { league: { ...full.league, timezone: 'Mars/Base' } }, { imgSources: ["https://x.example.com 'unsafe-inline'"] }, { wordmark: ['one'] }, { website: 'http://example.edu' }, { website: 'javascript:alert(1)' }, { ogImage: 'og.svg' }, { ogImage: 'none.png' }]) {
      const { file } = siteDir(bad);
      expect(() => readSite(file), JSON.stringify(bad)).toThrow(/^SITE_FILE /);
    }
    const dir = mkdtempSync(join(tmpdir(), 'hgmk-site-'));
    writeFileSync(join(dir, 'site.json'), '{ not json');
    expect(() => readSite(join(dir, 'site.json'))).toThrow(/^SITE_FILE /);
    expect(() => readSite(join(dir, 'missing.json'))).toThrow(/^SITE_FILE /);
  });

  it('og:image is the site\'s own image when it has one, else the built-in one', () => {
    const html = '<meta content="%SITE_OG_IMAGE%">';
    expect(renderShell(html, readSite(siteDir(full).file), 'https://p.example.com')).toBe('<meta content="https://p.example.com/brand/og.png">');
    expect(renderShell(html, readSite(null), 'https://p.example.com')).toBe('<meta content="https://p.example.com/og.png">');
  });

  it('fills every placeholder of the shell, HTML-escaped, and leaves unknown ones', () => {
    const { file } = siteDir({ ...full, name: 'A & B <portal>' });
    const html = renderShell(
      '<html lang="%SITE_LANG%"><title>%SITE_TITLE%</title><meta content="%SITE_NAME%|%SITE_SHORT_NAME%|%SITE_WORDMARK_1%|%SITE_WORDMARK_2%|%SITE_DESCRIPTION%|%SITE_OG_DESCRIPTION%|%SITE_LOCALE%|%SITE_OG_IMAGE%|%SITE_OTHER%">',
      readSite(file),
      'https://portal.example.com',
    );
    expect(html).toBe(
      '<html lang="en"><title>Example Portal: quizzes and news</title><meta content="A &amp; B &lt;portal&gt;|EP|EP|portal|A portal of an example school.|Quizzes and news of an example school.|en_GB|https://portal.example.com/brand/og.png|%SITE_OTHER%">',
    );
  });
});

describe('site over HTTP', () => {
  const dist = mkdtempSync(join(tmpdir(), 'web-dist-'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><html lang="%SITE_LANG%"><title>%SITE_TITLE%</title><meta property="og:url" content="%SITE_URL%/">');
  const { file } = siteDir(full);
  const site = readSite(file);
  const app = () => buildServer({ env: { ...env, webDist: dist }, site, checks: {}, auth: null, logger: false });

  it('GET /api/site answers the public part, without the privacy text and the CSP list', async () => {
    const response = await app().inject({ method: 'GET', url: '/api/site' });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body).toEqual({
      name: full.name,
      shortName: full.shortName,
      title: full.title,
      headline: full.headline,
      organization: full.organization,
      website: full.website,
      about: full.about,
      wordmark: full.wordmark,
      description: full.description,
      ogDescription: full.ogDescription,
      locale: 'en_GB',
      lang: 'en',
      contactEmail: full.contactEmail,
      league: full.league,
    });
  });

  it('GET /brand/og.png answers the site\'s image; without one there is no such route', async () => {
    const response = await app().inject({ method: 'GET', url: '/brand/og.png' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('image/png');
    expect(response.rawPayload.equals(PNG)).toBe(true);
    const none = await buildServer({ env, checks: {}, auth: null, logger: false }).inject({ method: 'GET', url: '/brand/og.png' });
    expect(none.statusCode).toBe(404);
  });

  it('GET /api/site/privacy answers the Markdown', async () => {
    const response = await app().inject({ method: 'GET', url: '/api/site/privacy' });
    expect(response.json()).toEqual({ markdown: '# Our privacy\n' });
  });

  it('the shell is served filled, on / and on /index.html alike', async () => {
    for (const url of ['/', '/league', '/index.html']) {
      const response = await app().inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(200);
      expect(response.body, url).toBe('<!doctype html><html lang="en"><title>Example Portal: quizzes and news</title><meta property="og:url" content="https://portal.example.com/">');
    }
  });

  it('without a site the default is served', async () => {
    const response = await buildServer({ env, checks: {}, auth: null, logger: false }).inject({ method: 'GET', url: '/api/site' });
    expect(response.json().name).toBe(defaultSite().name);
  });
});
