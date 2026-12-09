import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import type { LatLng, PublicQuestion, Question, RevealStats } from '@hgmk/protocol';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
import { MapPick, MapReveal } from './lazy-map';
import { parts as t } from '../i18n/uk.arena';

/**
 * Building blocks of both game screens. Answer colours are `--answer-N` roles
 * from styles.css, and each also has a SHAPE: on a projector in a badly lit hall
 * and for colour-blind players colour alone doesn't work.
 */

export const SHAPES = ['▲', '◆', '●', '■', '★', '⬟'];

export function answerStyle(i: number): string {
  return ['bg-answer-1', 'bg-answer-2', 'bg-answer-3', 'bg-answer-4', 'bg-answer-5', 'bg-answer-6'][i % 6]!;
}

export function Shape({ i, className }: { i: number; className?: string }) {
  return (
    <span aria-hidden className={cn('inline-grid size-8 shrink-0 place-items-center text-xl leading-none', className)}>
      {SHAPES[i % SHAPES.length]}
    </span>
  );
}

export function Timer({ left, total, size = 72 }: { left: number | null; total: number; size?: number }) {
  if (left === null) return null;
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const share = total > 0 ? left / total : 0;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }} aria-label={t.left(left)}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="6" className="stroke-line" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - share)}
          className={cn('transition-[stroke-dashoffset] duration-200', left <= 5 ? 'stroke-critical' : 'stroke-accent')}
        />
      </svg>
      <span className={cn('absolute text-2xl font-bold tabular-nums', left <= 5 && 'text-critical')}>{left}</span>
    </div>
  );
}

export function QuestionImage({ src, className }: { src: string | null | undefined; className?: string }) {
  if (!src) return null;
  return <img src={src} alt="" className={cn('mx-auto max-h-[40vh] rounded-surface object-contain', className)} />;
}


export type Draft = { choice: number[] } | { value: number } | { point: LatLng } | { order: number[] } | { text: string };

export function AnswerInput({ q, onSubmit, busy }: { q: PublicQuestion; onSubmit: (a: Draft) => void; busy: boolean }) {
  switch (q.type) {
    case 'single':
    case 'poll':
      return <ChoiceInput options={q.options} multi={false} onSubmit={onSubmit} busy={busy} />;
    case 'multi':
      return <ChoiceInput options={q.options} multi onSubmit={onSubmit} busy={busy} />;
    case 'number':
      return <NumberInput unit={q.unit} onSubmit={onSubmit} busy={busy} />;
    case 'map':
      return <MapInput view={q.view} onSubmit={onSubmit} busy={busy} />;
    case 'order':
      return <OrderInput items={q.items} onSubmit={onSubmit} busy={busy} />;
    case 'wordcloud':
      return <WordInput onSubmit={onSubmit} busy={busy} />;
  }
}

function ChoiceInput({ options, multi, onSubmit, busy }: { options: string[]; multi: boolean; onSubmit: (a: Draft) => void; busy: boolean }) {
  const [picked, setPicked] = useState<number[]>([]);
  return (
    <div className="grid gap-3">
      <div className="grid gap-2.5">
        {options.map((o, i) => {
          const on = picked.includes(i);
          return (
            <motion.button
              key={i}
              whileTap={{ scale: 0.985 }}
              disabled={busy}
              onClick={() => {
                if (!multi) onSubmit({ choice: [i] });
                else setPicked((p) => (on ? p.filter((x) => x !== i) : [...p, i]));
              }}
              className={cn(
                'flex min-h-16 items-center gap-3.5 rounded-surface border border-white/12 px-4 py-3.5 text-left text-base leading-snug font-semibold text-white shadow-raised transition hover:brightness-110 disabled:opacity-60 sm:text-lg',
                answerStyle(i),
                multi && on && 'ring-4 ring-ink ring-offset-2 ring-offset-page',
              )}
            >
              <Shape i={i} className="rounded-control bg-black/20" />
              <span className="grow">{o}</span>
              {multi && on && <Check className="size-6 shrink-0" />}
            </motion.button>
          );
        })}
      </div>
      {multi && (
        <Button variant="primary" className="h-12 text-base" disabled={busy || picked.length === 0} onClick={() => onSubmit({ choice: picked })}>
          {t.answerN(picked.length)}
        </Button>
      )}
    </div>
  );
}

