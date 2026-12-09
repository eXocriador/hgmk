import { Component, type ErrorInfo, type ReactNode } from 'react';
import { shell } from './i18n/uk';

// A plain button on purpose: the shared ui parts would pull more code into the entry chunk.

// What browsers say when a lazy chunk is gone: a tab opened before a deploy asks for a hash the server no longer has.
const STALE = /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError/i;
const RELOADED = 'hgmk:stale-reload';

export function isStaleChunk(error: unknown): boolean {
  return error instanceof Error && (error.name === 'ChunkLoadError' || STALE.test(error.message));
}

/** Reloads to the fresh build, at most once a minute, so a chunk that is really missing shows the error instead of looping. */
function reloadOnce(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) < 60_000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** Called once in `main.tsx`, before the first render: Vite's failed preload of a stale chunk reloads to the new version. */
export function reloadOnStaleChunks() {
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadOnce()) event.preventDefault();
  });
}

interface State {
  error: unknown;
  /** A stale chunk whose reload is on its way: nothing is drawn meanwhile. */
  reloading: boolean;
}

/** Around the root: a render throw or a stale lazy chunk shows a way back instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null, reloading: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error, reloading: isStaleChunk(error) };
  }

  override componentDidCatch(_error: unknown, _info: ErrorInfo) {
    if (this.state.reloading && !reloadOnce()) this.setState({ reloading: false });
  }

  override render() {
    const { error, reloading } = this.state;
    if (error === null) return this.props.children;
    if (reloading) return null;
    return (
      <main role="alert" className="mx-auto grid min-h-dvh w-full max-w-md content-center justify-items-start gap-4 px-4">
        <h1 className="font-display text-xl font-medium tracking-tight text-balance">
          {isStaleChunk(error) ? STALE_TEXT : FAILED_TEXT}
        </h1>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-bright focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {RELOAD_TEXT}
        </button>
      </main>
    );
  }
}

const STALE_TEXT = shell.stale;
const FAILED_TEXT = shell.failed;
const RELOAD_TEXT = shell.reload;
