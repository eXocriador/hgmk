import { cn } from '../ui/cn';
import { Tooltip } from '../ui/tooltip';
import { toEscape } from '@hgmk/protocol';
import { ArrowRight, Heart, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Crown, Ghost, Sun, Trophy, Users, Wind, type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';
import { Link } from 'wouter';
import { type EventItem, type Home, type Lobby, type Weather } from '../api';
import { Candle } from '../arena/halloween';
import { PlayerAvatar } from '../identity';
import { formatDate, formatDay, formatPoints, plural } from '../lib/format';
import { Loaded, MoreLink, Section, useSession } from '../ui';
import { useApi } from '../lib/data';
import { useSite } from '../lib/site';
import { RankTable } from './ArenaPage';
import { arena as a, calendar as c, forms, home as t, weather } from '../i18n/uk';
import { EventRow } from './EventsPage';
import { valentines as vt } from '../i18n/uk.valentines';

/**
 * Home of the portal. Above the hero sits the situational slot: a live game or an
 * event of the day with its own look, shown only while it lasts. Then the hero and two
 * columns: events (upcoming over the latest past) and the Arena in short. Everything
 * else lives in its own section of the menu.
 */
export function HomePage() {
  const state = useApi<Home>('/api/home');
  return (
    <Loaded state={state} skeleton={<HomeSkeleton />}>
      {(home) => (
        <>
          {home.lobbies.length > 0 && (
            <div className="-mb-4 grid gap-3">
              {home.lobbies.map((l) => (
                <LiveGame key={l.pin} lobby={l} />
              ))}
            </div>
          )}
          <EventBanner playEvent={home.playEvent} />
          {home.valentines && <ValentineBanner box={home.valentines} />}
          <Hero home={home} />
          <div className="grid items-start gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            {(home.events.length > 0 || home.recent.length > 0) && (
              <Section title={c.title} actions={<MoreLink href="/events">{c.allEvents}</MoreLink>}>
                <div className="grid gap-6">
                  {home.events.length > 0 && <EventGroup title={c.soon} events={home.events.slice(0, 3)} />}
                  {home.recent.length > 0 && <EventGroup title={c.past} events={home.recent.slice(0, 3)} />}
                </div>
              </Section>
            )}
            <Section title={a.title} actions={<MoreLink href="/arena?tab=events">{a.archive}</MoreLink>}>
              <ArenaPanel home={home} />
            </Section>
          </div>
          {(hasSeason(home) || home.top.length > 0) && (
            <div className="grid gap-6 md:grid-cols-2">
              {hasSeason(home) && <MySeason home={home} />}
              {home.top.length > 0 && <TopCard home={home} />}
            </div>
          )}
        </>
      )}
    </Loaded>
  );
}

const hasSeason = (home: Home) => Boolean((home.me && home.me.games > 0) || home.lastGame);

/** Same geometry as the home: hero, then the two columns. */
function HomeSkeleton() {
  return (
    <>
      <div className="skeleton h-[24rem] rounded-[1.25rem] lg:h-[22rem]" />
      <div className="grid gap-12 lg:grid-cols-[1.65fr_1fr]">
        <div className="grid gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-20 rounded-surface" />
          ))}
        </div>
        <div className="skeleton h-96 rounded-surface" />
      </div>
    </>
  );
}

function EventGroup({ title, events }: { title: string; events: EventItem[] }) {
  return (
    <div className="grid content-start">
      <h3 className="text-sm font-semibold text-ink-tertiary">{title}</h3>
      <EventList events={events} />
    </div>
  );
}

