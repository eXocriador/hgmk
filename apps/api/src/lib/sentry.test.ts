import type { ErrorEvent } from '@sentry/node';
import { describe, expect, it } from 'vitest';
import { scrubEvent } from './sentry.js';

describe('Sentry scrub', () => {
  it('drops bodies, cookies, queries and the person; masks credential headers and the player key', () => {
    const event = scrubEvent({
      type: undefined,
      user: { email: 'a@example.com' },
      request: { url: 'https://portal.example.com/api/valentines?k=v', data: '{"body":"hi"}', cookies: { s: 'x' }, query_string: 'k=v', headers: { Authorization: 'Bearer k', 'X-Hgmk-Player': 'secret', 'user-agent': 'ua' } },
      breadcrumbs: [{ message: 'm', data: { url: 'https://x.example.com/?t=1' } }],
    } as ErrorEvent);
    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({ url: 'https://portal.example.com/api/valentines', headers: { Authorization: '[Filtered]', 'X-Hgmk-Player': '[Filtered]', 'user-agent': 'ua' } });
    expect(event.breadcrumbs?.[0]?.data).toBeUndefined();
  });
});
