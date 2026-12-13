import { cn } from '../ui/cn';
import { Tooltip } from '../ui/tooltip';
import { escaped, toEscape } from '@hgmk/protocol';
import { DoorOpen, Ghost, KeyRound } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { halloween as t } from '../i18n/uk.arena';

/**
 * Halloween 2026, "cursed manor". The `/play` quiz is the quest finale: half or
 * more correct escapes, the rest stay in the manor forever. Here: backdrop,
 * progress keys and the final verdict; palette is `.theme-halloween` in styles.css.
 */

const BATS = [
  { top: '14%', d: '19s', delay: '-3s', s: 1 },
  { top: '22%', d: '26s', delay: '-14s', s: 0.7 },
  { top: '9%', d: '33s', delay: '-22s', s: 0.55 },
  { top: '30%', d: '23s', delay: '-9s', s: 0.85 },
];

function Bat() {
  return (
    <svg width="34" height="16" viewBox="0 0 34 16" fill="#050307" aria-hidden>
      <path d="M17 5c-1 0-1.6.7-1.8 1.6L14.3 5c-1.6 1.7-4.8 2-7 1.2C5 5.4 2.6 3.5 0 4c2 1.4 3 3.6 3 6 1.6-.8 3.6-.6 5 .6 1.2-1 3-1.2 4.4-.4L17 15l4.6-4.8c1.4-.8 3.2-.6 4.4.4 1.4-1.2 3.4-1.4 5-.6 0-2.4 1-4.6 3-6-2.6-.5-5 1.4-7.3 2.2-2.2.8-5.4.5-7-1.2l-.9 1.6C18.6 5.7 18 5 17 5Z" />
    </svg>
  );
}

/** Full-screen night backdrop: moon, bats, manor with windows, fog, lightning. */
export function HalloweenBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden hw-sky" aria-hidden>
      <div className="hw-moon absolute top-[7%] right-[9%] size-24 rounded-full sm:size-32" />
      {BATS.map((b, i) => (
        <div
          key={i}
          className="hw-bat absolute left-0"
          style={{ top: b.top, ['--d' as string]: b.d, ['--delay' as string]: b.delay, ['--s' as string]: b.s }}
        >
          <Bat />
        </div>
      ))}
      <div className="absolute inset-x-0 bottom-0 h-[3.5vh] bg-[linear-gradient(180deg,transparent,#06040a_45%)]" />
      <Mansion />
      <div className="hw-fog absolute bottom-[-4%] left-0 h-[38%]" />
      <div className="hw-fog slow absolute bottom-[10%] left-0 h-[30%]" />
      <div className="hw-lightning absolute inset-0" />
    </div>
  );
}

/** Manor silhouette on a hill; windows light up out of sync. */
function Mansion() {
  const windows = [
    { x: 236, y: 186, d: '7s', delay: '0s' },
    { x: 268, y: 186, d: '9s', delay: '-4s' },
    { x: 330, y: 150, d: '11s', delay: '-2s' },
    { x: 404, y: 186, d: '8s', delay: '-6s' },
    { x: 436, y: 186, d: '10s', delay: '-1s' },
    { x: 334, y: 228, d: '6s', delay: '-3s' },
    { x: 178, y: 120, d: '12s', delay: '-7s' },
  ];
  return (
    <svg
      className="absolute bottom-0 left-1/2 h-[42vh] max-h-[420px] w-auto -translate-x-1/2 opacity-90"
      viewBox="0 0 680 320"
      preserveAspectRatio="xMidYMax meet"
    >
      <defs>
        <radialGradient id="hw-win" cx="50%" cy="50%" r="60%">
          <stop offset="0%" stopColor="#ffd27a" />
          <stop offset="100%" stopColor="#ff7a1a" />
        </radialGradient>
      </defs>
      <path d="M0 320V280C80 262 150 250 240 252S440 246 520 258 640 270 680 276V320Z" fill="#06040a" />
      <g fill="#08050d">
        {/* tower */}
        <path d="M160 260V110l-14 0 32-70 32 70h-14v150Z" />
        {/* body */}
        <path d="M210 262V170l-12 0 70-52 30 22v-30h18v44l40-30 70 52h-12v86Z" />
        <path d="M300 262V130l-14 0 54-60 54 60h-14v132Z" />
        {/* tree */}
        <path d="M560 262c2-30-4-60-14-84 10 6 18 14 22 24 2-14 0-30-8-44 12 10 18 24 18 40 6-10 16-16 28-18-12 10-20 24-22 40-2 14 0 28 4 42Z" />
        <path d="M100 262c0-24-6-40-16-54 10 4 16 10 20 18 0-12-4-22-10-30 10 6 16 16 16 28 4-6 10-10 18-12-8 8-12 18-12 30 0 8 0 14 2 20Z" />
      </g>
      {windows.map((w, i) => (
        <rect
          key={i}
          className="hw-window"
          x={w.x}
          y={w.y}
          width="14"
          height="20"
          rx="7"
          ry="7"
          fill="url(#hw-win)"
          style={{ ['--d' as string]: w.d, ['--delay' as string]: w.delay }}
        />
      ))}
      {/* door */}
      <path d="M328 262v-26a12 12 0 0 1 24 0v26Z" fill="#1a0d06" stroke="#ff8a2b" strokeOpacity=".35" />
    </svg>
  );
}

