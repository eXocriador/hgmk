import { useSite } from './lib/site';
import { cn } from './ui/cn';

export function Logo({ className }: { className?: string }) {
  // A drop with a wave: hydrometeorology in one mark.
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn('size-6 text-accent', className)}>
      <path fill="currentColor" d="M12 2.5c-3.6 4.4-6.5 8-6.5 11.4a6.5 6.5 0 0 0 13 0C18.5 10.5 15.6 6.9 12 2.5Z" opacity=".25" />
      <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M7 15.2c1.4-1 2.6-1 4 0s2.6 1 4 0 1.7-.8 2-.6" />
      <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" d="M12 2.5c-3.6 4.4-6.5 8-6.5 11.4a6.5 6.5 0 0 0 13 0C18.5 10.5 15.6 6.9 12 2.5Z" />
    </svg>
  );
}

/** The site's name from its config, as text. */
export function SiteName() {
  return <>{useSite().name}</>;
}

/** Mark in a tile plus the wordmark's two lines from the site config. `onDeep` = on the dark band. */
export function Wordmark({ small, onDeep }: { small?: boolean; onDeep?: boolean }) {
  const [first, second] = useSite().wordmark;
  return (
    <span className="flex items-center gap-2.5">
      <span className={cn('grid place-items-center rounded-[0.6rem]', small ? 'size-7' : 'size-9', onDeep ? 'bg-white/12' : 'bg-accent')}>
        <Logo className={cn(small ? 'size-4.5' : 'size-5.5', onDeep ? 'text-signal' : 'text-on-accent')} />
      </span>
      <span className="grid leading-none">
        <span className={cn('font-display font-semibold tracking-tight', small ? 'text-sm' : 'text-[0.95rem]', onDeep ? 'text-deep-ink' : 'text-ink')}>{first}</span>
        {/* A space for the accessible name ("… student portal", not one glued word); a grid drops it from layout. */}
        {' '}
        {second && (
          <span className={cn('mt-1 text-[0.68rem] font-semibold tracking-[0.08em] uppercase', onDeep ? 'text-deep-ink-secondary' : 'text-ink-tertiary')}>{second}</span>
        )}
      </span>
    </span>
  );
}
