import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { PIN_LENGTH, randomLook, UNSCORED, type GameMode, type Look, type PlayerState } from '@hgmk/protocol';
import { ArrowRight, Check, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { get, post, type Me, type Player } from '../api';
import { call, rememberedPin, rememberPin, useArenaSocket, useCountdown, type ArenaSocket } from '../lib/arena';
import { formatPoints } from '../lib/format';
import { setPlayerToken, playerToken } from '../lib/player';
import { LookEditor, PlayerAvatar } from '../identity';
import { selectClass } from '../ui';
import { AnswerInput, CorrectAnswer, QuestionImage, Timer, type Draft } from './parts';
import { Podium } from './podium';
import { SiteName, Wordmark } from '../brand';
import { common as c, play as t } from '../i18n/uk.arena';

/**
 * Player screen: the phone as a remote. The projector QR leads here with the PIN
 * in the path (`/play/482913`). First-timers see one screen with a random name
 * and avatar: "Play". Players with a profile (key in localStorage) go straight
 * to the lobby. The server sends state snapshots, so the rest is "render the
 * snapshot" plus the answer input.
 */

interface Lobby {
  pin: string;
  title: string;
  mode: GameMode;
  teams: string[];
  you: string | null;
}

function pinFromUrl(path: string): string | null {
  const m = /^\/play\/(\d{6})/.exec(path);
  return m?.[1] ?? new URLSearchParams(window.location.search).get('pin');
}

export function PlayPage() {
  const [path, navigate] = useLocation();
  const [me, setMe] = useState<Player | null | undefined>(undefined);
  const { socket, connected } = useArenaSocket(me !== undefined);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [state, setState] = useState<PlayerState | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [team, setTeam] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const joined = useRef<{ pin: string; team: string | null } | null>(null);
  const joining = useRef(false);

  useEffect(() => {
    if (!playerToken()) return setMe(null);
    void get<Me>('/api/me').then(
      (m) => {
        if (!m.player) setPlayerToken(null);
        setMe(m.player);
      },
      () => setMe(null),
    );
  }, []);

  useEffect(() => {
    if (!socket) return;
    socket.on('player:state', setState);
    socket.on('game:closed', (reason) => {
      setClosed(reason);
      setState(null);
      setLobby(null);
      joined.current = null;
      rememberPin(null);
      // The PIN in the URL is dead; otherwise it would be checked again.
      navigate('/play', { replace: true });
    });
    return () => {
      socket.off('player:state');
      socket.off('game:closed');
    };
  }, [socket, navigate]);

  // PIN from the URL or this tab -> which game. Reconnect means the same game.
  useEffect(() => {
    if (!socket || !connected) return;
    const j = joined.current;
    if (j) {
      void call<null>((ack) => socket.emit('player:join', j, ack)).catch(() => {});
      return;
    }
    const pin = pinFromUrl(path) ?? rememberedPin();
    if (pin && !lobby) {
      void call<Omit<Lobby, 'pin'>>((ack) => socket.emit('player:check', pin, ack)).then(
        (l) => setLobby({ pin, ...l }),
        (e: Error) => {
          rememberPin(null);
          setClosed(e.message);
          navigate('/play', { replace: true });
        },
      );
    }
  }, [socket, connected, lobby, path, navigate]);

  // QR to `/play` without PIN: exactly one open lobby -> go there. With none, the page
  // waits on its own, so those who scanned before the host opened still get in.
  const bare = !pinFromUrl(path) && !lobby && !state;
  const [live, setLive] = useState<{ pin: string; title: string; players: number }[] | null>(null);
  useEffect(() => {
    if (!bare) return;
    let stop = false;
    const look = () =>
      get<{ lobbies: { pin: string; title: string; players: number }[] }>('/api/arena/live').then(
        ({ lobbies }) => {
          if (stop) return;
          setLive(lobbies);
          if (lobbies.length === 1 && !rememberedPin()) navigate(`/play/${lobbies[0]!.pin}`, { replace: true });
        },
        () => {},
      );
    void look();
    const t = setInterval(look, 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [bare, navigate]);

  // Profile, game and team (if needed) are set: join automatically.
  const needsTeam = lobby?.mode === 'teams' && !lobby.you;
  useEffect(() => {
    if (!socket || !connected || !lobby || !me || joined.current || joining.current) return;
    if (needsTeam && !team) return;
    const req = { pin: lobby.pin, team: needsTeam ? team : null };
    joining.current = true;
    setJoinError(null);
    void call<null>((ack) => socket.emit('player:join', req, ack))
      .then(
        () => {
          joined.current = req;
          rememberPin(lobby.pin);
        },
        (e: Error) => setJoinError(e.message),
      )
      .finally(() => {
        joining.current = false;
      });
  }, [socket, connected, lobby, me, team, needsTeam]);

  const leave = () => {
    socket?.emit('player:leave');
    joined.current = null;
    rememberPin(null);
    setState(null);
    setLobby(null);
    setTeam(null);
    navigate('/play', { replace: true });
  };

  /** First visit: profile created, the socket reconnects with the key. */
  const created = (player: Player, token: string, socketNow: ArenaSocket | null) => {
    setPlayerToken(token);
    if (socketNow) {
      socketNow.auth = { player: token };
      socketNow.disconnect().connect();
    }
    setMe(player);
  };

  const view = (() => {
    if (state) return <PlayerView state={state} socket={socket} onLeave={leave} />;
    if (me === undefined) return null;
    if (lobby && !me) return <Welcome lobby={lobby} team={team} onTeam={setTeam} onCreated={(p, t) => created(p, t, socket)} />;
    if (lobby && me && needsTeam && !team) return <TeamPick lobby={lobby} me={me} onTeam={setTeam} />;
    if (lobby && me)
      return (
        <Card className="mt-[8vh] grid justify-items-center gap-3 text-center">
          {joinError ? (
            <>
              <p className="text-critical">{joinError}</p>
              <Button variant="ghost" onClick={leave}>
                {t.otherPin}
              </Button>
            </>
          ) : (
            <p className="text-ink-tertiary">{t.joining}</p>
          )}
        </Card>
      );
    return (
      <PinForm
        live={live}
        onPick={(pin) => navigate(`/play/${pin}`, { replace: true })}
        closed={closed}
        onCheck={async (pin) => {
          if (!socket) throw new Error(t.noConnection);
          const l = await call<Omit<Lobby, 'pin'>>((ack) => socket.emit('player:check', pin, ack));
          setClosed(null);
          setLobby({ pin, ...l });
        }}
      />
    );
  })();

  return (
    <div className="grid min-h-dvh grid-cols-1 grid-rows-[auto_1fr] bg-page">
      <header className="flex h-14 items-center gap-3 border-b border-line bg-page/85 px-4 text-sm backdrop-blur-md">
        <Link href="/" className="shrink-0" aria-label={c.toHome}>
          <Wordmark small />
        </Link>
        {(state ?? lobby) && <span className="min-w-0 truncate border-l border-line pl-3 font-semibold text-ink-secondary">{state?.title ?? lobby?.title}</span>}
        <span className="grow" />
        {me !== undefined && !connected && <span className="text-caution">{t.offline}</span>}
        {state && (
          <span className="flex shrink-0 items-center gap-2">
            <span className="rounded-full bg-accent/12 px-2.5 py-1 font-display text-sm font-medium text-accent tabular-nums">{formatPoints(state.me.points)}</span>
            <PlayerAvatar color={state.me.color} avatar={state.me.avatar} size={32} />
          </span>
        )}
      </header>
      <main className="mx-auto grid w-full max-w-2xl content-start gap-4 p-4">{view}</main>
    </div>
  );
}

/** First time here: ready name, avatar and colour, one button. */
function Welcome({ lobby, team, onTeam, onCreated }: { lobby: Lobby; team: string | null; onTeam: (t: string) => void; onCreated: (p: Player, token: string) => void }) {
  const [look, setLook] = useState<Look>(() => randomLook());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsTeam = lobby.mode === 'teams';
  const ready = look.name.trim().length >= 2 && (!needsTeam || team);
  return (
    <Card className="mt-[3vh] grid gap-5 shadow-float">
      <div className="grid gap-1 text-center">
        <p className="text-xs font-bold tracking-[0.14em] text-accent uppercase">{t.youJoin}</p>
        <h1 className="font-display text-2xl font-medium tracking-tight text-balance">{lobby.title}</h1>
      </div>
      <form
        className="grid gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const r = await post<{ token: string; player: Player }>('/api/players', { ...look, name: look.name.trim() });
            onCreated(r.player, r.token);
          } catch (err) {
            setError(err instanceof Error ? err.message : c.error);
            setBusy(false);
          }
        }}
      >
        <LookEditor value={look} onChange={setLook} compact />
        {needsTeam && <TeamSelect teams={lobby.teams} value={team} onChange={onTeam} />}
        {error && <p className="text-center text-sm text-critical">{error}</p>}
        <button
          type="submit"
          disabled={!ready || busy}
          className="h-14 rounded-control bg-signal text-lg font-bold text-on-signal transition hover:brightness-105 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
        >
          {t.play}
        </button>
        <p className="-mt-2 text-center text-xs text-ink-tertiary">{t.noSignUp}</p>
      </form>
    </Card>
  );
}

