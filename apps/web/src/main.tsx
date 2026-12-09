import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import type { Me } from './api';
// By file, never through a barrel: the entry is React, the API client and this start-up.
import { ErrorBoundary, reloadOnStaleChunks } from './error-boundary';
import { preloadData } from './lib/data';
import { fetchMe } from './lib/me';
import { loadSite } from './lib/site';
import { firstFrame, preloadNeighbours, Root } from './screens';
import './styles.css';

reloadOnStaleChunks();

// Nothing is drawn until the path's chunks, its data and the session are here: the first frame is the real one.
// A chunk that fails twice is drawn by the error boundary (a stale one reloads the page once).
const settled = (preload: () => Promise<unknown>) => preload().catch(() => preload().catch(() => undefined));

const path = window.location.pathname;
const first = firstFrame(path);
const session: Promise<{ me: Me | null; failed: boolean } | undefined> = first.session
  ? fetchMe().then(
      (me) => ({ me, failed: false }),
      () => ({ me: null, failed: true }),
    )
  : Promise.resolve(undefined);
// Admin screens come only for an admin; a newcomer sent from `/` to a running game gets the game screen.
const afterSession = session.then((state) => {
  const me = state?.me;
  if (!me) return;
  const next = me.admin ? first.admin : [];
  if (path === '/' && !me.player && !me.admin && (me.sections.play || me.live.length === 1)) next.push(...firstFrame('/play').screens);
  return Promise.all(next.map((screen) => settled(screen.preload)));
});

void Promise.all([
  session,
  afterSession,
  // The site config answers from the server's memory; until then the brand reads the HTML head (lib/site.ts).
  loadSite(),
  settled(Root.preload),
  ...first.screens.map((screen) => settled(screen.preload)),
  first.data ? preloadData(first.data) : undefined,
]).then(([initial]) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        {/* Drawn only when a chunk failed before the first render and its retry is on the way. */}
        <Suspense>
          <Root initial={initial} />
        </Suspense>
      </ErrorBoundary>
    </StrictMode>,
  );
  // The other screens after the first frame, in idle time.
  const later = () => preloadNeighbours(initial?.me?.admin ?? false);
  if ('requestIdleCallback' in window) window.requestIdleCallback(later, { timeout: 3000 });
  else setTimeout(later, 1000);
});
