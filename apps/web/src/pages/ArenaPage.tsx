import { Button } from '../ui/button';
import { Select } from '../ui/select';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { Tooltip } from '../ui/tooltip';
import { ArrowRight, Crown, Gamepad2, Ghost, Play, Trophy, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { type GameSummary, type Lobby, type PastEvent, type PracticeItem, type QuizSummary, type Rating } from '../api';
import { PlayerAvatar } from '../identity';
import { call, connectArena } from '../lib/arena';
import { formatDate, formatPoints, plural } from '../lib/format';
import { DateBlock, Empty, ErrorNote, Loaded, Loading, SkeletonGrid, PageHeader, Section, Segmented, TabPanel, isAdmin, textareaClass, useSession } from '../ui';
import { useApi } from '../lib/data';
import { events, forms, home } from '../i18n/uk';
import { arenaPage as ap } from '../i18n/uk.pages';

type Tab = 'events' | 'play' | 'archive' | 'rating';

export function ArenaPage() {
  const { me } = useSession();
  // Tabs without content are hidden: the leaderboard always exists, the rest once they have content.
  const tabs = ([
    ...(me.sections.past ? [['events', events.tab] as const] : []),
    ['rating', ap.tabRating],
    ...(me.sections.practice ? [['play', ap.tabPlay] as const] : []),
    ...(me.sections.games ? [['archive', ap.tabArchive] as const] : []),
  ] as const satisfies readonly (readonly [Tab, string])[]);
  const asked = new URLSearchParams(window.location.search).get('tab');
  const [tab, setTab] = useState<Tab>(() =>
    tabs.some(([t]) => t === asked) ? (asked as Tab) : me.sections.past ? 'events' : me.sections.practice ? 'play' : 'rating',
  );
  return (
    <>
      <PageHeader
        eyebrow={ap.eyebrow}
        title={ap.title}
        lead={ap.lead}
      />
      {isAdmin(me) && <HostLauncher />}
      {tabs.length > 1 && <Segmented value={tab} onChange={setTab} options={tabs} />}
      <TabPanel id={tab}>
        {tab === 'events' && <EventArchive />}
        {tab === 'play' && <PracticeList />}
        {tab === 'archive' && <Archive />}
        {tab === 'rating' && <RatingView />}
      </TabPanel>
    </>
  );
}

function HostLauncher() {
  const quizzes = useApi<{ quizzes: QuizSummary[] }>('/api/admin/quizzes');
  const live = useApi<{ lobbies: Lobby[] }>('/api/arena/live');
  const [quizId, setQuizId] = useState('');
  const [mode, setMode] = useState<'solo' | 'teams'>('solo');
  const [teams, setTeams] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, navigate] = useLocation();

  const start = async () => {
    setBusy(true);
    setError(null);
    const socket = connectArena();
    try {
      const { gameId } = await call<{ gameId: string }>((ack) =>
        socket.emit('host:create', { quizId, mode, teams: teams.split(/[,\n]/).map((t) => t.trim()).filter(Boolean) }, ack),
      );
      navigate(`/host/${gameId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : ap.error);
    } finally {
      socket.disconnect();
      setBusy(false);
    }
  };

  return (
    <Card padding="md" className="grid gap-3 border-accent/40">
      <div className="flex items-center gap-2">
        <Play className="size-4 text-accent" />
        <h2 className="grow font-semibold">{ap.hostTitle}</h2>
        <Link href="/admin/quizzes" className="text-sm text-accent underline">
          {ap.quizzesLink}
        </Link>
      </div>
      {live.data && live.data.lobbies.length > 0 && (
        <p className="text-sm text-ink-secondary">
          {ap.openLobbies(live.data.lobbies.map((l) => `${l.title} (PIN ${l.pin})`).join(', '))}
        </p>
      )}
      <Loaded state={quizzes}>
        {({ quizzes: list }) =>
          list.length === 0 ? (
            <p className="text-sm text-ink-secondary">{ap.noQuizzes}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
              <label className="grid gap-1 text-sm text-ink-secondary">
                {ap.quiz}
                <Select aria-label={ap.quiz} value={quizId} onChange={(e) => setQuizId(e.target.value)}>
                  <option value="">{ap.choose}</option>
                  {list.map((q) => (
                    <option key={q.id} value={q.id}>
                      {ap.quizOption(q.title, q.count, !q.published)}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="grid gap-1 text-sm text-ink-secondary">
                {ap.mode}
                <Select aria-label={ap.mode} value={mode} onChange={(e) => setMode(e.target.value as 'solo' | 'teams')}>
                  <option value="solo">{ap.solo}</option>
                  <option value="teams">{ap.teams}</option>
                </Select>
              </label>
              <Button variant="primary" disabled={!quizId || busy} onClick={start}>
                {ap.openLobby}
              </Button>
              {mode === 'teams' && (
                <label className="grid gap-1 text-sm text-ink-secondary sm:col-span-3">
                  {ap.teamsLabel}
                  <textarea rows={2} className={textareaClass} value={teams} onChange={(e) => setTeams(e.target.value)} placeholder={ap.teamsHint} />
                </label>
              )}
            </div>
          )
        }
      </Loaded>
      <ErrorNote error={error} />
    </Card>
  );
}

function PracticeList() {
  const state = useApi<{ quizzes: PracticeItem[] }>('/api/arena/practice');
  return (
    <Loaded state={state} skeleton={<SkeletonGrid />}>
      {({ quizzes }) =>
        quizzes.length === 0 ? (
          <Empty icon={Gamepad2}>{ap.practiceEmpty}</Empty>
        ) : (
          <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {quizzes.map((q) => {
              const hw = q.theme === 'halloween';
              return (
                <Link
                  key={q.id}
                  href={`/arena/practice/${q.id}`}
                  className={cn(
                    'group grid content-start gap-3 rounded-surface border border-line bg-raised p-5 shadow-raised transition-colors duration-150 hover:border-accent/60 hover:bg-lift focus-visible:border-accent/60 focus-visible:bg-lift',
                    hw && 'theme-halloween hw-card border-[#ff8a2b]/30 hover:border-[#ff8a2b]/60',
                  )}
                >
                  {q.topic && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] text-accent uppercase">
                      {hw && <Ghost className="size-3.5" />} {q.topic}
                    </span>
                  )}
                  <h3 className={cn('text-lg leading-snug font-bold', hw && 'hw-glow')}>{q.title}</h3>
                  {q.description && <p className="line-clamp-3 text-sm text-ink-secondary">{q.description}</p>}
                  <div className="mt-auto flex items-center gap-4 border-t border-line pt-3 text-sm text-ink-tertiary">
                    <span>{q.questions} {plural(q.questions, ...forms.questions)}</span>
                    {q.best !== null ? (
                      <span className="font-semibold text-ink">{ap.record(formatPoints(q.best))}</span>
                    ) : (
                      <span>{ap.runs(q.runs, plural(q.runs, ...ap.times))}</span>
                    )}
                    <span className="ml-auto inline-flex items-center gap-1 font-bold text-accent">
                      {q.best !== null ? ap.again : ap.go} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )
      }
    </Loaded>
  );
}

function EventArchive() {
  const state = useApi<{ events: PastEvent[] }>('/api/arena/events');
  return (
    <Loaded state={state} skeleton={<Loading rows={2} className="h-20" />}>
      {({ events }) => (
        <ul className="stagger grid divide-y divide-line border-y border-line">
          {events.map((e) => (
            <li key={e.id}>
              <Link
                href={`/arena/events/${e.id}`}
                className="group flex flex-wrap items-center gap-x-5 gap-y-2 px-1 py-4 transition-[background-color] duration-150 hover:bg-lift active:bg-sunken sm:flex-nowrap sm:px-3"
              >
                <DateBlock iso={e.held_at} />
                <span className="grid min-w-0 grow basis-48 gap-0.5">
                  <strong className="font-bold group-hover:text-accent">{e.title}</strong>
                  {e.description && <span className="line-clamp-2 text-sm text-pretty text-ink-secondary">{e.description}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-x-4 text-sm text-ink-secondary">
                  <Tooltip text={home.participants}>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="sr-only">{home.participants}: </span>
                      <Users className="size-4" /> {e.participants}
                    </span>
                  </Tooltip>
                  <span className="tabular-nums">{e.answers} {plural(e.answers, ...forms.answers)}</span>
                  <ArrowRight className="size-4 text-accent transition-transform duration-150 group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Loaded>
  );
}

function Archive() {
  const state = useApi<{ games: GameSummary[] }>('/api/arena/games');
  return (
    <Loaded state={state} skeleton={<Loading rows={4} className="h-14" />}>
      {({ games }) =>
        games.length === 0 ? (
          <Empty icon={Trophy}>{ap.archiveEmpty}</Empty>
        ) : (
          <ul className="stagger grid divide-y divide-line border-y border-line">
            {games.map((g) => (
              <li key={g.id}>
                <Link href={`/arena/games/${g.id}`} className="group flex flex-wrap items-center gap-x-5 gap-y-1 px-1 py-4 transition-colors hover:bg-lift sm:px-3">
                  <span className="grid min-w-0 grow gap-0.5">
                    <strong className="font-bold group-hover:text-accent">{g.title}</strong>
                    <span className="text-sm text-ink-tertiary">
                      {ap.gameLine(formatDate(g.finished_at), g.questions, g.mode === 'teams')}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 text-sm text-ink-secondary">
                    <Users className="size-4" /> {g.players}
                  </span>
                  {g.winner && (
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <Crown className="size-4 text-gold" /> {g.winner}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

function RatingView() {
  const state = useApi<Rating>('/api/arena/rating');
  return (
    <Loaded state={state} skeleton={<Loading rows={5} className="h-12" />}>
      {(r) => (
        <Section title={ap.since(formatDate(r.since, true))} className="max-w-3xl">
          {r.people.length === 0 ? (
            <Empty icon={Trophy}>{ap.ratingEmpty}</Empty>
          ) : (
            <RankTable rows={r.people.map((p) => ({ name: p.name, face: p, value: p.points, extra: `${p.games} ${plural(p.games, ...ap.games)}`, me: p.me }))} />
          )}
        </Section>
      )}
    </Loaded>
  );
}

const MEDAL = ['bg-gold', 'bg-silver', 'bg-bronze'];

export function RankTable({ rows }: { rows: { name: string; sub?: string | null; face?: { color: string; avatar: string }; value: number; extra: string; me: boolean }[] }) {
  return (
    <ol className="stagger grid">
      {rows.map((r, i) => (
        <li
          key={`${r.name}-${i}`}
          className={cn(
            'flex items-center gap-3 border-b border-line px-2 py-3 last:border-b-0',
            r.me && 'rounded-control border-transparent bg-accent/10 ring-1 ring-accent/30',
          )}
        >
          <span className="grid w-8 shrink-0 place-items-center">
            {i < 3 ? (
              <span className={cn('grid size-7 place-items-center rounded-full font-display text-xs font-semibold text-[#1f1500]', MEDAL[i])}>{i + 1}</span>
            ) : (
              <span className="font-display text-sm text-ink-tertiary tabular-nums">{i + 1}</span>
            )}
          </span>
          <span className="flex min-w-0 grow items-center gap-2.5">
            {r.face && <PlayerAvatar color={r.face.color} avatar={r.face.avatar} size={30} />}
            <span className="grid min-w-0">
              <span className="truncate font-semibold">
                {r.name}
                {r.me && <span className="ml-2 text-xs font-bold text-accent">{ap.you}</span>}
              </span>
              {r.sub && <span className="text-xs text-ink-tertiary">{r.sub}</span>}
            </span>
          </span>
          <span className="hidden text-xs text-ink-tertiary sm:inline">{r.extra}</span>
          <span className="w-16 text-right font-display font-medium tabular-nums">{formatPoints(r.value)}</span>
        </li>
      ))}
    </ol>
  );
}
