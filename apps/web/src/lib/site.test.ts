import { describe, expect, it } from 'vitest';
import { siteFromHead } from './site';

const head = (values: Record<string, string>) => (name: string) => values[name] ?? null;

describe('siteFromHead', () => {
  it('reads the brand the server wrote into the head', () => {
    const site = siteFromHead(
      head({
        'og:site_name': 'Example Portal',
        'site-short-name': 'Example',
        'site-wordmark-1': 'EXAMPLE',
        'site-wordmark-2': 'portal',
        description: 'A portal.',
        'og:locale': 'en_GB',
      }),
      'Example Portal: quizzes',
    );
    expect(site).toMatchObject({
      name: 'Example Portal',
      shortName: 'Example',
      title: 'Example Portal: quizzes',
      wordmark: ['EXAMPLE', 'portal'],
      description: 'A portal.',
      ogDescription: 'A portal.',
      locale: 'en_GB',
      contactEmail: null,
    });
  });

  it('treats unfilled placeholders (the dev server) as missing', () => {
    const site = siteFromHead(head({ 'og:site_name': '%SITE_NAME%', 'site-short-name': '%SITE_SHORT_NAME%', 'site-wordmark-1': '%SITE_WORDMARK_1%' }), '%SITE_TITLE%');
    expect(site.name).toBe('');
    expect(site.title).toBe('');
    expect(site.wordmark).toEqual(['', '']);
  });

  it('falls back to the name when the short name and wordmark are absent', () => {
    const site = siteFromHead(head({ 'og:site_name': 'Portal' }));
    expect(site.shortName).toBe('Portal');
    expect(site.wordmark).toEqual(['Portal', '']);
  });
});
