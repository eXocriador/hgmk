import { startTransition, useEffect, useState } from 'react';
import { navigate, usePathname, type BrowserLocationHook } from 'wouter/use-browser-location';

/**
 * wouter's browser location, moved into state inside `startTransition`: a switch to a screen whose chunk is not in
 * yet keeps the old screen up until the new one can draw, instead of a Suspense fallback.
 */
export const useTransitionLocation: BrowserLocationHook = (options) => {
  const browser = usePathname(options);
  const [location, setLocation] = useState(browser);
  useEffect(() => {
    startTransition(() => setLocation(browser));
  }, [browser]);
  return [location, navigate];
};
