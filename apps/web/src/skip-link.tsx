import { cn } from './ui/cn';
import type { MouseEvent } from 'react';
import { shell } from './i18n/uk';

// Focus the screen's h1, not `main`: a click inside a focused container would
// restart Tab from its top. `href` stays for a link opened without the handler.
function skip(event: MouseEvent<HTMLAnchorElement>) {
  const main = document.getElementById('main');
  const target = main?.querySelector<HTMLElement>('h1') ?? main;
  if (!target) return;
  event.preventDefault();
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus();
}

/** The shell's first tabbable element, hidden until focused; the shell's `<main id="main">` is its target. */
export function SkipLink() {
  return (
    <a
      href="#main"
      onClick={skip}
      className={cn(
        'sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-2 focus-visible:left-2 focus-visible:z-50',
        'rounded-control bg-raised text-sm font-semibold text-ink shadow-float focus-visible:px-3 focus-visible:py-2',
        'motion-safe:focus-visible:animate-[fade-up_0.2s_var(--ease-out)_both]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
      )}
    >
      {SKIP_TEXT}
    </a>
  );
}

const SKIP_TEXT = shell.skip;
