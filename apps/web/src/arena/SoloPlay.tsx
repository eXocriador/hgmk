import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { escaped, randomLook, UNSCORED, type Look, type PublicQuestion, type Question, type QuizTheme } from '@hgmk/protocol';
import { ArrowRight, Check, DoorOpen, Ghost, KeyRound, Pencil, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { get, post, put, type Me, type Player } from '../api';
import { SiteName, Wordmark } from '../brand';
import { common as c, solo as t } from '../i18n/uk.arena';
import { LookEditor, PlayerAvatar } from '../identity';
import { useCountdown } from '../lib/arena';
import { formatPoints, plural } from '../lib/format';
import { playerToken, setPlayerToken } from '../lib/player';
import { EscapeVerdict, HalloweenBackdrop, HalloweenIntro, halloweenResult, Keys } from './halloween';
import { AnswerInput, CorrectAnswer, QuestionImage, Timer, type Draft } from './parts';

/**
 * `/play` without PIN, the event's solo quiz: scan QR -> "Start" -> 8 questions
 * at own pace -> place in the live leaderboard. One attempt per player:
 * reopening shows the final. No host, no lobby.
 */

interface PlayInfo {
  event: { title: string; theme: QuizTheme | null; count: number; scored: number; opensAt: string; open: boolean } | null;
  run: { current: number; points: number; correct: number; finished: boolean } | null;
  serverNow: number;
}

interface Asked {
  done: false;
  index: number;
  total: number;
  question: PublicQuestion;
  deadline: number;
  serverNow: number;
  points: number;
}

interface Answered {
  accuracy: number | null;
  points: number;
  correct: boolean;
  late: boolean;
  question: Question;
  total: number;
  finished: boolean;
}

export interface Board {
  event: { title: string; theme: QuizTheme | null; count: number; scored: number } | null;
  people: { name: string; color: string; avatar: string; points: number; correct: number; current: number; finished: boolean; place: number; me: boolean }[];
  total: number;
}

type Stage = { kind: 'loading' } | { kind: 'intro' } | { kind: 'question'; q: Asked } | { kind: 'result'; r: Answered; index: number; count: number } | { kind: 'final' };

export function SoloPlay({ info, onNoEvent }: { info: PlayInfo; onNoEvent: () => void }) {
  const [me, setMe] = useState<Player | null | undefined>(undefined);
  const [stage, setStage] = useState<Stage>({ kind: 'loading' });
  const [error, setError] = useState<string | null>(null);
  const [points, setPoints] = useState(info.run?.points ?? 0);
  const [correct, setCorrect] = useState(info.run?.correct ?? 0);

  const ask = useCallback(async () => {
    setError(null);
    try {
      const r = await post<Asked | { done: true }>('/api/play/question', {});
      if (r.done) setStage({ kind: 'final' });
      else {
        setPoints(r.points);
        setStage({ kind: 'question', q: r });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : c.error);
    }
  }, []);

  useEffect(() => {
    if (!info.event) return onNoEvent();
    if (!playerToken()) {
      setMe(null);
      setStage({ kind: 'intro' });
      return;
    }
    void get<Me>('/api/me').then(
      (m) => {
        if (!m.player) setPlayerToken(null);
        setMe(m.player);
        if (info.run?.finished) setStage({ kind: 'final' });
        else if (info.run) void ask();
        else setStage({ kind: 'intro' });
      },
      () => setStage({ kind: 'intro' }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const answer = useCallback(async (q: Asked, a: Draft | null) => {
    setError(null);
    try {
      const r = await post<Answered>('/api/play/answer', { index: q.index, answer: a });
      setPoints(r.total);
      if (r.correct) setCorrect((c) => c + 1);
      setStage({ kind: 'result', r, index: q.index, count: q.total });
    } catch (e) {
      // Question already counted (double tap, second tab): just move on.
      if (e instanceof Error && c.stale.test(e.message)) void ask();
      else setError(e instanceof Error ? e.message : c.error);
    }
  }, [ask]);

  const e = info.event!;
  const hw = e.theme === 'halloween';
  return (
    <div className={cn('relative isolate grid min-h-dvh grid-cols-1 grid-rows-[auto_1fr] bg-page', hw && 'theme-halloween')}>
      {hw && <HalloweenBackdrop />}
      <header className="relative z-10 flex h-14 items-center gap-2.5 border-b border-line bg-page/85 px-4 text-sm backdrop-blur-md">
        <Link href="/" className="shrink-0" aria-label={c.toHome}>
          <Wordmark small />
        </Link>
        <span className="min-w-0 truncate border-l border-line pl-3 font-semibold text-ink-secondary">{e.title}</span>
        <span className="grow" />
        {me && (
          <span className="flex shrink-0 items-center gap-2">
            {hw && stage.kind !== 'intro' && <Keys correct={correct} scored={e.scored} />}
            {stage.kind !== 'intro' && (
              <span className="rounded-full bg-accent/12 px-2.5 py-1 font-display text-sm font-medium text-accent tabular-nums">{formatPoints(points)}</span>
            )}
            <PlayerAvatar color={me.color} avatar={me.avatar} size={32} />
          </span>
        )}
      </header>
      <main
        className={cn(
          'relative z-10 mx-auto grid w-full max-w-xl gap-4 px-4 py-6 sm:px-6',
          stage.kind === 'final' ? 'content-start sm:py-10' : 'content-center pb-[12vh]',
        )}
      >
        {error && (
          <Card className="grid gap-3 text-center">
            <p className="text-critical">{error}</p>
            <Button variant="primary" onClick={() => void (stage.kind === 'question' ? answer(stage.q, null) : ask())}>
              {t.retry}
            </Button>
          </Card>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={stage.kind === 'question' ? `q${stage.q.index}` : stage.kind === 'result' ? `r${stage.index}` : stage.kind}
            initial={hw ? { opacity: 0, y: 14, filter: 'blur(6px)' } : { opacity: 0, y: 8 }}
            animate={hw ? { opacity: 1, y: 0, filter: 'blur(0px)' } : { opacity: 1, y: 0 }}
            exit={hw ? { opacity: 0, filter: 'blur(4px)' } : { opacity: 0 }}
            {...(hw ? { transition: { duration: 0.45 } } : {})}
            className="grid gap-4"
          >
            {stage.kind === 'intro' && (
              <Intro
                info={info}
                me={me ?? null}
                onStart={async (player) => {
                  setMe(player);
                  await ask();
                }}
              />
            )}
            {stage.kind === 'question' && <QuestionView q={stage.q} hw={hw} onAnswer={(a) => void answer(stage.q, a)} />}
            {stage.kind === 'result' && (
              <ResultView r={stage.r} hw={hw} index={stage.index} count={stage.count} onNext={() => (stage.r.finished ? setStage({ kind: 'final' }) : void ask())} />
            )}
            {stage.kind === 'final' && me && <Final me={me} hw={hw} onMe={setMe} />}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

function Intro({ info, me, onStart }: { info: PlayInfo; me: Player | null; onStart: (p: Player) => Promise<void> }) {
  const [look, setLook] = useState<Look>(() => (me ? { name: me.name, color: me.color, avatar: me.avatar } : randomLook()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const e = info.event!;
  const hw = e.theme === 'halloween';
  const [open, setOpen] = useState(e.open);
  const opensAt = new Date(e.opensAt).getTime();
  // Before opening, wait on the server clock; no page reload needed.
  useEffect(() => {
    if (open) return;
    const offset = info.serverNow - Date.now();
    const t = setInterval(() => {
      if (Date.now() + offset >= opensAt) setOpen(true);
    }, 1000);
    return () => clearInterval(t);
  }, [open, opensAt, info.serverNow]);

  return (
    <Card className={cn('grid gap-5 shadow-float', hw && 'hw-card')}>
      {hw && <HalloweenIntro scored={e.scored} />}
      <div className="grid gap-1 text-center">
        {!hw && <p className="text-xs font-bold tracking-[0.14em] text-accent uppercase">{t.quiz}</p>}
        <h1 className={cn('font-display text-2xl font-medium tracking-tight text-balance', hw && 'hw-glow text-3xl')}>{e.title}</h1>
        <p className="text-sm text-ink-secondary">
          {t.rules(e.count, plural(e.count, ...t.questionForms))}
        </p>
      </div>
      <form
        className="grid gap-5"
        onSubmit={async (ev) => {
          ev.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const body = { ...look, name: look.name.trim() };
            let player: Player;
            if (me) {
              const changed = body.name !== me.name || body.color !== me.color || body.avatar !== me.avatar;
              player = changed ? (await put<{ player: Player }>('/api/me', body)).player : me;
            } else {
              const r = await post<{ token: string; player: Player }>('/api/players', body);
              setPlayerToken(r.token);
              player = r.player;
            }
            await onStart(player);
          } catch (err) {
            setError(err instanceof Error ? err.message : c.error);
            setBusy(false);
          }
        }}
      >
        <LookEditor value={look} onChange={setLook} compact />
        {error && <p className="text-center text-sm text-critical">{error}</p>}
        <button
          type="submit"
          disabled={!open || busy || look.name.trim().length < 2}
          className={cn(
            'h-14 rounded-control bg-signal text-lg font-bold text-on-signal transition hover:brightness-105 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45',
            hw && 'shadow-[0_0_32px_-6px_rgb(255_122_26/0.8)]',
          )}
        >
          {open ? (hw ? t.enterManor : t.start) : t.opensAt(new Date(opensAt).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }))}
        </button>
        <p className="-mt-2 text-center text-xs text-ink-tertiary">{t.oneTry}</p>
      </form>
    </Card>
  );
}

function QuestionView({ q, hw, onAnswer }: { q: Asked; hw: boolean; onAnswer: (a: Draft | null) => void }) {
  const left = useCountdown(q.deadline, q.serverNow);
  const [sent, setSent] = useState(false);
  const send = (a: Draft | null) => {
    if (sent) return;
    setSent(true);
    onAnswer(a);
  };
  useEffect(() => {
    if (left === 0) send(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);
  return (
    <div className={cn('grid gap-4', hw && 'hw-card rounded-surface p-5')}>
      <div className="flex items-center gap-3">
        <div className="grid grow gap-1">
          <span className="text-sm text-ink-tertiary">
            {c.questionOf(q.index + 1, q.total)}
          </span>
          <h1 className={cn('text-xl font-semibold text-balance', hw && 'text-ink')}>{q.question.text}</h1>
        </div>
        <Timer left={left} total={q.question.time} size={60} />
      </div>
      <QuestionImage src={q.question.image} className="max-h-[25vh]" />
      <AnswerInput q={q.question} onSubmit={(a) => send(a)} busy={sent} />
    </div>
  );
}

function ResultView({ r, hw, index, count, onNext }: { r: Answered; hw: boolean; index: number; count: number; onNext: () => void }) {
  const q = r.question;
  const unscored = UNSCORED.has(q.type);
  const partial = !r.correct && (r.accuracy ?? 0) > 0;
  const spooky = hw && !unscored ? halloweenResult(r) : null;
  return (
    <div className="grid gap-4">
      {spooky && !r.correct && (
        <div className="hw-vignette pointer-events-none fixed inset-0 z-20 bg-[radial-gradient(75%_65%_at_50%_45%,transparent_40%,rgb(150_0_30/0.55))]" aria-hidden />
      )}
      <motion.div
        initial={spooky && r.correct ? { scale: 0.85, boxShadow: '0 0 0 0 rgb(255 160 60 / 0)' } : { scale: 0.9 }}
        animate={spooky && r.correct ? { scale: 1, boxShadow: ['0 0 0 0 rgb(255 160 60 / 0)', '0 0 70px 12px rgb(255 160 60 / 0.55)', '0 0 30px 0 rgb(255 160 60 / 0.25)'] } : { scale: 1 }}
        {...(spooky && r.correct ? { transition: { duration: 1.1 } } : {})}
        className={cn(
          'grid justify-items-center gap-2 rounded-surface p-6 text-center text-white shadow-float',
          unscored ? 'bg-accent' : r.correct ? 'bg-answer-3' : partial ? 'bg-answer-2' : 'bg-answer-1',
          spooky && !r.correct && 'hw-shake',
        )}
      >
        {unscored ? (
          <h1 className="text-2xl font-bold">{c.thanks}</h1>
        ) : spooky ? (
          <>
            {r.correct ? <KeyIcon /> : <Ghost className="size-11" />}
            <h1 className="text-2xl font-bold sm:text-3xl">{spooky.title}</h1>
            {spooky.note && <p className="text-white/80">{spooky.note}</p>}
            <p className="text-xl font-semibold">+{formatPoints(r.points)}</p>
          </>
        ) : (
          <>
            {r.correct ? <Check className="size-12" /> : partial ? null : <X className="size-12" />}
            <h1 className="text-3xl font-bold">{r.correct ? c.right : r.late ? c.late : partial ? c.almost(Math.round((r.accuracy ?? 0) * 100)) : c.notThisTime}</h1>
            <p className="text-xl font-semibold">+{formatPoints(r.points)}</p>
          </>
        )}
      </motion.div>
      {!unscored && (
        <Card variant="sunken" padding="md" className="text-center">
          <p className="text-sm text-ink-tertiary">{c.correctAnswer}</p>
          <p className="font-semibold">
            <CorrectAnswer q={q} />
          </p>
          {q.explanation && <p className="mt-2 text-sm text-ink-secondary">{q.explanation}</p>}
        </Card>
      )}
      <Button variant="primary" className="h-14 text-lg" onClick={onNext}>
        {r.finished ? t.summary : t.next(index + 2, count)} <ArrowRight className="size-5" />
      </Button>
    </div>
  );
}

/** Final: own place and the live leaderboard of everyone (updates while others finish). */
function Final({ me, hw, onMe }: { me: Player; hw: boolean; onMe: (p: Player) => void }) {
  const board = useBoard();
  const [editing, setEditing] = useState(false);
  const mine = board?.people.find((p) => p.me);
  if (hw)
    return (
      <div className="grid gap-4">
        {mine && board?.event ? (
          <EscapeVerdict correct={mine.correct} scored={board.event.scored} avatar={<PlayerAvatar color={me.color} avatar={me.avatar} size={84} />}>
            <p className="font-semibold">{me.name}</p>
            <p className="text-ink-secondary">
              {t.placeOf(mine.place, board.total, formatPoints(mine.points))}
            </p>
            {!editing && (
              <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
                <Pencil className="size-3.5" /> {t.rename}
              </button>
            )}
            {editing && <NameEdit me={me} onDone={(p) => { onMe(p); setEditing(false); }} />}
          </EscapeVerdict>
        ) : (
          <div className="skeleton h-72 rounded-surface" />
        )}
        {board && <BoardList board={board} />}
      </div>
    );
  return (
    <div className="grid gap-4">
      <Card className="grid justify-items-center gap-2 text-center">
        <PlayerAvatar color={me.color} avatar={me.avatar} size={72} />
        <p className="font-semibold">{me.name}</p>
        {mine ? (
          <>
            <p className="text-5xl font-bold tabular-nums">{c.place(mine.place)}</p>
            <p className="text-ink-secondary">
              {c.ofTotal(board!.total, formatPoints(mine.points))}
            </p>
            <p className="text-ink-secondary">
              {t.correct}
              <strong className="text-ink">{mine.correct}</strong>
              {c.of(board!.event?.scored)}
            </p>
          </>
        ) : (
          <div className="skeleton h-24 w-48 rounded-surface" />
        )}
        {!editing && (
          <button onClick={() => setEditing(true)} className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-accent">
            <Pencil className="size-3.5" /> {t.rename}
          </button>
        )}
        {editing && <NameEdit me={me} onDone={(p) => { onMe(p); setEditing(false); }} />}
      </Card>
      {board && <BoardList board={board} />}
      <Link href="/" className="group grid gap-1 rounded-surface border border-line bg-raised p-4 shadow-raised transition hover:border-accent/40">
        <span className="flex items-center gap-2 font-bold">
          <SiteName /> <ArrowRight className="size-4 text-accent transition-transform group-hover:translate-x-0.5" />
        </span>
        <span className="text-sm text-ink-secondary">{t.sameName}</span>
      </Link>
    </div>
  );
}

function NameEdit({ me, onDone }: { me: Player; onDone: (p: Player) => void }) {
  const [look, setLook] = useState<Look>({ name: me.name, color: me.color, avatar: me.avatar });
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid w-full gap-4 pt-2 text-left">
      <LookEditor value={look} onChange={setLook} compact />
      <Button
        variant="primary"
        disabled={busy}
        reason={look.name.trim().length < 2 && t.nameShort}
        onClick={async () => {
          setBusy(true);
          try {
            onDone((await put<{ player: Player }>('/api/me', { ...look, name: look.name.trim() })).player);
          } finally {
            setBusy(false);
          }
        }}
      >
        {t.save}
      </Button>
    </div>
  );
}

export function useBoard(every = 4000, quizId?: string): Board | null {
  const [board, setBoard] = useState<Board | null>(null);
  const path = quizId ? `/api/play/top/${quizId}` : '/api/play/top';
  useEffect(() => {
    let stop = false;
    const load = () => get<Board>(path).then((b) => !stop && setBoard(b), () => {});
    void load();
    const t = setInterval(load, every);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [every, path]);
  return board;
}

export function BoardList({ board, large = false, limit }: { board: Board; large?: boolean; limit?: number }) {
  const rows = limit ? board.people.slice(0, limit) : board.people;
  return (
    <ol className={cn('grid gap-1.5', large && 'gap-2 sm:grid-cols-2 sm:gap-x-6')}>
      {rows.map((p) => (
        <motion.li
          layout
          key={`${p.name}-${p.place}`}
          className={cn(
            'flex items-center gap-2.5 rounded-control bg-raised px-3 shadow-raised',
            large ? 'py-2 text-xl' : 'py-1.5',
            p.me && 'bg-accent/12 ring-2 ring-accent',
            board.event?.theme === 'halloween' && p.finished && !escaped(p.correct, board.event.scored) && 'opacity-60',
          )}
        >
          <span className={cn('w-7 text-right font-bold text-ink-tertiary tabular-nums', p.place <= 3 && 'text-gold')}>{p.place}</span>
          <PlayerAvatar color={p.color} avatar={p.avatar} size={large ? 40 : 28} />
          <span className="min-w-0 grow truncate font-semibold">
            {p.name}
            {p.me && <span className="ml-2 text-xs font-bold text-accent">{t.you}</span>}
          </span>
          {!p.finished && board.event && <span className="text-xs text-ink-tertiary">{t.playing(Math.min(p.current + 1, board.event.count), board.event.count)}</span>}
          {board.event?.theme === 'halloween' && p.finished && (
            escaped(p.correct, board.event.scored) ? (
              <DoorOpen className={cn('shrink-0 text-accent', large ? 'size-6' : 'size-4')} aria-label={t.escaped} />
            ) : (
              <Ghost className={cn('shrink-0 text-[#b9c2ff]', large ? 'size-6' : 'size-4')} aria-label={t.stayed} />
            )
          )}
          <span className="font-bold tabular-nums">{formatPoints(p.points)}</span>
        </motion.li>
      ))}
    </ol>
  );
}

/** `/play/top` or `/play/top/:quizId`: quiz leaderboard, self-updating, QR in the corner. */
export function TopPage({ quizId }: { quizId?: string } = {}) {
  const board = useBoard(3000, quizId);
  const url = `${window.location.origin}/play`;
  const hw = board?.event?.theme === 'halloween';
  const done = hw && board ? board.people.filter((p) => p.finished) : [];
  const free = hw && board?.event ? done.filter((p) => escaped(p.correct, board.event!.scored)).length : 0;
  return (
    <div className={cn('relative isolate grid min-h-dvh grid-cols-1 content-start gap-6 bg-page p-6 lg:p-10', hw && 'theme-halloween')}>
      {hw && <HalloweenBackdrop />}
      <header className="relative z-10 flex flex-wrap items-center gap-6">
        <Wordmark />
        <h1 className={cn('grow font-display text-3xl font-medium tracking-tight lg:text-5xl', hw && 'hw-glow')}>{board?.event?.title ?? t.board}</h1>
        <div className="flex items-center gap-4">
          <span className="text-right text-lg text-ink-secondary">
            {t.playToo}
            <br />
            <strong className="text-ink">{url.replace(/^https?:\/\//, '')}</strong>
          </span>
          <span className="rounded-surface bg-white p-2">
            <QRCodeSVG value={url} size={120} />
          </span>
        </div>
      </header>
      {board && board.people.length > 0 ? (
        <>
          <p className="relative z-10 flex flex-wrap gap-x-6 gap-y-1 text-lg text-ink-secondary">
            <span>{t.participants(board.total)}</span>
            {hw && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <DoorOpen className="size-5 text-accent" />
                  {t.escapedCount}
                  <strong className="text-ink">{free}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Ghost className="size-5 text-[#b9c2ff]" />
                  {t.stayedCount}
                  <strong className="text-ink">{done.length - free}</strong>
                </span>
              </>
            )}
          </p>
          <div className="relative z-10">
            <BoardList board={board} large />
          </div>
        </>
      ) : (
        <p className="relative z-10 py-20 text-center text-2xl text-ink-tertiary">{t.nobodyYet}</p>
      )}
    </div>
  );
}

/**
 * `/play` without PIN: event quiz (`play_event`) -> solo; none -> live games by PIN.
 */
export function PlayEntry({ fallback }: { fallback: ReactNode }) {
  const [info, setInfo] = useState<PlayInfo | null>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    void get<PlayInfo>('/api/play').then(
      (i) => (i.event ? setInfo(i) : setLive(true)),
      () => setLive(true),
    );
  }, []);
  if (live) return <>{fallback}</>;
  if (!info) return null;
  return <SoloPlay info={info} onNoEvent={() => setLive(true)} />;
}

function KeyIcon() {
  return (
    <motion.span initial={{ rotate: -120, scale: 0.3 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
      <KeyRound className="size-12 drop-shadow-[0_0_12px_rgb(255_220_150/0.9)]" />
    </motion.span>
  );
}
