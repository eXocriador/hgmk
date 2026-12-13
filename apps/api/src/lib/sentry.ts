import type { ErrorEvent, NodeOptions } from '@sentry/node';
import { PLAYER_HEADER } from '@hgmk/protocol';

// What a Sentry event must never carry: request bodies (a valentine's text), cookies, query strings (an OIDC code),
// credential headers (the player key in PLAYER_HEADER is a bearer secret), and who the person was.

/**
 * What the SDK itself may collect. Every category defaults to on (Sentry 11), so each is named: an event is the
 * error, its stack with source lines, the method and URL path, and the runtime.
 */
export const DATA_COLLECTION: NonNullable<NodeOptions['dataCollection']> = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
};

const SECRET_HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie', 'set-cookie', 'x-api-key', PLAYER_HEADER]);

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const req = event.request;
  if (req) {
    delete req.data;
    delete req.cookies;
    delete req.query_string;
    delete req.env;
    if (req.url) req.url = req.url.split('?')[0]!;
    if (req.headers) for (const name of Object.keys(req.headers)) if (SECRET_HEADERS.has(name.toLowerCase())) req.headers[name] = '[Filtered]';
  }
  delete event.user;
  for (const crumb of event.breadcrumbs ?? []) delete crumb.data;
  return event;
}