function NumberInput({ unit, onSubmit, busy }: { unit: string | null; onSubmit: (a: Draft) => void; busy: boolean }) {
  const [text, setText] = useState('');
  const value = Number(text.replace(',', '.').replace(/\s/g, ''));
  const valid = text.trim() !== '' && Number.isFinite(value);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit({ value });
      }}
    >
      <label className="flex items-center gap-3 rounded-surface border border-line bg-sunken px-4">
        <input
          // A timed answer field: the round's only control.
          // oxlint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.estimate}
          className="h-16 min-w-0 grow bg-transparent text-3xl font-bold tabular-nums outline-none"
        />
        {unit && <span className="text-xl text-ink-secondary">{unit}</span>}
      </label>
      <Button type="submit" variant="primary" className="h-12 text-base" disabled={!valid || busy}>
        {t.answer}
      </Button>
    </form>
  );
}

function MapInput({ view, onSubmit, busy }: { view: { center: LatLng; zoom: number }; onSubmit: (a: Draft) => void; busy: boolean }) {
  const [point, setPoint] = useState<LatLng | null>(null);
  return (
    <div className="grid gap-3">
      <MapPick view={view} value={point} onPick={setPoint} className="h-[55vh] min-h-72" />
      <Button variant="primary" className="h-12 text-base" disabled={!point || busy} onClick={() => point && onSubmit({ point })}>
        {point ? t.answer : t.tapMap}
      </Button>
    </div>
  );
}

function OrderInput({ items, onSubmit, busy }: { items: { id: number; text: string }[]; onSubmit: (a: Draft) => void; busy: boolean }) {
  const [list, setList] = useState(items);
  const move = (i: number, d: -1 | 1) =>
    setList((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const next = [...l];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  return (
    <div className="grid gap-3">
      <ol className="grid gap-2">
        {list.map((item, i) => (
          <motion.li layout key={item.id} className="flex items-center gap-2 rounded-surface border border-line bg-raised px-3 py-2 shadow-raised">
            <span className="w-6 text-center font-bold text-ink-tertiary tabular-nums">{i + 1}</span>
            <span className="grow font-medium">{item.text}</span>
            <Button size="icon" variant="ghost" aria-label={t.up} disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp className="size-5" />
            </Button>
            <Button size="icon" variant="ghost" aria-label={t.down} disabled={i === list.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown className="size-5" />
            </Button>
          </motion.li>
        ))}
      </ol>
      <Button variant="primary" className="h-12 text-base" disabled={busy} onClick={() => onSubmit({ order: list.map((x) => x.id) })}>
        {t.answer}
      </Button>
    </div>
  );
}

function WordInput({ onSubmit, busy }: { onSubmit: (a: Draft) => void; busy: boolean }) {
  const [text, setText] = useState('');
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit({ text: text.trim() });
      }}
    >
      <input
        // A timed answer field: the round's only control.
        // oxlint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        maxLength={30}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t.words}
        className="h-16 rounded-surface border border-line bg-sunken px-4 text-2xl font-semibold outline-none focus-visible:outline-2 focus-visible:outline-focus"
      />
      <Button type="submit" variant="primary" className="h-12 text-base" disabled={!text.trim() || busy}>
        {t.send}
      </Button>
    </form>
  );
}


/** Correct answer in words, for the player screen and the archive. */
export function CorrectAnswer({ q }: { q: Question }): ReactNode {
  switch (q.type) {
    case 'single':
      return q.options[q.correct];
    case 'multi':
      return q.correct.map((c) => q.options[c]).join(' · ');
    case 'number':
      return `${q.correct.toLocaleString('uk-UA')}${q.unit ? ` ${q.unit}` : ''}`;
    case 'map':
      return t.mapMark;
    case 'order':
      return q.items.join(' → ');
    default:
      return null;
  }
}