/** Exit keys: as many as correct answers needed; found ones glow. */
export function Keys({ correct, scored, large = false, className }: { correct: number; scored: number; large?: boolean; className?: string }) {
  const need = toEscape(scored);
  return (
    <Tooltip text={t.keys(Math.min(correct, need), need)}>
      <span className={cn('inline-flex items-center gap-1', className)} role="img" aria-label={t.keys(Math.min(correct, need), need)}>
        {Array.from({ length: need }, (_, i) => {
          const found = i < correct;
          return (
            <motion.span
              key={`${i}-${found}`}
              initial={found ? { scale: 0.2, rotate: -90, opacity: 0 } : false}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 16, delay: i * 0.08 + 0.1 }}
              className={cn(
                'grid place-items-center rounded-full border transition-colors',
                large ? 'size-8' : 'size-5 sm:size-6',
                found ? 'border-accent/50 bg-accent/20 text-accent shadow-[0_0_12px_rgb(255_140_46/0.55)]' : 'border-line bg-sunken/60 text-ink-muted',
              )}
            >
              <KeyRound className={large ? 'size-4' : 'size-3 sm:size-3.5'} />
            </motion.span>
          );
        })}
      </span>
    </Tooltip>
  );
}

/** Candle with a flickering flame, for the intro and the verdict. */
export function Candle({ lit = true, className }: { lit?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 48" className={cn('h-12 w-6', className)} aria-hidden>
      {lit && (
        <g className="hw-flame">
          <path d="M12 2c3 5 5 8 5 11a5 5 0 0 1-10 0c0-3 2-6 5-11Z" fill="#ffb347" />
          <path d="M12 7c1.6 3 2.6 4.6 2.6 6.2a2.6 2.6 0 0 1-5.2 0C9.4 11.6 10.4 10 12 7Z" fill="#fff2c4" />
        </g>
      )}
      <rect x="11.4" y="16" width="1.2" height="4" fill="#2a1a10" />
      <path d="M6 20h12v26H6Z" fill="#efe2c8" />
      <path d="M6 20h12v3c-2 0-2 4-4 4s-1-3-3-3-1 5-5 5Z" fill="#fff8e6" />
    </svg>
  );
}

export function HalloweenIntro({ scored }: { scored: number }) {
  return (
    <div className="grid justify-items-center gap-2.5 text-center">
      <div className="flex items-end gap-2.5">
        <Candle className="h-8 w-4" />
        <Candle className="h-11 w-5" />
        <Candle className="h-8 w-4" />
      </div>
      <p className="text-xs font-bold tracking-[0.18em] text-accent uppercase">{t.finale}</p>
      <p className="max-w-md text-sm leading-relaxed text-ink-secondary text-balance">
        {t.ruleBefore}
        <strong className="text-accent">{t.ruleCount(toEscape(scored), scored)}</strong>
        {t.ruleAfter}
      </p>
    </div>
  );
}

export function halloweenResult(r: { correct: boolean; late: boolean }): { title: string; note: string } {
  if (r.correct) return { title: t.rightKey, note: '' };
  if (r.late) return { title: t.late, note: '' };
  return { title: t.wrong, note: '' };
}

