import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { MAX_POINTS, UNSCORED, type Question } from '@hgmk/protocol';
import { Check, Ghost, KeyRound, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'wouter';
import { post, type PracticeQuiz } from '../api';
import { EscapeVerdict, HalloweenBackdrop, HalloweenIntro, halloweenResult, Keys } from '../arena/halloween';
import { MapReveal } from '../arena/lazy-map';
import { AnswerInput, CorrectAnswer, QuestionImage, type Draft } from '../arena/parts';
import { PlayerAvatar } from '../identity';
import { formatPoints } from '../lib/format';
import { ErrorNote, Loaded, PageHeader, useSession } from '../ui';
import { useApi } from '../lib/data';
import { practice as pr } from '../i18n/uk.pages';

/**
 * Solo run: no timer, one question at a time, checked on the server (`/check`),
 * so correct answers aren't in the browser until answered. The server
 * recomputes the total itself (`/finish`) and stores it in history.
 */
export function PracticePage({ id }: { id: string }) {
  const state = useApi<PracticeQuiz>(`/api/arena/practice/${id}`);
  // "Again" = a fresh run of the same component with clean state, no tab reload.
  const [attempt, setAttempt] = useState(0);
  return <Loaded state={state}>{(data) => <Run key={attempt} id={id} data={data} onRestart={() => setAttempt((a) => a + 1)} />}</Loaded>;
}

interface Checked {
  correct: boolean;
  accuracy: number | null;
  points: number;
  question: Question;
}

function Run({ id, data, onRestart }: { id: string; data: PracticeQuiz; onRestart: () => void }) {
  const { me } = useSession();
  const [index, setIndex] = useState(-1);
  const [answers, setAnswers] = useState<Draft[]>([]);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [total, setTotal] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [final, setFinal] = useState<{ points: number; max: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const q = index >= 0 ? data.questions[index] : undefined;
  const scoredCount = data.questions.filter((x) => !UNSCORED.has(x.type)).length;
  const hw = data.quiz.theme === 'halloween';

  const submit = async (a: Draft) => {
    setBusy(true);
    setError(null);
    try {
      const r = await post<Checked>(`/api/arena/practice/${id}/check`, { index, answer: a });
      setAnswers((prev) => {
        const next = [...prev];
        next[index] = a;
        return next;
      });
      setChecked(r);
      setTotal((t) => t + r.points);
      if (r.correct) setCorrect((c) => c + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : pr.error);
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    setChecked(null);
    if (index + 1 < data.questions.length) {
      setIndex(index + 1);
      return;
    }
    setBusy(true);
    try {
      setFinal(await post<{ points: number; max: number }>(`/api/arena/practice/${id}/finish`, { answers }));
    } catch (e) {
      setError(e instanceof Error ? e.message : pr.error);
    } finally {
      setBusy(false);
    }
  };

  if (final) {
    if (hw)
      return (
        <div className="theme-halloween relative isolate mx-auto grid min-h-[65dvh] w-full max-w-lg content-center gap-4 py-4">
          <HalloweenBackdrop />
          <div className="relative z-10 grid gap-4">
            <EscapeVerdict
              correct={correct}
              scored={scoredCount}
              avatar={me.player ? <PlayerAvatar color={me.player.color} avatar={me.player.avatar} size={84} /> : <Ghost className="size-16 text-accent" />}
            >
              <p className="text-ink-secondary">
                {pr.pointsOf(formatPoints(final.points), formatPoints(final.max), final.max ? Math.round((final.points / final.max) * 100) : 0)}
              </p>
              <div className="mt-2 flex gap-2">
                <Button onClick={onRestart}>{pr.again}</Button>
                <Button asChild variant="primary">
                  <Link href="/arena">{pr.toArena}</Link>
                </Button>
              </div>
            </EscapeVerdict>
          </div>
        </div>
      );
    return (
      <Card className="mx-auto grid w-full max-w-lg justify-items-center gap-3 text-center">
        <p className="text-sm text-ink-tertiary">{data.quiz.title}</p>
        <p className="text-5xl font-bold tabular-nums">{formatPoints(final.points)}</p>
        <p className="text-ink-secondary">
          {pr.ofMax(formatPoints(final.max), final.max ? Math.round((final.points / final.max) * 100) : 0)}
        </p>
        <div className="flex gap-2">
          <Button onClick={onRestart}>{pr.again}</Button>
          <Button asChild variant="primary">
            <Link href="/arena">{pr.toArena}</Link>
          </Button>
        </div>
      </Card>
    );
  }

  if (index < 0) {
    if (hw)
      return (
        <div className="theme-halloween relative isolate mx-auto grid min-h-[65dvh] w-full max-w-xl content-center gap-4 py-4">
          <HalloweenBackdrop />
          <Card className="hw-card relative z-10 grid justify-items-center gap-5 p-6 text-center">
            <HalloweenIntro scored={scoredCount} />
            <h1 className="hw-glow font-display text-3xl font-medium tracking-tight text-balance">{data.quiz.title}</h1>
            <p className="text-sm text-ink-secondary">
              {pr.spookyIntro(data.questions.length)}
            </p>
            <Button variant="primary" className="h-12 px-8 text-base shadow-[0_0_28px_-6px_rgb(255_122_26/0.8)]" onClick={() => setIndex(0)}>
              {pr.start}
            </Button>
          </Card>
        </div>
      );
    return (
      <>
        <PageHeader title={data.quiz.title} lead={data.quiz.description || undefined} />
        <Card className="grid justify-items-start gap-3">
          <p>
            {pr.intro(scoredCount, formatPoints(MAX_POINTS))}
          </p>
          <Button variant="primary" onClick={() => setIndex(0)}>
            {pr.start}
          </Button>
        </Card>
      </>
    );
  }

  return (
    <div className={cn('mx-auto grid w-full max-w-xl gap-4', hw && 'theme-halloween relative isolate min-h-[65dvh] content-center py-4')}>
      {hw && <HalloweenBackdrop />}
      <div className={cn('grid gap-4', hw && 'hw-card relative z-10 rounded-surface p-5')}>
        <div className="flex items-center gap-2.5 text-sm text-ink-tertiary">
          <span className="min-w-0 grow truncate">
            {pr.progress(data.quiz.title, index + 1, data.questions.length)}
          </span>
          {hw && <Keys correct={correct} scored={scoredCount} />}
          <span className="shrink-0 font-semibold text-ink tabular-nums">{formatPoints(total)}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${((index + (checked ? 1 : 0)) / data.questions.length) * 100}%` }} />
        </div>
        {q && (
          <>
            <h1 className="text-xl font-semibold text-balance">{q.text}</h1>
            <QuestionImage src={q.image} />
            {!checked ? (
              <AnswerInput key={index} q={q} onSubmit={submit} busy={busy} />
            ) : (
              <Feedback checked={checked} hw={hw} mine={answers[index]} />
            )}
            <ErrorNote error={error} />
            {checked && (
              <Button variant="primary" className="h-12" onClick={next} disabled={busy}>
                {index + 1 < data.questions.length ? pr.next : pr.summary}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Feedback({ checked, hw, mine }: { checked: Checked; hw: boolean; mine: Draft | undefined }) {
  const q = checked.question;
  const unscored = UNSCORED.has(q.type);
  const partial = !checked.correct && (checked.accuracy ?? 0) > 0;
  const spooky = hw && !unscored ? halloweenResult({ correct: checked.correct, late: false }) : null;
  return (
    <div className="grid gap-3">
      {spooky && !checked.correct && (
        <div className="hw-vignette pointer-events-none fixed inset-0 z-20 bg-[radial-gradient(75%_65%_at_50%_45%,transparent_40%,rgb(150_0_30/0.55))]" aria-hidden />
      )}
      <div
        className={cn(
          'flex items-center gap-3 rounded-surface p-4 text-white',
          unscored ? 'bg-accent' : checked.correct ? 'bg-answer-3' : partial ? 'bg-answer-2' : 'bg-answer-1',
          spooky && !checked.correct && 'hw-shake',
        )}
      >
        {!unscored && (spooky ? checked.correct ? <KeyRound className="size-7" /> : <Ghost className="size-7" /> : checked.correct ? <Check className="size-8" /> : partial ? null : <X className="size-8" />)}
        <div className="grid grow">
          <strong className="text-lg">
            {unscored ? pr.recorded : spooky ? spooky.title : checked.correct ? pr.correct : partial ? pr.almost(Math.round((checked.accuracy ?? 0) * 100)) : pr.wrong}
          </strong>
          {spooky?.note && <span className="text-sm text-white/80">{spooky.note}</span>}
        </div>
        {!unscored && <span className="text-lg font-bold">+{formatPoints(checked.points)}</span>}
      </div>
      {!unscored && (
        <p>
          <span className="text-ink-tertiary">{pr.rightAnswer}</span>
          <strong>
            <CorrectAnswer q={q} />
          </strong>
        </p>
      )}
      {q.type === 'map' && (
        <MapReveal
          points={[]}
          correct={q.correct}
          radiusKm={q.radiusKm}
          view={q.view}
          mine={mine && 'point' in mine ? mine.point : null}
          className="h-64"
        />
      )}
      {q.explanation && <p className="rounded-control bg-sunken px-3 py-2 text-ink-secondary">{q.explanation}</p>}
    </div>
  );
}
