import { cn } from '../ui/cn';
import { Tooltip } from '../ui/tooltip';
import { ArrowLeft, ChevronLeft, ChevronRight, Heart, Maximize, Music, Shuffle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import type { ShownValentine } from '../api';
import { PlayerAvatar } from '../identity';
import { valentines as v } from '../i18n/uk.valentines';
import { useApi } from '../lib/data';
import { hostOf, PRESS } from '../pages/ValentinesPage';

const t = v.show;
const EASE = [0.22, 1, 0.36, 1] as const;

/** Text size by length: a short line fills the hall, a long letter still fits one screen. */
function bodySize(n: number): string {
  if (n <= 60) return 'text-[clamp(2rem,5.2vw,5.5rem)] leading-[1.12]';
  if (n <= 180) return 'text-[clamp(1.6rem,3.6vw,3.6rem)] leading-[1.2]';
  if (n <= 420) return 'text-[clamp(1.3rem,2.6vw,2.6rem)] leading-[1.3]';
  return 'text-[clamp(1.1rem,1.9vw,1.9rem)] leading-[1.4]';
}

function shuffled<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * The box opened on the projector: one approved valentine at a time, readable from the back of a hall.
 * ← → or Space to move, S to shuffle, F for full screen. Media play with sound only on a key or click.
 */
export function ValentineShow() {
  const state = useApi<{ valentines: ShownValentine[] }>('/api/admin/valentines/show');
  const [order, setOrder] = useState<ShownValentine[] | null>(null);
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const list = useMemo(() => order ?? state.data?.valentines ?? [], [order, state.data]);
  const current = list[index];

  const go = useCallback(
    (step: number) => {
      setDir(step);
      setIndex((i) => Math.min(Math.max(i + step, 0), Math.max(list.length - 1, 0)));
    },
    [list.length],
  );
  const shuffle = useCallback(() => {
    if (!state.data) return;
    setDir(1);
    setOrder(shuffled(state.data.valentines));
    setIndex(0);
  }, [state.data]);
  const fullscreen = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, video, audio')) return;
      const k = e.key.toLowerCase();
      if (k === 'arrowright' || k === ' ' || k === 'pagedown') {
        e.preventDefault();
        go(1);
      } else if (k === 'arrowleft' || k === 'pageup') {
        e.preventDefault();
        go(-1);
      } else if (e.code === 'KeyS') shuffle();
      else if (e.code === 'KeyF') fullscreen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, shuffle]);

  return (
    <main className="valentine-stage relative grid min-h-dvh grid-rows-[auto_1fr_auto] overflow-hidden">
      <header className="flex items-center gap-2 px-5 py-4 text-stage-ink-secondary opacity-60 transition-opacity duration-200 hover:opacity-100 focus-within:opacity-100 sm:px-8">
        <Link href="/admin/valentines" className={cn('inline-flex h-10 items-center gap-1.5 rounded-control px-3 text-sm font-semibold hover:bg-rose/10 hover:text-stage-ink', PRESS)}>
          <ArrowLeft className="size-4" /> {t.exit}
        </Link>
        <span className="grow" />
        <span className="hidden text-sm sm:inline">{t.keys}</span>
        <StageButton label={t.shuffle} onClick={shuffle} disabled={list.length < 2}>
          <Shuffle className="size-5" />
        </StageButton>
        <StageButton label={t.fullscreen} onClick={fullscreen}>
          <Maximize className="size-5" />
        </StageButton>
      </header>

      <section className="grid min-h-0 place-items-center px-6 pb-4 sm:px-16">
        {state.data && list.length === 0 && (
          <div className="grid justify-items-center gap-4 text-center">
            <Heart className="size-10 text-rose" strokeWidth={1.5} />
            <p className="font-display text-2xl font-medium">{t.empty}</p>
          </div>
        )}
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          {current && (
            <motion.article
              key={current.id}
              custom={dir}
              variants={{
                enter: (d: number) => ({ opacity: 0, x: d * 60, rotate: d * 1.5 }),
                center: { opacity: 1, x: 0, rotate: 0, transition: { duration: 0.38, ease: EASE } },
                exit: (d: number) => ({ opacity: 0, x: d * -60, rotate: d * -1.5, transition: { duration: 0.22, ease: 'easeIn' } }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              className="grid w-full max-w-6xl justify-items-center gap-[clamp(1rem,3vh,2.5rem)] text-center"
            >
              <Valentine item={current} />
            </motion.article>
          )}
        </AnimatePresence>
      </section>

      <footer className="flex items-center justify-center gap-6 px-5 pt-2 pb-6">
        <StageButton label={t.prev} onClick={() => go(-1)} disabled={index === 0} big>
          <ChevronLeft className="size-7" />
        </StageButton>
        <span className="min-w-24 text-center font-display text-lg font-medium text-stage-ink-secondary tabular-nums" aria-live="polite">
          {list.length > 0 && t.of(index + 1, list.length)}
        </span>
        <StageButton label={t.next} onClick={() => go(1)} disabled={index >= list.length - 1} big>
          <ChevronRight className="size-7" />
        </StageButton>
      </footer>
    </main>
  );
}

function Valentine({ item }: { item: ShownValentine }) {
  const media = item.media;
  const hasMedia = Boolean(media && media.kind !== 'audio');
  return (
    <>
      <div className="grid justify-items-center gap-1">
        <span className="text-[clamp(1rem,1.6vw,1.6rem)] font-semibold text-rose">{item.to ? t.to : t.toAll}</span>
        {item.to && (
          <h1 className="max-w-full font-display text-[clamp(2.4rem,6.5vw,7rem)] leading-[1.02] font-medium tracking-tight text-balance [overflow-wrap:anywhere]">
            {item.to}
          </h1>
        )}
      </div>

      {media?.kind === 'image' && (
        <img src={media.url} alt="" className="max-h-[48vh] max-w-full rounded-[1.25rem] object-contain shadow-[0_24px_60px_-24px_rgb(0_0_0/0.45)]" />
      )}
      {media?.kind === 'video' && (
        <video key={media.url} src={media.url} controls autoPlay playsInline className="max-h-[52vh] max-w-full rounded-[1.25rem] bg-black shadow-[0_24px_60px_-24px_rgb(0_0_0/0.45)]" />
      )}
      {media?.kind === 'audio' && (
        <div className="flex w-full max-w-2xl items-center gap-4 rounded-full border border-rose-line bg-rose-soft py-2 pr-4 pl-2">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-rose text-on-rose">
            <Music className="size-5" />
          </span>
          <audio key={media.url} src={media.url} controls autoPlay className="h-10 grow" />
        </div>
      )}

      {item.body && <p className={cn('valentine-text max-w-[34ch] text-pretty', hasMedia ? 'text-[clamp(1.2rem,2.2vw,2.2rem)] leading-[1.3]' : bodySize(item.body.length))}>{item.body}</p>}

      {item.link && (
        <a href={item.link} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-2 text-[clamp(1rem,1.5vw,1.5rem)] font-semibold text-rose hover:text-rose-bright">
          <Music className="size-[1.1em]" /> {hostOf(item.link)}
        </a>
      )}

      <p className="flex items-center gap-3 text-[clamp(1rem,1.7vw,1.7rem)] text-stage-ink-secondary">
        {item.from ? (
          <>
            <PlayerAvatar color={item.from.color} avatar={item.from.avatar} size={40} /> {item.from.name}
          </>
        ) : (
          <>
            <Heart className="size-[1.1em] text-rose" fill="currentColor" /> {t.anonymous}
          </>
        )}
      </p>
    </>
  );
}

function StageButton({ label, onClick, disabled, big, children }: { label: string; onClick: () => void; disabled?: boolean; big?: boolean; children: ReactNode }) {
  return (
    <Tooltip text={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        disabled={disabled}
        className={cn(
          'grid place-items-center rounded-full text-stage-ink hover:bg-rose/12 disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          big ? 'size-14 border border-rose-line' : 'size-10',
          PRESS,
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}
