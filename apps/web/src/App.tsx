import { Button } from './ui/button';
import { Card } from './ui/card';
import { cn } from './ui/cn';
import { Menu, MenuContent, MenuItem, MenuPortal, MenuTrigger } from './ui/menu';
import { BookOpen, CalendarDays, CloudSun, ExternalLink, FolderOpen, Gamepad2, Heart, Home, Megaphone, MoreHorizontal, Settings2, Trophy, UserRound, type LucideIcon } from 'lucide-react';
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Redirect, Route, Router, Switch, useLocation, useSearch } from 'wouter';
import { PLAYER_TOKEN } from '@hgmk/protocol';
import type { Me } from './api';
import { auth, providerUrl, type AccountInfo } from './lib/auth';
import { hostOf, useSite } from './lib/site';
import { fetchMe } from './lib/me';
import { useTransitionLocation } from './lib/transition-location';
import { PlayerAvatar } from './identity';
import { setPlayerToken } from './lib/player';
import {
  AdminPage,
  ArenaPage,
  EventPage,
  EventsPage,
  GamePage,
  HomePage,
  HostPage,
  InfoPage,
  LeaguePage,
  MaterialsPage,
  NewsPage,
  PlayEntry,
  PlayPage,
  PracticePage,
  preloadPath,
  PrivacyPage,
  PrivacyText,
  ProfilePage,
  QuizEditor,
  TopPage,
  ValentineShow,
  ValentinesPage,
} from './screens';
import { SkipLink } from './skip-link';
import { valentines as vt } from './i18n/uk.valentines';
import { Wordmark } from './brand';
import { shell, signIn as si, sitePages } from './i18n/uk';
import { ProviderDoor, SignInScreen, TokenForm } from './ui/sign-in';
import { prefetch, usePending } from './lib/data';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Loading, SessionContext } from './ui';
import { LoginBackdrop } from './LoginBackdrop';
import { nav as navText } from './i18n/uk';

const isAdminPath = (l: string) => l.startsWith('/admin') || l.startsWith('/host/');
/** The admin screens a sign-in leads back to; `/login` itself leads to the admin view. */
const returnPath = (l: string) => (isAdminPath(l) ? l : '/admin');

/**
 * Root. Players have no email or password: profile = name, colour, avatar, its
 * key in localStorage. QR play (`/play`) waits for nothing. Sign-in (a local
 * token or one OIDC provider) is admin-only, for management and the projector.
 */
