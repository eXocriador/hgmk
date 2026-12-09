import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { z } from 'zod';
import { defaultPrivacy } from './i18n/uk.privacy.js';
import { siteDefaults } from './i18n/uk.js';

/**
 * Branding as configuration. SITE_FILE names a JSON file (keys below, all optional); without it the portal is the
 * neutral built-in default. Read once at start: a bad file stops the boot with its name. The SPA reads the public
 * part from GET /api/site and the privacy page from GET /api/site/privacy; the server substitutes the head of
 * index.html (`renderShell`), so the first paint already carries the name.
 */

export interface League {
  city: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface Site {
  name: string;
  shortName: string;
  /** Full <title> and og:title. */
  title: string;
  /** The brand's two lines. */
  wordmark: [string, string];
  description: string;
  ogDescription: string;
  /** og:locale form, e.g. uk_UA; `lang` is its language part for <html lang>. */
  locale: string;
  lang: string;
  contactEmail: string | null;
  league: League;
  /** The home heading; defaults to `name`. */
  headline: string;
  /** The institution's full name, shown above the home heading. */
  organization: string | null;
  /** The institution's own website (https URL), linked in the footer, the news and the guide. */
  website: string | null;
  /** The footer line; the SPA shows the description without it. */
  about: string | null;
  /** The privacy page, Markdown. */
  privacy: string;
  /** A PNG next to the site file that replaces the built-in og:image (served at /brand/og.png). */
  ogImage: Buffer | null;
  /** Extra image origins for the CSP img-src (question images from other hosts). */
  imgSources: string[];
}

/** What GET /api/site answers: the whole config but the privacy text and the CSP list. */
export type PublicSite = Omit<Site, 'privacy' | 'imgSources' | 'ogImage'>;

const text = (max: number) => z.string().trim().min(1).max(max);
const validZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const fileSchema = z
  .object({
    name: text(80),
    shortName: text(40),
    title: text(160),
    wordmark: z.tuple([text(40), text(40)]),
    description: text(400),
    ogDescription: text(400),
    locale: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, 'like uk_UA'),
    contactEmail: z.string().regex(/^[^\s@<>()"']+@[^\s@<>()"']+$/, 'an email address'),
    league: z.object({
      city: text(80),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      timezone: z.string().refine(validZone, 'an IANA time zone'),
    }),
    headline: text(160),
    organization: text(200),
    website: z.string().max(200).regex(/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{1,5})?(\/[^\s<>"']*)?$/i, 'an https URL'),
    about: text(400),
    privacy: text(200),
    ogImage: z.string().trim().max(200).regex(/\.png$/i, 'a .png file'),
    imgSources: z.array(z.string().regex(/^https:\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*(:\d{1,5})?$/i, 'an https origin, optionally *.host')).max(20),
  })
  .partial()
  .strict();

export function defaultSite(contactEmail: string | null = null): Site {
  const d = siteDefaults;
  return {
    name: d.name,
    shortName: d.shortName,
    title: d.name,
    headline: d.name,
    organization: null,
    website: null,
    about: null,
    wordmark: d.wordmark,
    description: d.description,
    ogDescription: d.description,
    locale: d.locale,
    lang: d.locale.split('_')[0]!,
    contactEmail,
    league: d.league,
    privacy: defaultPrivacy({ name: d.name, contactEmail }),
    ogImage: null,
    imgSources: [],
  };
}

/**
 * The site config from `file` (or the defaults). `contactEmail` from the environment (CONTACT_EMAIL) wins over the
 * file's. The privacy path resolves against the file's directory and must stay inside it.
 */
export function readSite(file: string | null, contactEmail: string | null = null): Site {
  if (!file) return defaultSite(contactEmail);
  const fail = (why: string): never => {
    throw new Error(`SITE_FILE ${file}: ${why}`);
  };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  const parsed = fileSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    fail(`${issue?.path.join('.') || 'file'}: ${issue?.message ?? 'invalid'}`);
  }
  const f = parsed.data!;
  const base = defaultSite();
  const name = f.name ?? base.name;
  const description = f.description ?? base.description;
  const locale = f.locale ?? base.locale;
  const contact = contactEmail ?? f.contactEmail ?? null;
  const dir = resolve(dirname(file));
  /** A file named by the config: resolved against its directory and confined to it. */
  const nextTo = (key: string, name: string): Buffer => {
    const path = resolve(dir, name);
    const inside = relative(dir, path);
    if (!inside || inside.startsWith('..') || isAbsolute(inside)) fail(`${key} must name a file inside the directory of the site file`);
    try {
      return readFileSync(path);
    } catch (error) {
      return fail(`${key}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const privacy = f.privacy ? nextTo('privacy', f.privacy).toString('utf8') : defaultPrivacy({ name, contactEmail: contact });
  const ogImage = f.ogImage ? nextTo('ogImage', f.ogImage) : null;
  return {
    name,
    shortName: f.shortName ?? base.shortName,
    title: f.title ?? name,
    headline: f.headline ?? name,
    organization: f.organization ?? null,
    website: f.website ?? null,
    about: f.about ?? null,
    wordmark: f.wordmark ?? base.wordmark,
    description,
    ogDescription: f.ogDescription ?? description,
    locale,
    lang: locale.split('_')[0]!,
    contactEmail: contact,
    league: f.league ?? base.league,
    privacy,
    ogImage,
    imgSources: f.imgSources ?? [],
  };
}

export function publicSite(site: Site): PublicSite {
  const { privacy: _privacy, imgSources: _img, ogImage: _og, ...rest } = site;
  return rest;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * The placeholders of apps/web/index.html, replaced (HTML-escaped) when the shell is served. `%SITE_URL%` is the
 * origin without a trailing slash: og:url is `%SITE_URL%/`; `%SITE_OG_IMAGE%` is the site's own image when it has one,
 * else the built-in `/og.png`.
 */
export function shellValues(site: Site, siteUrl: string): Record<string, string> {
  return {
    '%SITE_LANG%': site.lang,
    '%SITE_TITLE%': site.title,
    '%SITE_NAME%': site.name,
    '%SITE_SHORT_NAME%': site.shortName,
    '%SITE_WORDMARK_1%': site.wordmark[0],
    '%SITE_WORDMARK_2%': site.wordmark[1],
    '%SITE_DESCRIPTION%': site.description,
    '%SITE_OG_DESCRIPTION%': site.ogDescription,
    '%SITE_LOCALE%': site.locale,
    '%SITE_URL%': siteUrl,
    '%SITE_OG_IMAGE%': `${siteUrl}${site.ogImage ? '/brand/og.png' : '/og.png'}`,
  };
}

export function renderShell(html: string, site: Site, siteUrl: string): string {
  const values = shellValues(site, siteUrl);
  return html.replace(/%SITE_[A-Z_0-9]+%/g, (key) => (key in values ? escapeHtml(values[key]!) : key));
}
