import { useEffect, useSyncExternalStore } from 'react';
import { get } from '../api';

/**
 * Branding as configuration: the portal's name, wordmark, city and contact come from the server's site config
 * (`GET /api/site`), never from the code. Until that answer is in, the values the server already wrote into
 * `index.html` (the `site-*` meta tags, filled from `%SITE_*%` placeholders) stand in, so the brand never flashes.
 * No inline script carries them: the CSP is `script-src 'self'`.
 */

export interface Site {
  name: string;
  shortName: string;
  title: string;
  wordmark: [string, string];
  /** The home heading; the name when the config has none. */
  headline: string;
  description: string;
  ogDescription: string;
  locale: string;
  lang: string;
  contactEmail: string | null;
  league: { city: string; latitude: number; longitude: number; timezone: string };
  /** Optional: the institution's full name, shown above the home heading. */
  organization?: string | null | undefined;
  /** Optional: the institution's own website (https URL), linked in the footer, news and the guide. */
  website?: string | null | undefined;
  /** Optional: the footer line; the description stands in without it. */
  about?: string | null | undefined;
}

/** A placeholder the server did not fill (the Vite dev server serves index.html raw) counts as missing. */
const filled = (value: string | null | undefined) => (value && !/^%SITE_[A-Z0-9_]+%$/.test(value) ? value : '');

/** The site as far as the HTML head tells it: `meta(name)` reads one `<meta name=…>` (or `property=…`). */
export function siteFromHead(meta: (name: string) => string | null | undefined, title = ''): Site {
  const name = filled(meta('og:site_name'));
  const shortName = filled(meta('site-short-name')) || name;
  const description = filled(meta('description'));
  return {
    name,
    shortName,
    title: filled(title) || name,
    headline: name,
    wordmark: [filled(meta('site-wordmark-1')) || shortName, filled(meta('site-wordmark-2'))],
    description,
    ogDescription: filled(meta('og:description')) || description,
    locale: filled(meta('og:locale')),
    lang: '',
    contactEmail: null,
    league: { city: '', latitude: 0, longitude: 0, timezone: 'UTC' },
  };
}

function fromDocument(): Site {
  if (typeof document === 'undefined') return siteFromHead(() => null);
  const meta = (name: string) =>
    document.querySelector<HTMLMetaElement>(`meta[name="${name}"], meta[property="${name}"]`)?.content ?? null;
  return siteFromHead(meta, document.title);
}

let site: Site = fromDocument();
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Asks the server once per page load; a failure keeps the head's values (the next page load asks again). */
export function loadSite(): Promise<void> {
  loading ??= get<Site>('/api/site').then(
    (answer) => {
      site = answer;
      listeners.forEach((listener) => listener());
    },
    () => undefined,
  );
  return loading;
}

/** The current site config outside React (defaults of a new question, for one). */
export const currentSite = () => site;

export function useSite(): Site {
  useEffect(() => void loadSite(), []);
  return useSyncExternalStore(subscribe, currentSite);
}

/** `https://www.example.edu/x` → `example.edu`: how a website is named in a link. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