export function App({ initial }: { initial?: Initial | undefined }) {
  const [me, setMe] = useState<Me | null>(initial?.me ?? null);
  const [failed, setFailed] = useState(initial?.failed ?? false);
  const reload = useCallback(
    () =>
      fetchMe().then(
        (m) => {
          setMe(m);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [],
  );
  const [location] = useLocation();
  const search = useSearch();
  const site = useSite();
  const inGame = location === '/play' || location.startsWith('/play/');
  // main.tsx brought the session with the first frame; ask again only on later moves.
  const seeded = useRef(initial !== undefined);
  // From game to portal: the profile may have just been created on the game screen.
  useEffect(() => {
    if (seeded.current) {
      seeded.current = false;
      return;
    }
    if (!inGame) void reload();
  }, [reload, inGame]);

  if (location === '/play/top') return <TopPage />;
  if (location.startsWith('/play/top/')) return <TopPage quizId={location.slice('/play/top/'.length)} />;
  if (location === '/play') return <PlayEntry fallback={<PlayPage />} />;
  if (inGame) return <PlayPage />;
  if (location === '/link') return <LinkDevice />;

  if (failed) return <Centered title={site.name}>{shell.serverDown}</Centered>;
  if (!me) return <Splash />;

  // Players need no sign-in: the login screen is only on the host's paths, `/login` and a provider's refusal.
  const refusal = new URLSearchParams(search).get('login') === 'failed';
  if (!me.admin && (isAdminPath(location) || location === '/login' || refusal))
    return <AdminLogin returnTo={returnPath(location)} refusal={refusal ? new URLSearchParams(search).get('reason') ?? '' : null} reload={reload} />;

  // Privacy policy is readable without a profile.
  if (!me.player && location === '/privacy')
    return (
      <main className="mx-auto grid max-w-3xl gap-6 px-4 py-10">
        <Wordmark />
        <h1 className="font-display text-3xl font-medium tracking-tight">{sitePages.privacyTitle}</h1>
        <PrivacyText />
        <a href="/" className="text-sm font-semibold text-accent">{sitePages.back}</a>
      </main>
    );

  // QR in the video points to root: with exactly one game running, a newcomer lands
  // straight on its screen (ready name + "Play"), skipping the portal.
  if (!me.player && !me.admin && location === '/' && me.sections.play) return <Redirect to="/play" replace />;
  if (!me.player && !me.admin && location === '/' && me.live.length === 1) return <Redirect to={`/play/${me.live[0]}`} replace />;

  // The portal is open without a profile: it is made in Profile or on the game screen.

  return (
    <SessionContext.Provider value={{ me, reload }}>
      <Switch>
        <Route path="/host/valentines">
          <Suspense fallback={<Splash />}>
            <ValentineShow />
          </Suspense>
        </Route>
        <Route path="/host/:gameId">
          {(p) => (
            <Suspense fallback={<Splash />}>
              <HostPage gameId={p.gameId} />
            </Suspense>
          )}
        </Route>
        <Route>
          <Shell me={me}>
            <Suspense fallback={<Loading rows={4} />}>
            <Switch>
              <Route path="/" component={HomePage} />
              <Route path="/login">
                <Redirect to={me.admin ? '/admin' : '/'} />
              </Route>
              <Route path="/arena" component={ArenaPage} />
              <Route path="/arena/games/:id">{(p) => <GamePage id={p.id} />}</Route>
              <Route path="/arena/events/:id">{(p) => <EventPage id={p.id} />}</Route>
              <Route path="/arena/practice/:id">{(p) => <PracticePage id={p.id} />}</Route>
              <Route path="/league" component={LeaguePage} />
              <Route path="/news" component={NewsPage} />
              <Route path="/events" component={EventsPage} />
              <Route path="/info">{() => <InfoPage />}</Route>
              <Route path="/info/:slug">{(p) => <InfoPage slug={p.slug} />}</Route>
              <Route path="/materials" component={MaterialsPage} />
              <Route path="/valentines" component={ValentinesPage} />
              <Route path="/profile" component={ProfilePage} />
              <Route path="/privacy" component={PrivacyPage} />
              {me.admin && <Route path="/admin" component={AdminPage} />}
              {me.admin && <Route path="/admin/:tab" component={AdminPage} />}
              {me.admin && <Route path="/admin/quizzes/:id">{(p) => <QuizEditor id={p.id} />}</Route>}
              <Route>
                <NotFound />
              </Route>
            </Switch>
            </Suspense>
          </Shell>
        </Route>
      </Switch>
    </SessionContext.Provider>
  );
}

/** The session main.tsx fetched beside the first screen's chunks (none on game paths). */
type Initial = { me: Me | null; failed: boolean };

/** The root chunk: motion follows the person's reduced-motion setting everywhere. */
export default function Root({ initial }: { initial?: Initial | undefined }) {
  return (
    <MotionConfig reducedMotion="user">
      <Router hook={useTransitionLocation}>
        <Suspense fallback={<Splash />}>
          <App initial={initial} />
        </Suspense>
      </Router>
    </MotionConfig>
  );
}

/** Profile transfer: the QR on another phone's profile leads to `/link#<key>`. */
function LinkDevice() {
  useEffect(() => {
    const t = window.location.hash.slice(1);
    if (PLAYER_TOKEN.test(t)) setPlayerToken(t);
    window.location.replace('/profile');
  }, []);
  return <Splash />;
}

type NavItem = { href: string; label: string; icon: LucideIcon; match: (l: string) => boolean; api?: string; section?: keyof Me['sections'] };

const NAV: NavItem[] = [
  { href: '/', api: '/api/home', label: navText.home, icon: Home, match: (l) => l === '/' },
  { href: '/valentines', api: '/api/valentines', label: vt.nav, icon: Heart, match: (l) => l.startsWith('/valentines'), section: 'valentines' },
  { href: '/arena', api: '/api/arena/practice', label: navText.arena, icon: Trophy, match: (l) => l.startsWith('/arena') },
  { href: '/league', api: '/api/league', label: navText.league, icon: CloudSun, match: (l) => l.startsWith('/league') },
  { href: '/events', api: '/api/events', label: navText.events, icon: CalendarDays, match: (l) => l.startsWith('/events'), section: 'events' },
  { href: '/news', api: '/api/posts', label: navText.news, icon: Megaphone, match: (l) => l.startsWith('/news'), section: 'news' },
  { href: '/info', api: '/api/pages', label: navText.info, icon: BookOpen, match: (l) => l.startsWith('/info'), section: 'info' },
  { href: '/materials', api: '/api/materials', label: navText.materials, icon: FolderOpen, match: (l) => l.startsWith('/materials'), section: 'materials' },
];
const ADMIN_NAV: NavItem = { href: '/admin', label: navText.admin, icon: Settings2, match: (l) => l.startsWith('/admin') };
/** Items that fit the phone bottom bar; the rest go under "More". */
const TAB_COUNT = 5;

function Shell({ me, children }: { me: Me; children: ReactNode }) {
  const [location] = useLocation();
  const site = useSite();
  // An empty section in the menu is a door to nowhere; it appears once it has content.
  const open = NAV.filter((n) => !n.section || me.sections[n.section as keyof Me['sections']]);
  const nav = me.admin ? [...open, ADMIN_NAV] : open;
  const overflow = nav.length > TAB_COUNT;
  const tabs = overflow ? nav.slice(0, TAB_COUNT - 1) : nav;
  const more = overflow ? nav.slice(TAB_COUNT - 1) : [];
  const moreActive = more.some((n) => n.match(location)) || location.startsWith('/profile');
  // Braces required: in recent Chrome scrollTo returns a Promise, and React would
  // take it for a cleanup function, crashing on every navigation.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location]);

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr_auto]">
      <SkipLink />
      <header className="sticky top-0 z-30 border-b border-line bg-page/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 lg:h-16">
          <Link href="/" className="shrink-0" aria-label={shell.toHome(site.wordmark.filter(Boolean).join(' '))}>{/* the visible words first (WCAG 2.5.3) */}
            <Wordmark />
          </Link>
          <nav className="ml-4 hidden min-w-0 items-center gap-0.5 lg:flex" aria-label={navText.sections}>
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={n.match(location) ? 'page' : undefined}
                onPointerEnter={() => {
                  if (n.api) prefetch(n.api);
                  preloadPath(n.href);
                }}
                className={cn(
                  'relative rounded-control px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors duration-200',
                  n.match(location) ? 'text-ink' : 'text-ink-tertiary hover:bg-lift hover:text-ink',
                )}
              >
                {n.label}
                {n.match(location) && (
                  <motion.span layoutId="nav-underline" transition={SPRING} className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-accent" />
                )}
              </Link>
            ))}
          </nav>
          <span className="grow" />
          <PinButton />
          {!me.player && (
            <Link href="/profile" title={navText.profile} className="grid size-9 shrink-0 place-items-center rounded-full bg-chip text-ink-secondary ring-1 ring-line hover:ring-line-strong">
              <UserRound className="size-4" />
            </Link>
          )}
          {me.player && (
            <Link
              href="/profile"
              title={navText.profileOf(me.player.name)}
              className={cn(
                'shrink-0 rounded-full ring-2 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                location.startsWith('/profile') ? 'ring-accent' : 'ring-transparent hover:ring-line-strong',
              )}
            >
              <PlayerAvatar color={me.player.color} avatar={me.player.avatar} size={36} />
            </Link>
          )}
        </div>
        <Progress />
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl min-w-0 px-4 pt-6 pb-28 sm:pt-10 lg:pb-20">
        <motion.div
          key={location.split('/')[1] === 'info' ? '/info' : location}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: EASE }}
          className="grid min-w-0 content-start gap-10"
        >
          {children}
        </motion.div>
      </main>

      <footer className="border-t border-line pb-24 lg:pb-0">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-6 text-sm text-ink-tertiary">
          <Wordmark small />
          <p className="grow basis-64 text-pretty">{site.about || site.description}</p>
          {site.website && (
            <a className="inline-flex items-center gap-1 font-semibold text-accent hover:text-accent-bright" href={site.website} target="_blank" rel="noreferrer">
              {hostOf(site.website)} <ExternalLink className="size-3.5" />
            </a>
          )}
          <Link className="font-semibold hover:text-ink" href="/privacy">
            {shell.privacy}
          </Link>
          <a className="font-semibold hover:text-ink" href="/third-party-licenses.txt">
            Licences
          </a>
        </div>
      </footer>

      <nav
        aria-label={navText.sections}
        style={{ gridTemplateColumns: `repeat(${tabs.length + (more.length ? 1 : 0)}, minmax(0, 1fr))` }}
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-raised/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        {tabs.map((n) => (
          <TabLink key={n.href} item={n} active={n.match(location)} />
        ))}
        {more.length > 0 && (
        <Menu>
          <MenuTrigger className={cn('grid justify-items-center gap-0.5 py-2 text-[0.7rem] font-semibold outline-none', moreActive ? 'text-accent' : 'text-ink-tertiary')}>
            <MoreHorizontal className="size-5" strokeWidth={moreActive ? 2.25 : 1.75} />
            {navText.more}
          </MenuTrigger>
          <MenuPortal>
            <MenuContent side="top" align="end" className="min-w-52">
              {more.map((n) => (
                <MenuItem key={n.href} asChild>
                  <Link href={n.href} className={cn('flex items-center gap-2.5', n.match(location) && 'font-semibold text-accent')}>
                    <n.icon className="size-4" /> {n.label}
                  </Link>
                </MenuItem>
              ))}
              <MenuItem asChild>
                <Link href="/profile" className="flex items-center gap-2.5">
                  <UserRound className="size-4" /> {navText.profile}
                </Link>
              </MenuItem>
            </MenuContent>
          </MenuPortal>
        </Menu>
        )}
      </nav>
    </div>
  );
}

function TabLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      onPointerDown={() => {
        if (item.api) prefetch(item.api);
        preloadPath(item.href);
      }}
      className={cn('grid justify-items-center gap-0.5 py-2 text-[0.7rem] font-semibold transition-colors', active ? 'text-accent' : 'text-ink-tertiary')}
    >
      <span className="relative grid h-7 w-14 place-items-center">
        {active && <motion.span layoutId="tab-pill" transition={SPRING} className="absolute inset-0 rounded-full bg-accent/12" />}
        <item.icon className="relative size-5" strokeWidth={active ? 2.25 : 1.75} />
      </span>
      {item.label}
    </Link>
  );
}

const EASE = [0.22, 1, 0.36, 1] as const;
const SPRING = { type: 'spring', stiffness: 500, damping: 40, mass: 0.8 } as const;

/**
 * Thin bar under the header while loading. Delayed (fast responses don't
 * flash) and runs to the end before disappearing.
 */
function Progress() {
  const busy = usePending();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!busy) return setShown(false);
    const t = setTimeout(() => setShown(true), 150);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          className="absolute inset-x-0 -bottom-px h-0.5 origin-left bg-accent"
          initial={{ scaleX: 0, opacity: 1 }}
          animate={{ scaleX: 0.85, transition: { duration: 2.5, ease: [0.1, 0.6, 0.3, 1] } }}
          exit={{ scaleX: 1, opacity: 0, transition: { duration: 0.3 } }}
        />
      )}
    </AnimatePresence>
  );
}