export function RevealView({ stats, question, large = false }: { stats: RevealStats; question: Question; large?: boolean }) {
  switch (stats.kind) {
    case 'choice':
    case 'poll':
      return (
        <ChoiceBars
          options={'options' in question ? question.options : []}
          counts={stats.counts}
          correct={stats.kind === 'choice' ? stats.correct : []}
          large={large}
        />
      );
    case 'number':
      return <NumberSpread values={stats.values} correct={stats.correct} unit={stats.unit} />;
    case 'map':
      return (
        <MapReveal
          points={stats.points}
          correct={stats.correct}
          radiusKm={stats.radiusKm}
          view={question.type === 'map' ? question.view : { center: stats.correct, zoom: 7 }}
          className={large ? 'h-[50vh]' : 'h-72'}
        />
      );
    case 'order':
      return (
        <div className="grid gap-2">
          <ol className="grid gap-1.5">
            {stats.correct.map((t, i) => (
              <li key={i} className="flex items-center gap-3 rounded-control bg-ok/12 px-3 py-2 font-medium">
                <span className="w-6 text-center font-bold text-ok tabular-nums">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
          <p className="text-sm text-ink-secondary">{t.hallAccuracy(Math.round(stats.averageAccuracy * 100))}</p>
        </div>
      );
    case 'words':
      return <WordCloud words={stats.words} large={large} />;
  }
}

function ChoiceBars({ options, counts, correct, large }: { options: string[]; counts: number[]; correct: number[]; large: boolean }) {
  const max = Math.max(1, ...counts);
  const total = counts.reduce((s, c) => s + c, 0);
  return (
    <div className={cn('grid items-end gap-3', large ? 'h-[45vh]' : 'h-56')} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o, i) => {
        const right = correct.includes(i);
        const dim = correct.length > 0 && !right;
        return (
          <div key={i} className="grid h-full grid-rows-[1fr_auto] gap-2">
            <div className="flex flex-col justify-end">
              <span className="mb-1 text-center text-xl font-bold tabular-nums">
                {counts[i] ?? 0}
                {total > 0 && <span className="ml-1 text-sm font-normal text-ink-tertiary">{Math.round(((counts[i] ?? 0) / total) * 100)}%</span>}
              </span>
              <motion.div
                initial={{ height: 0 }}
                animate={{ height: `${((counts[i] ?? 0) / max) * 100}%` }}
                transition={{ duration: 0.6, delay: i * 0.08 }}
                className={cn('min-h-1 rounded-t-control', answerStyle(i), dim && 'opacity-35')}
              />
            </div>
            <div className={cn('flex items-start gap-1 text-sm font-medium', dim && 'text-ink-tertiary', large && 'text-base')}>
              <Shape i={i} className="size-5 text-sm" />
              <span className="line-clamp-3">{o}</span>
              {right && <Check className="size-5 shrink-0 text-ok" />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function NumberSpread({ values, correct, unit }: { values: number[]; correct: number; unit: string | null }) {
  const all = [...values, correct];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const span = hi - lo || Math.abs(correct) || 1;
  const pos = (v: number) => `${((v - lo + span * 0.05) / (span * 1.1)) * 100}%`;
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)]! : null;
  const fmt = (v: number) => `${v.toLocaleString('uk-UA')}${unit ? ` ${unit}` : ''}`;
  return (
    <div className="grid gap-4">
      <div className="relative h-24 rounded-surface bg-sunken">
        <div className="absolute inset-x-4 top-1/2 h-0.5 bg-line-strong" />
        {values.map((v, i) => (
          <motion.span
            key={i}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 0.75, y: 0 }}
            transition={{ delay: i * 0.02 }}
            className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
            style={{ left: pos(v) }}
          />
        ))}
        <span className="absolute top-2 bottom-2 w-1 -translate-x-1/2 rounded-full bg-ok" style={{ left: pos(correct) }} />
        <span className="absolute -bottom-6 -translate-x-1/2 text-sm font-bold whitespace-nowrap text-ok" style={{ left: pos(correct) }}>
          {fmt(correct)}
        </span>
      </div>
      <p className="mt-4 text-sm text-ink-secondary">
        {t.answers(values.length)}
        {median !== null && t.median(fmt(median))}
      </p>
    </div>
  );
}

function WordCloud({ words, large }: { words: { text: string; count: number }[]; large: boolean }) {
  const max = Math.max(1, ...words.map((w) => w.count));
  const shuffled = useMemo(() => [...words].sort((a, b) => (a.text.length * 7 + a.count) % 5 - ((b.text.length * 7 + b.count) % 5)), [words]);
  if (words.length === 0) return <p className="text-center text-ink-tertiary">{t.nobody}</p>;
  return (
    <div className={cn('flex flex-wrap items-center justify-center gap-x-5 gap-y-2 py-4', large ? 'min-h-[40vh]' : '')}>
      {shuffled.map((w, i) => (
        <motion.span
          key={w.text}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: i * 0.03 }}
          className={cn('font-bold leading-none', ['text-answer-1', 'text-answer-2', 'text-answer-3', 'text-answer-4', 'text-answer-5'][i % 5])}
          style={{ fontSize: `${(large ? 1.2 : 0.9) + (w.count / max) * (large ? 3.2 : 1.8)}rem` }}
        >
          {w.text}
        </motion.span>
      ))}
    </div>
  );
}
