import { cn } from './ui/cn';
import { ArrowRight, type LucideIcon } from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { ApiError, type Me } from './api';
import { formatDayNumber, formatMonthShort, formatWeekday } from './lib/format';
import { common } from './i18n/uk';

/** Who is on the page; App fills it after `/api/me`. */
export const SessionContext = createContext<{ me: Me; reload: () => Promise<void> } | null>(null);

export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error('SessionContext missing');
  return s;
}

export const isAdmin = (me: Me) => me.admin;

/** Button action: busy, error; returns `true` on success. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : common.error);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, act, setError };
}

export function PageHeader({ title, lead, actions, eyebrow }: { title: ReactNode; lead?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <div className="grid min-w-0 grow basis-80 gap-2">
        {eyebrow && <p className="text-xs font-bold tracking-[0.14em] text-accent uppercase">{eyebrow}</p>}
        <h1 className="font-display text-[1.7rem] leading-[1.15] font-medium tracking-tight text-balance sm:text-4xl">{title}</h1>
        {lead && <p className="max-w-2xl text-pretty text-ink-secondary sm:text-lg">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ title, actions, children, className }: { title: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('grid min-w-0 content-start gap-4', className)}>
      <div className="flex items-baseline gap-3 border-b border-line pb-2">
        <h2 className="grow font-display text-lg font-medium tracking-tight">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** "All ->" link in a section header. */
export function MoreLink({ href, children = common.all }: { href: string; children?: ReactNode }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-1 text-sm font-semibold text-accent hover:text-accent-bright">
      {children}
      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

/**
 * Skeleton. Appears only after 250 ms so a fast response doesn't flash grey
 * bars. `rows` = rows to draw, `className` = their height.
 */
export function Loading({ rows = 3, className = 'h-16' }: { rows?: number; className?: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShown(true), 250);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className={cn('grid gap-3 transition-opacity duration-300', shown ? 'opacity-100' : 'opacity-0')} aria-busy="true" aria-label={common.loading}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={cn('skeleton rounded-surface', className)} />
      ))}
    </div>
  );
}

/** Skeleton for the card grid (quizzes). */
export function SkeletonGrid({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton h-44 rounded-surface" />
      ))}
    </div>
  );
}

export function ErrorNote({ error, className }: { error: string | null; className?: string }) {
  if (!error) return null;
  return (
    <p role="alert" className={cn('rounded-control bg-critical/10 px-3 py-2 text-sm text-critical', className)}>
      {error}
    </p>
  );
}

/** Empty state: quiet, no dashed border, with a hint of what will appear. */
export function Empty({ children, icon: Icon, className }: { children: ReactNode; icon?: LucideIcon; className?: string }) {
  return (
    <div className={cn('grid justify-items-center gap-2 rounded-surface bg-sunken/70 px-5 py-8 text-center text-sm text-pretty text-ink-tertiary', className)}>
      {Icon && <Icon className="size-5 text-ink-muted" strokeWidth={1.75} />}
      <p className="max-w-sm">{children}</p>
    </div>
  );
}

/** Segmented switch: page tabs, filters. The selection pill slides, not jumps. */
export function Segmented<T extends string | boolean>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, ReactNode])[]; className?: string }) {
  const id = useId();
  return (
    <LayoutGroup id={id}>
      <div role="tablist" className={cn('inline-flex max-w-full justify-self-start gap-1 overflow-x-auto rounded-[0.7rem] bg-sunken p-1 [scrollbar-width:none]', className)}>
        {options.map(([v, label]) => (
          <button
            key={String(v)}
            role="tab"
            aria-selected={value === v}
            onClick={() => onChange(v)}
            className={cn(
              'relative shrink-0 rounded-control px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors duration-200',
              value === v ? 'text-ink' : 'text-ink-tertiary hover:text-ink',
            )}
          >
            {value === v && (
              <motion.span
                layoutId="segmented-pill"
                transition={{ type: 'spring', stiffness: 500, damping: 40, mass: 0.8 }}
                className="absolute inset-0 rounded-control bg-raised shadow-raised"
              />
            )}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>
    </LayoutGroup>
  );
}

/** Tab content: on switch the old fades out, the new fades in, no downward height jump. */
export function TabPanel({ id, children }: { id: string; children: ReactNode }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } }}
        exit={{ opacity: 0, transition: { duration: 0.12 } }}
        className="grid min-w-0 content-start gap-6"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/** Date block: big day number, small month and weekday. */
export function DateBlock({ iso, className }: { iso: string; className?: string }) {
  return (
    <div className={cn('grid w-14 shrink-0 justify-items-center rounded-control border border-line bg-raised py-1.5 leading-none', className)}>
      <span className="text-[0.65rem] font-bold tracking-wider text-accent uppercase">{formatMonthShort(iso)}</span>
      <span className="mt-1 font-display text-xl font-medium">{formatDayNumber(iso)}</span>
      <span className="mt-1 text-[0.65rem] text-ink-tertiary">{formatWeekday(iso)}</span>
    </div>
  );
}

/**
 * Standard `useApi` rendering: error, skeleton or content. Content fades in;
 * a background refresh doesn't hide it.
 */
export function Loaded<T>({ state, children, skeleton }: { state: { data: T | null; error: string | null }; children: (data: T) => ReactNode; skeleton?: ReactNode }) {
  if (state.data === null) {
    if (state.error) return <ErrorNote error={state.error} />;
    return <>{skeleton ?? <Loading />}</>;
  }
  return <div className="fade-in contents">{children(state.data)}</div>;
}

export const textareaClass =
  'w-full min-w-0 rounded-control border border-line bg-sunken px-3 py-2 text-sm text-ink placeholder:text-ink-tertiary focus-visible:outline-2 focus-visible:outline-focus';

export const selectClass =
  'h-10 w-full min-w-0 rounded-control border border-line bg-sunken px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus';