/** First session request: the mark fades in only if the wait is noticeable. */
function Splash() {
  return (
    <main className="grid min-h-dvh place-items-center">
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3, duration: 0.4, ease: EASE }}>
        <Wordmark />
      </motion.div>
    </main>
  );
}

/** The site's main action is yellow: "a game is on now". */
function PinButton({ className }: { className?: string }) {
  return (
    <Link
      href="/play"
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control bg-signal px-3 text-sm font-bold text-on-signal transition hover:brightness-105 active:translate-y-px',
        className,
      )}
    >
      <Gamepad2 className="size-4" /> {navText.pin}<span className="hidden sm:inline">{navText.pinMore}</span>
    </Link>
  );
}

function Centered({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh content-center justify-items-center gap-8 p-4">
      <Wordmark />
      <Card className="w-full max-w-md">
        {title && <h1 className="mb-4 font-display text-xl font-medium tracking-tight">{title}</h1>}
        {children}
      </Card>
    </main>
  );
}

/**
 * Admin view and projector: a signed-in admin only. Token mode asks for ADMIN_TOKEN; OIDC mode has one provider
 * button; a provider's refusal comes back as `?login=failed&reason=…`; a signed-in non-admin sees "no access".
 */
function AdminLogin({ returnTo, refusal, reload }: { returnTo: string; refusal: string | null; reload: () => Promise<void> }) {
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [, navigate] = useLocation();
  useEffect(() => {
    void auth.me().then(setInfo, () => setFailed(true));
  }, []);
  const signedIn = async () => {
    await reload();
    navigate(returnTo, { replace: true });
  };
  const unavailable = failed || info?.signIn === 'unavailable';
  // With a provider and nothing to explain: straight to its sign-in page. A refusal waits for a click, so no loop.
  const handOver = info?.auth.mode === 'oidc' && !info.user && !unavailable && refusal === null ? providerUrl(info.auth.start, returnTo) : null;
  useEffect(() => {
    if (handOver) window.location.replace(handOver);
  }, [handOver]);
  const notice = unavailable
    ? { tone: 'error' as const, text: si.unavailable }
    : refusal !== null && !info?.user
      ? { tone: 'error' as const, text: si.refused(refusal) }
      : null;

  let door: ReactNode = null;
  if (info?.user)
    door = (
      <div className="grid gap-4">
        <p className="text-sm text-ink-secondary">
          {si.signedInAs} <strong className="text-ink">{info.user.email}</strong>, {si.noAccess}
        </p>
        <Button className="h-11 w-full" onClick={() => void auth.signOut().finally(() => window.location.assign('/'))}>
          {si.signOut}
        </Button>
      </div>
    );
  else if (info?.auth.mode === 'token') door = <TokenForm signIn={auth.signInWithToken} onSignedIn={signedIn} strings={si} />;
  else if (info?.auth.mode === 'oidc')
    door = <ProviderDoor href={providerUrl(info.auth.start, returnTo)} label={info.auth.label} strings={si} disabled={unavailable} />;

  if (handOver || (!info && !failed && refusal === null)) return <Splash />;

  return (
    <SignInScreen
      backdrop={<LoginBackdrop />}
      brand={<Wordmark />}
      title={si.title}
      lede={si.lede}
      notice={notice}
      loading={!info && !failed}
      loadingLabel={si.loading}
      footer={
        <Link href="/" className="font-semibold text-accent hover:text-accent-bright">
          {si.toPortal}
        </Link>
      }
    >
      {door}
    </SignInScreen>
  );
}

function NotFound() {
  return (
    <div className="grid justify-items-start gap-4 py-10">
      <p className="font-display text-6xl font-medium text-ink-muted">404</p>
      <h1 className="font-display text-2xl font-medium tracking-tight">{shell.notFound}</h1>
      <Link href="/" className="font-semibold text-accent hover:text-accent-bright">
        {shell.notFoundHome}
      </Link>
    </div>
  );
}
