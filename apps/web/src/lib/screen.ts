import { createElement, use, type ComponentType } from 'react';

// Lazy screens that can be preloaded; each screen sets its own title.

export type LazyScreen<P> = ComponentType<P> & { preload(): Promise<unknown> };

/**
 * A screen in its own chunk. `preload()` starts the fetch: call it with the first screen's data before the first
 * render, and for neighbours once the first screen is drawn. A loaded screen renders at once; an unloaded one
 * suspends, so switch screens inside `startTransition` and the old one stays up until the new one is ready.
 * Not `React.lazy`: that suspends once even when its chunk is already in, which shows a blank frame.
 */
export function lazyScreen<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): LazyScreen<P> {
  let loaded: ComponentType<P> | undefined;
  let pending: Promise<ComponentType<P>> | undefined;
  let failed = false;
  // Only an explicit preload() fetches again after a failure. A render keeps the rejected promise, so `use()` throws
  // to the error boundary instead of suspending on a new fetch each retry (an endless loop on a blank page).
  const preload = () => {
    if (!pending || failed) {
      failed = false;
      pending = load().then((module) => (loaded = module.default));
      pending.catch(() => {
        failed = true;
      });
    }
    return pending;
  };
  function Screen(props: P) {
    return createElement(loaded ?? use(pending ?? preload()), props);
  }
  return Object.assign(Screen, { preload });
}
