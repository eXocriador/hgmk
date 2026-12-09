import { Loader2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from './button';
import { cn } from './cn';
import { Field, Input } from './field';

/** Every word the sign-in says; the app passes its locale's copy. */
export interface SignInStrings {
  loading: string;
  tokenLabel: string;
  tokenHint: string;
  submit: string;
  /** Refusals of the token form by the server's code; anything else gets `failed(code)`. */
  refusals: Record<string, string>;
  failed: (code: string) => string;
  withProvider: (label: string) => string;
}

/**
 * The sign-in as a page: a card in the middle of the product's ground over its own `backdrop`, the brand on top,
 * the heading, an optional notice, the door (or the `loading` placeholder), a footer.
 */
export function SignInScreen({
  backdrop,
  brand,
  title,
  lede,
  notice,
  loading,
  loadingLabel,
  footer,
  children,
}: {
  backdrop?: ReactNode;
  brand: ReactNode;
  title: ReactNode;
  lede?: ReactNode;
  notice?: { tone: 'error' | 'info'; text: ReactNode } | null | undefined;
  loading?: boolean;
  loadingLabel: string;
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden bg-page px-4 py-10 text-ink sm:py-16">
      {backdrop && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 text-ink/[0.07] [&>svg]:size-full">
          {backdrop}
        </div>
      )}
      <div className="w-full max-w-[25rem] rounded-surface border border-line bg-raised p-6 shadow-card sm:p-8">
        <div className="grid gap-7">
          <header className="-my-1 flex min-h-10 items-center gap-2.5 text-ink">{brand}</header>
          <div className="-mb-2 grid gap-2">
            <h1 className="text-2xl/tight font-semibold tracking-tight text-balance text-ink">{title}</h1>
            {lede && <p className="text-pretty text-ink-secondary">{lede}</p>}
          </div>
          {notice && (
            <p
              role={notice.tone === 'error' ? 'alert' : 'status'}
              className={cn('rounded-control px-3 py-2 text-sm', notice.tone === 'error' ? 'bg-critical/12 text-critical' : 'bg-accent/12 text-ink')}
            >
              {notice.text}
            </p>
          )}
          {loading ? (
            <div className="grid gap-2" aria-busy="true" aria-label={loadingLabel}>
              <div className="h-10 animate-pulse rounded-control bg-sunken motion-reduce:animate-none" />
              <div className="h-11 animate-pulse rounded-control bg-sunken motion-reduce:animate-none" />
            </div>
          ) : (
            children
          )}
          {footer && <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-4 text-sm text-ink-tertiary">{footer}</footer>}
        </div>
      </div>
    </main>
  );
}

/** The local admin's door: the token from the server's environment. Resolves `signIn` → `onSignedIn`. */
export function TokenForm({
  signIn,
  onSignedIn,
  strings,
}: {
  signIn: (token: string) => Promise<unknown>;
  onSignedIn: () => void | Promise<void>;
  strings: SignInStrings;
}) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const fieldError = code ? strings.refusals[code] : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = token.trim();
    if (!value || busy) return;
    setBusy(true);
    setCode(null);
    signIn(value).then(
      () => onSignedIn(),
      (reason: unknown) => {
        setCode(reason && typeof reason === 'object' && 'code' in reason && typeof reason.code === 'string' ? reason.code : 'network');
        setBusy(false);
      },
    );
  };

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      {/* The account name a password manager files the token under: there is one admin. */}
      <input type="text" name="username" autoComplete="username" value="admin" readOnly hidden />
      <Field label={strings.tokenLabel} hint={strings.tokenHint} error={fieldError}>
        {(control) => (
          <Input
            {...control}
            type="password"
            name="token"
            autoComplete="current-password"
            enterKeyHint="go"
            spellCheck={false}
            maxLength={1024}
            required
            value={token}
            onChange={(event) => {
              setToken(event.target.value);
              if (code) setCode(null);
            }}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" className="h-11 w-full" aria-busy={busy || undefined} disabled={busy || !token.trim()}>
        {busy && <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
        {strings.submit}
      </Button>
      {code && !fieldError && (
        <p className="rounded-control bg-critical/12 px-3 py-2 text-sm text-critical" role="alert">
          {strings.failed(code)}
        </p>
      )}
    </form>
  );
}

/**
 * One OpenID Connect provider: a link, since the server's start route builds the flow itself. Once pressed it spins
 * in place while the browser leaves.
 */
export function ProviderDoor({ href, label, strings, disabled }: { href: string; label: string; strings: SignInStrings; disabled?: boolean }) {
  const [leaving, setLeaving] = useState(false);
  const off = disabled || leaving;
  return (
    <div className="grid overflow-hidden rounded-control border border-line bg-raised shadow-raised">
      <a
        href={off ? undefined : href}
        aria-disabled={off || undefined}
        aria-busy={leaving || undefined}
        onClick={() => {
          if (!off) setLeaving(true);
        }}
        className={cn(
          'flex h-11 w-full items-center justify-center gap-2.5 px-3.5 text-sm font-medium text-ink select-none',
          'transition-[background-color,scale] duration-150 motion-reduce:transition-none',
          'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
          off ? 'cursor-not-allowed text-ink-tertiary' : 'cursor-pointer hover:bg-lift active:scale-[0.99]',
        )}
      >
        {leaving && <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
        <span className="truncate">{strings.withProvider(label)}</span>
      </a>
    </div>
  );
}