function TeamPick({ lobby, me, onTeam }: { lobby: Lobby; me: Player; onTeam: (t: string) => void }) {
  const [team, setTeam] = useState<string | null>(null);
  return (
    <Card className="mt-[6vh] grid gap-5 shadow-float">
      <div className="grid justify-items-center gap-2 text-center">
        <PlayerAvatar color={me.color} avatar={me.avatar} size={72} />
        <p className="font-semibold">{me.name}</p>
        <h1 className="font-display text-xl font-medium tracking-tight">{t.whichTeam}</h1>
      </div>
      <TeamSelect teams={lobby.teams} value={team} onChange={setTeam} />
      <Button variant="primary" className="h-12 text-base" disabled={!team} onClick={() => team && onTeam(team)}>
        {t.play}
      </Button>
    </Card>
  );
}

function TeamSelect({ teams, value, onChange }: { teams: string[]; value: string | null; onChange: (t: string) => void }) {
  return (
    <label className="grid gap-1.5 text-sm text-ink-secondary">
      {t.team}
      <select className={selectClass} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t.pickTeam}</option>
        {teams.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
    </label>
  );
}

/**
 * `/play` without PIN. Mainly wait: once the host opens a game the page moves
 * there itself. Several open games become buttons; PIN is the fallback.
 */