/** Full final verdict: escaped the manor (with a visual reward) or stayed. */
export function EscapeVerdict({ correct, scored, avatar, children }: { correct: number; scored: number; avatar: ReactNode; children?: ReactNode }) {
  const free = escaped(correct, scored);
  return (
    <div
      className={cn(
        'hw-card relative grid justify-items-center gap-4 overflow-hidden rounded-surface px-6 py-8 text-center',
        free && 'border-accent/45 shadow-[0_0_80px_-15px_rgb(255_140_46/0.5)]',
      )}
    >
      {free ? <DoorsOpening /> : <FogRising />}
      {free && <Sparks />}
      <div className="relative z-10 grid justify-items-center gap-3.5">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-extrabold tracking-[0.16em] uppercase',
            free
              ? 'border-accent/50 bg-accent/15 text-accent shadow-[0_0_20px_rgb(255_140_46/0.35)]'
              : 'border-[#9aa4ec]/30 bg-[#9aa4ec]/10 text-[#c9d2ff]',
          )}
        >
          {free ? (
            <>
              <DoorOpen className="size-3.5" />
              {t.escapedBadge}
            </>
          ) : (
            <>
              <Ghost className="size-3.5" />
              {t.stayedBadge}
            </>
          )}
        </span>
        <motion.div
          initial={{ scale: 0.65, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.25, type: 'spring', stiffness: 220, damping: 18 }}
          className={cn('relative', free ? 'rounded-full p-1.5 ring-2 ring-accent/60 shadow-[0_0_36px_rgb(255_140_46/0.55)]' : 'hw-ghost')}
        >
          {avatar}
        </motion.div>
        <motion.div
          initial={{ y: 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.45, duration: 0.45 }}
          className="grid justify-items-center gap-2"
        >
          {free ? (
            <>
              <h1 className="hw-glow font-display text-2xl font-semibold text-balance sm:text-3xl">{t.escapedTitle}</h1>
              <p className="max-w-sm text-sm text-ink-secondary text-balance">
                {t.escapedText(correct, scored)}
              </p>
            </>
          ) : (
            <>
              <h1 className="hw-text-flicker font-display text-2xl font-semibold text-balance text-[#dfe4ff] sm:text-3xl">
                {t.stayedTitle}
              </h1>
              <p className="max-w-sm text-sm text-ink-secondary text-balance">
                {t.stayedText(toEscape(scored), correct, scored)}
              </p>
            </>
          )}
          <Keys correct={correct} scored={scored} large className="mt-1.5" />
        </motion.div>
        {children}
      </div>
    </div>
  );
}

/** Golden reward sparks when the player escapes. */
function Sparks() {
  const pts = [
    { x: '14%', y: '22%', s: 6, d: 0.2 },
    { x: '84%', y: '18%', s: 7, d: 0.35 },
    { x: '22%', y: '72%', s: 5, d: 0.5 },
    { x: '78%', y: '68%', s: 6, d: 0.3 },
    { x: '50%', y: '12%', s: 8, d: 0.15 },
    { x: '10%', y: '48%', s: 5, d: 0.45 },
    { x: '90%', y: '44%', s: 5, d: 0.4 },
  ];
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {pts.map((p, i) => (
        <motion.span
          key={i}
          style={{ left: p.x, top: p.y, width: p.s, height: p.s }}
          className="absolute rounded-full bg-[#ffd27a] shadow-[0_0_12px_2px_#ff8c2e]"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: [0, 1.3, 0.9, 1.2], opacity: [0, 1, 0.65, 0.95], y: [0, -10, -4, -14] }}
          transition={{ delay: p.d, duration: 2.6, repeat: Infinity, repeatType: 'mirror' }}
        />
      ))}
    </div>
  );
}

/** Two door leaves part, warm light behind them. */
function DoorsOpening() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <motion.div
        className="absolute inset-0"
        style={{ background: 'radial-gradient(60% 70% at 50% 45%, rgb(255 200 120 / 0.55), rgb(255 120 40 / 0.12) 55%, transparent 80%)' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 0.55] }}
        transition={{ duration: 2.2, times: [0, 0.5, 1], delay: 0.3 }}
      />
      {(['left', 'right'] as const).map((side) => (
        <motion.div
          key={side}
          className={cn('absolute top-0 h-full w-1/2 border-[#3a2412] bg-[#1b0f08]', side === 'left' ? 'left-0 border-r-2' : 'right-0 border-l-2')}
          style={{ backgroundImage: 'repeating-linear-gradient(90deg, rgb(0 0 0 / 0.25) 0 2px, transparent 2px 38px)' }}
          initial={{ x: 0 }}
          animate={{ x: side === 'left' ? '-102%' : '102%' }}
          transition={{ delay: 0.35, duration: 1.2, ease: [0.65, 0, 0.35, 1] }}
        />
      ))}
    </div>
  );
}

/** Fog rises and swallows. */
function FogRising() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <motion.div
        className="absolute inset-x-0 bottom-0"
        style={{ background: 'linear-gradient(0deg, rgb(150 160 210 / 0.35), rgb(120 110 170 / 0.12) 60%, transparent)' }}
        initial={{ height: '0%' }}
        animate={{ height: '85%' }}
        transition={{ duration: 2.4, ease: 'easeOut' }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_40%,transparent,rgb(0_0_0/0.55))]" />
    </div>
  );
}
