import { lazy, Suspense, type ComponentProps } from 'react';
import { common as c } from '../i18n/uk.arena';

// Leaflet outweighs the rest of the player screen and only one question type uses it: load on demand.
const LazyPick = lazy(() => import('./map').then((m) => ({ default: m.MapPick })));
const LazyReveal = lazy(() => import('./map').then((m) => ({ default: m.MapReveal })));

const fallback = (className?: string) => <div className={`grid place-items-center rounded-surface bg-sunken text-ink-tertiary ${className ?? ''}`}>{c.mapLoading}</div>;

export function MapPick(props: ComponentProps<typeof LazyPick>) {
  return (
    <Suspense fallback={fallback(props.className)}>
      <LazyPick {...props} />
    </Suspense>
  );
}

export function MapReveal(props: ComponentProps<typeof LazyReveal>) {
  return (
    <Suspense fallback={fallback(props.className)}>
      <LazyReveal {...props} />
    </Suspense>
  );
}