function PinForm({ onCheck, closed, live, onPick }: { onCheck: (pin: string) => Promise<void>; closed: string | null; live: { pin: string; title: string; players: number }[] | null; onPick: (pin: string) => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const many = live && live.length > 1;
  return (
    <Card className="mt-[8vh] grid gap-5 text-center shadow-float">
      {closed && <p className="rounded-control bg-caution/12 px-3 py-2 text-sm text-caution">{closed}</p>}
      {many ? (
        <div className="grid gap-3">
          <h1 className="font-display text-2xl font-medium tracking-tight">{t.pickGame}</h1>
          {live.map((l) => (
            <button
              key={l.pin}
              onClick={() => onPick(l.pin)}
              className="grid gap-0.5 rounded-control bg-signal px-4 py-3 text-left text-on-signal transition hover:brightness-105 active:translate-y-px"
            >
              <strong className="text-lg font-bold">{l.title}</strong>
              <span className="text-sm opacity-75">{t.inLobby(l.players)}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="grid justify-items-center gap-3">
          <span className="relative flex size-4">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex size-4 rounded-full bg-accent" />
          </span>
          <h1 className="font-display text-2xl font-medium tracking-tight">{t.startsSoon}</h1>
          <p className="text-ink-secondary">{t.keepOpen}</p>
        </div>
      )}
      {!manual ? (
        <button type="button" onClick={() => setManual(true)} className="justify-self-center text-sm font-semibold text-accent hover:text-accent-bright">
          {t.havePin}
        </button>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await onCheck(pin);
            } catch (err) {
              setError(err instanceof Error ? err.message : c.error);
            } finally {
              setBusy(false);
            }
          }}
        >
          <input
            // The PIN field opens on the player's own tap (QR or PIN button): typing the PIN is the screen's only task.
            // oxlint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            inputMode="numeric"
            autoComplete="off"
            maxLength={PIN_LENGTH}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            placeholder={'0'.repeat(PIN_LENGTH)}
            aria-label={t.pinLabel}
            className="h-16 w-full min-w-0 rounded-surface border border-line bg-sunken text-center font-display text-3xl font-medium tracking-[0.25em] tabular-nums outline-none placeholder:text-ink-tertiary focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-focus"
          />
          {error && <p className="text-sm text-critical">{error}</p>}
          <button
            type="submit"
            className="h-12 rounded-control bg-signal text-base font-bold text-on-signal transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
            disabled={pin.length !== PIN_LENGTH || busy}
          >
            {t.next}
          </button>
        </form>
      )}
    </Card>
  );
}

function PlayerView({ state, socket, onLeave }: { state: PlayerState; socket: ReturnType<typeof useArenaSocket>['socket']; onLeave: () => void }) {
  const left = useCountdown(state.deadline, state.serverNow);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [state.index, state.phase]);

  const submit = async (a: Draft) => {
    if (!socket) return;
    setBusy(true);
    setError(null);
    try {
      await call<null>((ack) => socket.emit('player:answer', a, ack));
    } catch (e) {
      setError(e instanceof Error ? e.message : c.error);
    } finally {
      setBusy(false);
    }
  };

  const q = state.question;
  const counter = state.index >= 0 && <span className="text-sm text-ink-tertiary">{c.questionOf(state.index + 1, state.total)}</span>;

  return (
    <AnimatePresence mode="wait">
      <motion.div key={`${state.phase}-${state.index}-${state.answered}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="grid gap-4">
        {state.phase === 'lobby' && (
          <Card className="mt-[8vh] grid justify-items-center gap-3 text-center">
            <motion.div animate={{ y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}>
              <PlayerAvatar color={state.me.color} avatar={state.me.avatar} size={96} />
            </motion.div>
            <p className="text-lg font-semibold">{state.me.name}</p>
            <h1 className="text-2xl font-semibold">{t.inGame}</h1>
            <p className="text-ink-secondary">{t.watchScreen}</p>
            {state.me.team && <p className="font-medium">{t.teamIs(state.me.team)}</p>}
            <p className="text-sm text-ink-tertiary">{t.players(state.me.total)}</p>
            <Button variant="ghost" onClick={onLeave}>
              {t.leave}
            </Button>
          </Card>
        )}

        {state.phase === 'intro' && q && (
          <div className="mt-[8vh] grid gap-4 text-center">
            {counter}
            <h1 className="text-2xl font-semibold text-balance">{q.text}</h1>
            <p className="text-ink-secondary">{t.getReady}</p>
          </div>
        )}

        {state.phase === 'answering' && q && !state.answered && (
          <>
            <div className="flex items-center gap-3">
              <div className="grid grow gap-1">
                {counter}
                <h1 className="text-xl font-semibold text-balance">{q.text}</h1>
              </div>
              <Timer left={left} total={q.time} size={60} />
            </div>
            <QuestionImage src={q.image} className="max-h-[25vh]" />
            {error && <p className="text-sm text-critical">{error}</p>}
            <AnswerInput q={q} onSubmit={submit} busy={busy} />
          </>
        )}

        {state.phase === 'answering' && state.answered && (
          <Card className="mt-[8vh] grid justify-items-center gap-3 text-center">
            <Check className="size-10 text-ok" />
            <h1 className="text-xl font-semibold">{t.accepted}</h1>
            <p className="text-ink-secondary">
              {t.waiting}
              {left !== null && t.seconds(left)}
            </p>
          </Card>
        )}

        {state.phase === 'reveal' && state.result && state.reveal && <ResultCard state={state} />}

        {state.phase === 'leaderboard' && (
          <Card className="mt-[8vh] grid justify-items-center gap-2 text-center">
            <p className="text-sm text-ink-tertiary">{t.yourPlace}</p>
            <p className="text-6xl font-bold tabular-nums">{state.me.rank}</p>
            <p className="text-ink-secondary">{c.ofTotal(state.me.total, formatPoints(state.me.points))}</p>
            {state.teamStandings.length > 0 && <TeamLine state={state} />}
          </Card>
        )}

        {state.phase === 'finished' && (
          <div className="grid gap-4">
            <Card className="grid justify-items-center gap-2 text-center">
              <p className="text-sm text-ink-tertiary">{t.over}</p>
              <p className="text-5xl font-bold tabular-nums">{c.place(state.me.rank)}</p>
              <p className="text-ink-secondary">{c.ofTotal(state.me.total, formatPoints(state.me.points))}</p>
              {state.me.scored > 0 && (
                <p className="text-ink-secondary">
                  {t.correctAnswers}
                  <strong className="text-ink">{state.me.correct}</strong>
                  {c.of(state.me.scored)}
                </p>
              )}
              <Link href={`/arena/games/${state.gameId}`} onClick={onLeave} className="mt-2 inline-flex h-11 items-center gap-1.5 rounded-control bg-accent px-5 text-sm font-bold text-on-accent">
                {t.overall} <ArrowRight className="size-4" />
              </Link>
            </Card>
            {state.podium && <Podium standings={state.podium} />}
            {state.teamStandings.length > 0 && <TeamLine state={state} />}
            <Link
              href="/"
              onClick={onLeave}
              className="group grid gap-1 rounded-surface border border-line bg-raised p-4 shadow-raised transition hover:border-accent/40"
            >
              <span className="flex items-center gap-2 font-bold">
                <SiteName /> <ArrowRight className="size-4 text-accent transition-transform group-hover:translate-x-0.5" />
              </span>
              <span className="text-sm text-ink-secondary">{t.sameName}</span>
            </Link>
            <Button variant="ghost" onClick={onLeave}>
              {t.anotherGame}
            </Button>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

function ResultCard({ state }: { state: PlayerState }) {
  const r = state.result!;
  const q = state.reveal!.question;
  const unscored = UNSCORED.has(q.type);
  const partial = !r.correct && (r.accuracy ?? 0) > 0;
  return (
    <div className="mt-[4vh] grid gap-4">
      <motion.div
        initial={{ scale: 0.9 }}
        animate={{ scale: 1 }}
        className={cn(
          'grid justify-items-center gap-2 rounded-surface p-6 text-center text-white shadow-float',
          unscored ? 'bg-accent' : r.correct ? 'bg-answer-3' : partial ? 'bg-answer-2' : 'bg-answer-1',
        )}
      >
        {unscored ? (
          <h1 className="text-2xl font-bold">{c.thanks}</h1>
        ) : (
          <>
            {r.correct ? <Check className="size-12" /> : partial ? null : <X className="size-12" />}
            <h1 className="text-3xl font-bold">{r.correct ? c.right : partial ? c.almost(Math.round((r.accuracy ?? 0) * 100)) : c.notThisTime}</h1>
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
      <p className="text-center text-ink-secondary">
        {t.youAre(state.me.rank, state.me.total, formatPoints(state.me.points))}
      </p>
    </div>
  );
}

function TeamLine({ state }: { state: PlayerState }) {
  return (
    <ol className="grid w-full gap-1 text-left">
      {state.teamStandings.map((t, i) => (
        <li key={t.team} className={cn('flex items-center gap-2 rounded-control px-3 py-1.5', t.team === state.me.team ? 'bg-accent/15 font-semibold' : 'bg-sunken')}>
          <span className="w-5 tabular-nums">{i + 1}</span>
          <span className="grow">{t.team}</span>
          <span className="tabular-nums">{formatPoints(t.points)}</span>
        </li>
      ))}
    </ol>
  );
}
