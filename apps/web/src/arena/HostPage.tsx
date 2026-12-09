import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import type { HostState } from '@hgmk/protocol';
import { Maximize, UserX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { call, useArenaSocket, useCountdown } from '../lib/arena';
import { formatPoints } from '../lib/format';
import { PlayerAvatar } from '../identity';
import { common as c, host as t } from '../i18n/uk.arena';
import { CorrectAnswer, QuestionImage, RevealView, Shape, Timer, answerStyle } from './parts';
import { Leaderboard, Podium, TeamBoard } from './podium';

/**
 * Host screen, which is also the projector: large text, PIN and QR, countdown,
 * answer distribution, tables. One "Next" button (also Space or →); "F" for fullscreen.
 */
export function HostPage({ gameId }: { gameId: string }) {
  const { socket, connected } = useArenaSocket();
  const [state, setState] = useState<HostState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!socket) return;
    socket.on('host:state', setState);
    socket.on('host:error', (m) => {
      setNotice(m);
      setTimeout(() => setNotice(null), 4000);
    });
    socket.on('game:closed', () => navigate('/arena'));
    return () => {
      socket.off('host:state');
      socket.off('host:error');
      socket.off('game:closed');
    };
  }, [socket, navigate]);

  useEffect(() => {
    if (!socket || !connected) return;
    void call<null>((ack) => socket.emit('host:attach', { gameId }, ack)).then(
      () => setError(null),
      (e: Error) => setError(e.message),
    );
  }, [socket, connected, gameId]);

  const next = useCallback(() => socket?.emit('host:next'), [socket]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === 'f' || e.key === 'F' || (t.fullscreenKeys as readonly string[]).includes(e.key)) {
        void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next]);

  if (error)
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="grid gap-3">
          <p className="text-lg">{error}</p>
          <Link href="/arena" className="text-accent underline">
            {t.toArena}
          </Link>
        </div>
      </div>
    );
  if (!state) return <div className="grid min-h-dvh place-items-center text-ink-tertiary">{t.connecting}</div>;

  const label: Record<HostState['phase'], string> = {
    lobby: t.start,
    intro: t.showOptions,
    answering: t.closeAnswers,
    reveal: state.index >= state.total - 1 ? t.results : t.table,
    leaderboard: t.nextQuestion,
    finished: '',
  };

  return (
    <div className="grid min-h-dvh grid-rows-[1fr_auto] bg-page">
      <AnimatePresence mode="wait">
        <motion.main
          key={`${state.phase}-${state.index}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="mx-auto grid w-full max-w-6xl content-center gap-6 p-6"
        >
          <Stage state={state} socket={socket} />
        </motion.main>
      </AnimatePresence>
      <footer className="flex flex-wrap items-center gap-3 border-t border-line bg-raised px-4 py-3">
        <span className="font-semibold">{state.title}</span>
        {state.index >= 0 && state.phase !== 'finished' && (
          <span className="text-ink-tertiary">
            {state.index + 1} / {state.total}
          </span>
        )}
        <span className="text-ink-tertiary">{t.players(state.players.length)}</span>
        {!connected && <span className="text-caution">{t.connectionLost}</span>}
        {notice && <span className="rounded-control bg-caution/12 px-2 py-1 text-sm text-caution">{notice}</span>}
        <span className="grow" />
        <Button variant="ghost" size="icon" aria-label={t.fullscreen} onClick={() => void document.documentElement.requestFullscreen()}>
          <Maximize className="size-5" />
        </Button>
        {state.phase !== 'finished' ? (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                if (confirm(state.phase === 'lobby' ? t.confirmClose : t.confirmEnd)) socket?.emit('host:end');
              }}
            >
              {t.end}
            </Button>
            <Button variant="primary" className="h-12 px-6 text-base" onClick={next}>
              {label[state.phase]} <span className="ml-2 text-xs opacity-70">␣</span>
            </Button>
          </>
        ) : (
          <Button asChild variant="primary">
            <Link href={`/arena/games/${state.gameId}`}>{t.toReview}</Link>
          </Button>
        )}
      </footer>
    </div>
  );
}

function Stage({ state, socket }: { state: HostState; socket: ReturnType<typeof useArenaSocket>['socket'] }) {
  const left = useCountdown(state.deadline, state.serverNow);
  const q = state.question;
  const joinUrl = `${window.location.origin}/play`;
  const qrUrl = `${joinUrl}/${state.pin}`;

  switch (state.phase) {
    case 'lobby':
      return (
        <div className="grid gap-8">
          <div className="grid items-center gap-8 md:grid-cols-[1fr_auto]">
            <div className="grid gap-2">
              <p className="text-xl text-ink-secondary">
                {t.scan}
                <strong className="text-ink">{joinUrl.replace(/^https?:\/\//, '')}</strong>
                {t.andPin}
              </p>
              <p className="text-8xl font-black tracking-[0.12em] tabular-nums md:text-9xl">{state.pin}</p>
              {state.mode === 'teams' && <p className="text-lg text-ink-secondary">{t.teams(state.teams.join(' · '))}</p>}
            </div>
            <div className="rounded-surface bg-white p-4">
              <QRCodeSVG value={qrUrl} size={260} />
            </div>
          </div>
          <div className="grid gap-3">
            <p className="text-lg font-semibold">
              {t.joined(state.players.length)}
              {state.players.length === 0 && <span className="ml-2 font-normal text-ink-tertiary">{t.waitingFirst}</span>}
            </p>
            <div className="flex flex-wrap gap-2">
              <AnimatePresence>
                {state.players.map((p) => (
                  <motion.span
                    key={p.key}
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    className="group inline-flex items-center gap-2 rounded-full bg-raised py-1.5 pr-4 pl-1.5 text-lg font-semibold shadow-raised"
                  >
                    <PlayerAvatar color={p.color} avatar={p.avatar} size={36} />
                    {p.name}
                    {p.team && <span className="text-sm font-normal text-ink-tertiary">{p.team}</span>}
                    <button aria-label={t.kick(p.name)} className="ml-1 hidden text-ink-tertiary group-hover:inline" onClick={() => socket?.emit('host:kick', p.key)}>
                      <UserX className="size-4" />
                    </button>
                  </motion.span>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </div>
      );

    case 'intro':
      return (
        <div className="grid justify-items-center gap-6 text-center">
          <p className="text-xl text-ink-tertiary">
            {c.questionOf(state.index + 1, state.total)}
          </p>
          <h1 className="max-w-5xl text-5xl leading-tight font-bold text-balance">{q?.text}</h1>
          <motion.div className="h-2 w-64 overflow-hidden rounded-full bg-line">
            <motion.div initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: 4, ease: 'linear' }} className="h-full bg-accent" />
          </motion.div>
        </div>
      );

    case 'answering':
      return (
        <div className="grid gap-6">
          <div className="flex items-start gap-6">
            <h1 className="grow text-4xl leading-tight font-bold text-balance">{q?.text}</h1>
            <div className="grid justify-items-center gap-1">
              <Timer left={left} total={q?.time ?? 1} size={110} />
              <span className="text-lg font-semibold tabular-nums">
                {state.answered}/{state.players.filter((p) => p.connected).length}
              </span>
              <span className="text-sm text-ink-tertiary">{t.answered}</span>
            </div>
          </div>
          <QuestionImage src={q?.image} />
          {q && (q.type === 'single' || q.type === 'multi' || q.type === 'poll') && (
            <div className="grid gap-3 sm:grid-cols-2">
              {q.options.map((o, i) => (
                <div key={i} className={cn('flex min-h-20 items-center gap-3 rounded-surface px-5 py-3 text-2xl font-semibold text-white', answerStyle(i))}>
                  <Shape i={i} />
                  {o}
                </div>
              ))}
            </div>
          )}
          {q?.type === 'order' && (
            <ul className="grid gap-2 text-2xl">
              {q.items.map((it) => (
                <li key={it.id} className="rounded-surface bg-raised px-5 py-3 font-semibold shadow-raised">
                  {it.text}
                </li>
              ))}
            </ul>
          )}
          {q?.type === 'number' && <p className="text-center text-3xl text-ink-secondary">{t.typeNumber(q.unit)}</p>}
          {q?.type === 'map' && <p className="text-center text-3xl text-ink-secondary">{t.placeMark}</p>}
          {q?.type === 'wordcloud' && <p className="text-center text-3xl text-ink-secondary">{t.typeWord}</p>}
        </div>
      );

    case 'reveal':
      return state.reveal ? (
        <div className="grid gap-5">
          <h1 className="text-3xl font-bold text-balance">{state.reveal.question.text}</h1>
          <RevealView stats={state.reveal.stats} question={state.reveal.question} large />
          {!['poll', 'wordcloud'].includes(state.reveal.question.type) && (
            <div className="rounded-surface bg-ok/12 px-5 py-3 text-xl">
              <span className="text-ink-secondary">{t.rightIs}</span>
              <strong>
                <CorrectAnswer q={state.reveal.question} />
              </strong>
              {state.reveal.question.explanation && <p className="mt-1 text-lg text-ink-secondary">{state.reveal.question.explanation}</p>}
            </div>
          )}
        </div>
      ) : null;

    case 'leaderboard':
      return (
        <div className={cn('grid gap-8', state.mode === 'teams' && 'lg:grid-cols-2')}>
          <div className="grid content-start gap-4">
            <h1 className="text-4xl font-bold">{t.top5}</h1>
            <Leaderboard standings={state.players} limit={5} large />
          </div>
          {state.mode === 'teams' && (
            <div className="grid content-start gap-4">
              <h2 className="text-3xl font-bold">{t.teamsTitle}</h2>
              <TeamBoard teams={state.teamStandings} large />
            </div>
          )}
        </div>
      );

    case 'finished':
      return (
        <div className="grid gap-10">
          <h1 className="text-center text-5xl font-black">{t.winners}</h1>
          <Podium standings={state.players.slice(0, 3)} large />
          {state.mode === 'teams' && state.teamStandings.length > 0 && (
            <div className="mx-auto grid w-full max-w-2xl gap-3">
              <h2 className="text-2xl font-bold">{t.teamsTitle}</h2>
              <TeamBoard teams={state.teamStandings} large />
            </div>
          )}
          {state.players.length > 3 && (
            <ol className="mx-auto grid w-full max-w-6xl gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3" start={4}>
              {state.players.slice(3).map((p, i) => (
                <li key={p.key} className="flex items-center gap-2.5 rounded-control bg-raised px-3 py-1.5 shadow-raised">
                  <span className="w-7 text-right font-bold text-ink-tertiary tabular-nums">{i + 4}</span>
                  <PlayerAvatar color={p.color} avatar={p.avatar} size={26} />
                  <span className="grow truncate font-semibold">{p.name}</span>
                  <span className="font-bold tabular-nums">{formatPoints(p.points)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      );
  }
}