/** A game running right now is the most urgent thing on the page, hence yellow. */
function LiveGame({ lobby }: { lobby: Lobby }) {
  return (
    <Link
      href={`/play/${lobby.pin}`}
      className="group flex flex-wrap items-center gap-x-5 gap-y-3 rounded-surface bg-signal px-5 py-4 text-on-signal shadow-raised transition hover:brightness-105"
    >
      <span className="inline-flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] uppercase">
        <span className="relative flex size-2.5">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-on-signal opacity-60" />
          <span className="relative inline-flex size-2.5 rounded-full bg-on-signal" />
        </span>
        {t.live}
      </span>
      <span className="grid min-w-0 grow">
        <strong className="truncate text-lg font-bold">{lobby.title}</strong>
        <span className="text-sm opacity-75">{t.inLobby(lobby.players)}</span>
      </span>
      <span className="font-display text-xl font-medium tracking-wider tabular-nums">{lobby.pin.replace(/(\d{3})(?=\d)/g, '$1 ')}</span>
      <span className="inline-flex h-10 items-center gap-1.5 rounded-control bg-on-signal px-4 text-sm font-bold text-signal">
        {t.join} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

/** The valentine box while it is open: its own rose, the one place it shows outside its section. */
function ValentineBanner({ box }: { box: NonNullable<Home['valentines']> }) {
  return (
    <Link
      href="/valentines"
      className="group -mb-4 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-surface bg-rose px-5 py-4 text-on-rose shadow-raised transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.99]"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-on-rose/15">
        <Heart className="size-5" fill="currentColor" />
      </span>
      <span className="grid min-w-0 grow">
        <strong className="text-lg font-bold">{vt.homeTitle}</strong>
        <span className="text-sm opacity-80">{vt.homeUntil(formatDate(box.closesAt), box.count > 0 ? `${box.count} ${plural(box.count, ...vt.forms)}` : null)}</span>
      </span>
      <span className="inline-flex h-10 items-center gap-1.5 rounded-control bg-on-rose px-4 text-sm font-bold text-rose">
        {vt.homeAction} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

/** Event quiz (`/play`): the most important thing on the page while it runs. */
function EventBanner({ playEvent }: { playEvent: Home['playEvent'] }) {
  const { me } = useSession();
  if (!playEvent && !me.sections.play) return null;
  if (playEvent?.theme === 'halloween') {
    return (
      <Link
        href="/play"
        className="theme-halloween hw-card group relative -mb-4 flex flex-wrap items-center gap-x-5 gap-y-3 overflow-hidden rounded-surface px-5 py-4 transition hover:border-[#ff8a2b]/50"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-75"
          style={{ background: 'radial-gradient(65% 120% at 88% 0%, rgb(130 60 175 / 0.35), transparent 65%), radial-gradient(50% 100% at 10% 100%, rgb(255 122 26 / 0.22), transparent 70%)' }}
          aria-hidden
        />
        <div className="hw-moon pointer-events-none absolute -top-6 right-28 size-20 rounded-full opacity-35 sm:opacity-60" aria-hidden />
        <Candle className="relative z-10 h-10 w-5 shrink-0" />
        <div className="relative z-10 grid min-w-0 grow gap-0.5">
          <span className="flex items-center gap-1.5 text-xs font-extrabold tracking-[0.18em] text-[#ff8c2e] uppercase">
            <Ghost className="size-3.5" /> {t.haunted}
          </span>
          <strong className="hw-glow truncate font-display text-lg font-medium sm:text-xl">{playEvent.title}</strong>
          <span className="text-sm text-[#c9b7a8]">
            {t.escape(toEscape(playEvent.questions), playEvent.questions)}
          </span>
        </div>
        <span className="relative z-10 inline-flex h-11 shrink-0 items-center gap-1.5 rounded-control bg-[#ff7e1f] px-4 text-sm font-bold text-[#1a0b00] shadow-[0_0_24px_-4px_rgb(255_126_31/0.8)] transition group-hover:brightness-110">
          {t.start} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </Link>
    );
  }
  return (
    <Link
      href="/play"
      className="group -mb-4 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-surface bg-signal px-5 py-4 text-on-signal shadow-raised transition hover:brightness-105"
    >
      <strong className="grow text-lg font-bold">
        {t.quizNow(playEvent?.title ?? null)}
      </strong>
      <span className="inline-flex h-10 items-center gap-1.5 rounded-control bg-on-signal px-4 text-sm font-bold text-signal">
        {t.playNow} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

/** The hero: whose portal this is and for whom, with the league city's weather beside it. No game buttons: those live in the header and the situational slot. */
function Hero({ home }: { home: Home }) {
  const { me } = useSession();
  const site = useSite();
  return (
    <section className="isobars grid gap-8 overflow-hidden rounded-[1.25rem] p-6 sm:p-8 lg:grid-cols-[1.35fr_1fr] lg:gap-x-12 lg:p-10">
      <div className="grid content-center gap-5">
        {me.player ? (
          <p className="flex items-center gap-2.5 text-sm font-semibold text-deep-ink-secondary">
            <PlayerAvatar color={me.player.color} avatar={me.player.avatar} size={28} /> {t.hello(me.player.name)}
          </p>
        ) : (
          site.organization && <p className="text-sm font-semibold text-deep-ink-secondary">{site.organization}</p>
        )}
        <h1 className="font-display text-[2rem] leading-[1.05] font-medium tracking-tight text-balance sm:text-5xl lg:text-[3.4rem]">{site.headline}</h1>
        <p className="max-w-xl text-pretty text-deep-ink-secondary sm:text-lg">{t.lead}</p>
      </div>
      <WeatherNow weather={home.weather} week={home.week} />
    </section>
  );
}

const MEDAL = ['bg-gold', 'bg-silver', 'bg-bronze'];

/**
 * The Arena in short: one line on what it is, its live counts, and the biggest
 * held quiz with its top three and a link to the full table.
 */
function ArenaPanel({ home }: { home: Home }) {
  const n = home.totals;
  const lead = home.past.reduce<Home['past'][number] | null>((m, e) => (!m || e.participants > m.participants ? e : m), null);
  return (
    <div className="grid gap-5 rounded-surface border border-line bg-raised p-5 shadow-raised">
      <p className="text-sm text-pretty text-ink-secondary">{a.lead}</p>
      {n.players > 0 && (
        <dl className="grid grid-cols-3 gap-3 border-y border-line py-4">
          <Num n={n.players} label={plural(n.players, ...forms.players)} />
          <Num n={n.runs} label={plural(n.runs, ...forms.runs)} />
          <Num n={n.answers} label={plural(n.answers, ...forms.answers)} />
        </dl>
      )}
      {lead && (
        <Link href={`/arena/events/${lead.id}`} className="group grid gap-3 rounded-control transition-colors duration-150">
          <div className="flex items-baseline justify-between gap-3">
            <strong className="font-display text-lg font-medium tracking-tight group-hover:text-accent">{lead.title}</strong>
            <span className="shrink-0 text-sm text-ink-tertiary">{formatDate(lead.held_at)}</span>
          </div>
          {lead.top.length > 0 && (
            <ol className="grid gap-1.5">
              {lead.top.map((p, i) => (
                <li key={`${p.name}-${i}`} className="flex items-center gap-3 rounded-control bg-sunken/70 px-3 py-2">
                  <span className={cn('grid size-6 shrink-0 place-items-center rounded-full font-display text-xs font-semibold text-[#1f1500]', MEDAL[i])}>{i + 1}</span>
                  <PlayerAvatar color={p.color} avatar={p.avatar} size={26} />
                  <span className="min-w-0 grow truncate font-semibold">{p.name}</span>
                  <span className="font-display text-sm font-medium tabular-nums">{formatPoints(p.points)}</span>
                </li>
              ))}
            </ol>
          )}
          <span className="inline-flex items-center gap-1.5 justify-self-start text-sm font-bold text-accent">
            {t.results} <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" />
          </span>
        </Link>
      )}
    </div>
  );
}

function Num({ n, label }: { n: number; label: string }) {
  return (
    <div className="flex flex-col-reverse justify-end gap-0.5">
      <dt className="text-xs leading-snug text-ink-tertiary">{label}</dt>
      <dd className="font-display text-2xl font-medium tabular-nums">{formatPoints(n)}</dd>
    </div>
  );
}

/** Open-Meteo WMO code -> what to say and what to draw. */
function describe(code: number): [string, LucideIcon] {
  if (code === 0) return [weather.clear, Sun];
  if (code <= 2) return [weather.partly, CloudSun];
  if (code === 3) return [weather.cloudy, Cloud];
  if (code <= 48) return [weather.fog, CloudFog];
  if (code <= 57) return [weather.drizzle, CloudDrizzle];
  if (code <= 67 || (code >= 80 && code <= 82)) return [code >= 80 ? weather.shower : weather.rain, CloudRain];
  if (code <= 77 || code === 85 || code === 86) return [weather.snow, CloudSnow];
  if (code >= 95) return [weather.storm, CloudLightning];
  return [weather.cloudy, Cloud];
}

// A sign only on what rounds above zero: never `+0°`.
const deg = (x: number) => `${Math.round(x) > 0 ? '+' : ''}${Math.round(x) || 0}°`;
const weekday = new Intl.DateTimeFormat('uk-UA', { weekday: 'short', timeZone: 'UTC' });

function WeatherNow({ weather, week }: { weather: Weather | null; week: Home['week'] }) {
  const city = useSite().league.city;
  if (!weather && week.length === 0) return null;
  const [label, Icon] = weather ? describe(weather.code) : ['', Cloud];
  return (
    <div className="grid content-start gap-5 rounded-surface bg-white/[0.07] p-5 ring-1 ring-deep-line backdrop-blur-sm">
      {weather && (
        <div className="flex items-center gap-4">
          <Icon className="size-12 text-signal" strokeWidth={1.5} />
          <div className="grid">
            <span className="text-sm font-semibold text-deep-ink-secondary">{t.weatherNow(city)}</span>
            <span className="font-display text-4xl font-medium tabular-nums">{deg(weather.temp)}</span>
          </div>
          <span className="ml-auto self-end text-right text-sm text-deep-ink-secondary">
            {label}
            <br />
            <Wind className="inline size-3.5" /> {Math.round(weather.wind)} {t.ms}
          </span>
        </div>
      )}
      {week.length > 1 && <WeekChart week={week} />}
      <a className="justify-self-end text-xs text-deep-ink-secondary underline-offset-2 hover:underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
        Weather data by Open-Meteo.com
      </a>
    </div>
  );
}

/** The last seven observed days: a min–max bar per day on one scale, rain under it. */
function WeekChart({ week }: { week: Home['week'] }) {
  const city = useSite().league.city;
  const lo = Math.min(...week.map((d) => d.t_min));
  const hi = Math.max(...week.map((d) => d.t_max));
  const span = Math.max(hi - lo, 1);
  const H = 88;
  return (
    <figure className="grid gap-2 border-t border-deep-line pt-4">
      <figcaption className="text-sm font-semibold text-deep-ink-secondary">{t.week(city)}</figcaption>
      <ol className="relative grid grid-cols-7 gap-1.5">
        {/* The zero line, when the week crosses it: what is above reads as warm, below as frost. */}
        {lo < 0 && hi > 0 && <li aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t border-dashed border-deep-line" style={{ top: (hi / span) * H + 17 }} />}
        {week.map((d, i) => {
          const top = ((hi - d.t_max) / span) * H;
          const height = Math.max(((d.t_max - d.t_min) / span) * H, 4);
          const wet = d.precip_mm >= 0.5;
          return (
            <Tooltip key={d.day} text={`${formatDay(d.day)}: ${deg(d.t_max)} / ${deg(d.t_min)}`}>
              <li className="grid justify-items-center gap-1 text-center">
                <span className="relative w-full" style={{ height: H + 34 }}>
                  <span className="absolute inset-x-0 text-xs font-semibold tabular-nums" style={{ top }}>{deg(d.t_max)}</span>
                  <span
                    className="week-bar absolute left-1/2 w-2.5 -translate-x-1/2 rounded-full bg-gradient-to-b from-signal to-[#5cc3dd]"
                    style={{ top: top + 17, height, animationDelay: `${i * 40}ms` }}
                  />
                  <span className="absolute inset-x-0 text-xs text-deep-ink-secondary tabular-nums" style={{ top: top + 19 + height }}>{deg(d.t_min)}</span>
                </span>
                <span className="text-xs font-semibold text-deep-ink-secondary">{weekday.format(new Date(`${d.day}T12:00:00Z`))}</span>
                <span className={cn('inline-flex h-4 items-center text-[0.65rem] whitespace-nowrap tabular-nums sm:text-[0.7rem]', wet ? 'text-[#86d6ea]' : 'text-transparent')}>
                  {wet ? `${Math.round(d.precip_mm)} ${t.mm}` : '·'}
                </span>
              </li>
            </Tooltip>
          );
        })}
      </ol>
    </figure>
  );
}

function Tile({ title, icon: Icon, children, href, cta }: { title: string; icon: LucideIcon; children: ReactNode; href: string; cta: string }) {
  return (
    <section className="grid content-start gap-4 rounded-surface border border-line bg-raised p-5 shadow-raised">
      <h2 className="flex items-center gap-2 text-xs font-bold tracking-[0.14em] text-ink-tertiary uppercase">
        <Icon className="size-4 text-accent" /> {title}
      </h2>
      <div className="grid gap-3">{children}</div>
      <Link href={href} className="mt-auto inline-flex items-center gap-1.5 text-sm font-bold text-accent hover:text-accent-bright">
        {cta} <ArrowRight className="size-4" />
      </Link>
    </section>
  );
}

function MySeason({ home }: { home: Home }) {
  const m = home.me;
  return (
    <Tile title={t.mySeason} icon={Trophy} href="/profile" cta={t.profile}>
      {m && m.games > 0 ? (
        <dl className="grid grid-cols-3 gap-3">
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-ink-tertiary">{t.place}</dt>
            <dd className="font-display text-3xl font-medium tabular-nums">{m.rank ?? '—'}</dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-ink-tertiary">{t.points}</dt>
            <dd className="font-display text-3xl font-medium tabular-nums">{formatPoints(m.points)}</dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-ink-tertiary">{plural(m.games, ...forms.games)}</dt>
            <dd className="font-display text-3xl font-medium tabular-nums">{m.games}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-ink-secondary">{t.noGames}</p>
      )}
      {home.lastGame && (
        <Link href={`/arena/games/${home.lastGame.id}`} className="grid gap-0.5 rounded-control bg-sunken px-3 py-2 text-sm hover:bg-lift">
          <span className="text-xs text-ink-tertiary">{t.lastGame(formatDate(home.lastGame.finished_at))}</span>
          <span className="flex items-center gap-2 font-semibold">
            <span className="truncate">{home.lastGame.title}</span>
            <span className="ml-auto flex shrink-0 items-center gap-1 text-xs font-normal text-ink-tertiary">
              <Users className="size-3.5" /> {home.lastGame.players}
            </span>
          </span>
          {home.lastGame.winner && (
            <span className="flex items-center gap-1 text-xs text-ink-secondary">
              <Crown className="size-3.5 text-gold" /> {home.lastGame.winner}
            </span>
          )}
        </Link>
      )}
    </Tile>
  );
}

function TopCard({ home }: { home: Home }) {
  return (
    <Tile title={t.seasonTop} icon={Crown} href="/arena" cta={t.seasonAll}>
      {home.top.length === 0 ? (
        <p className="text-sm text-ink-secondary">{t.topEmpty}</p>
      ) : (
        <RankTable rows={home.top.map((r) => ({ name: r.name, face: r, value: r.points, extra: '', me: r.me }))} />
      )}
    </Tile>
  );
}


function EventList({ events }: { events: EventItem[] }) {
  return (
    <ul className="stagger -mt-2 grid divide-y divide-line">
      {events.map((e) => (
        <li key={e.id}>
          <EventRow event={e} />
        </li>
      ))}
    </ul>
  );
}
