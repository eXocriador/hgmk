import { lazyScreen, type LazyScreen } from './lib/screen';

// Every screen is its own chunk, the root included: the entry holds React, the API client and the start-up in
// main.tsx, which fetches the path's chunks beside its data. A new screen is a line here and, for a top-level path,
// a prefix in apps/api `CLIENT_ROUTES`.
export const Root = lazyScreen(() => import('./App'));
export const HomePage = lazyScreen(async () => ({ default: (await import('./pages/HomePage')).HomePage }));
export const ArenaPage = lazyScreen(async () => ({ default: (await import('./pages/ArenaPage')).ArenaPage }));
export const GamePage = lazyScreen(async () => ({ default: (await import('./pages/GamePage')).GamePage }));
export const EventPage = lazyScreen(async () => ({ default: (await import('./pages/EventPage')).EventPage }));
export const PracticePage = lazyScreen(async () => ({ default: (await import('./pages/PracticePage')).PracticePage }));
export const LeaguePage = lazyScreen(async () => ({ default: (await import('./pages/LeaguePage')).LeaguePage }));
export const NewsPage = lazyScreen(async () => ({ default: (await import('./pages/NewsPage')).NewsPage }));
export const EventsPage = lazyScreen(async () => ({ default: (await import('./pages/EventsPage')).EventsPage }));
export const InfoPage = lazyScreen(async () => ({ default: (await import('./pages/InfoPage')).InfoPage }));
export const MaterialsPage = lazyScreen(async () => ({ default: (await import('./pages/MaterialsPage')).MaterialsPage }));
export const ValentinesPage = lazyScreen(async () => ({ default: (await import('./pages/ValentinesPage')).ValentinesPage }));
export const ProfilePage = lazyScreen(async () => ({ default: (await import('./pages/ProfilePage')).ProfilePage }));
export const PrivacyPage = lazyScreen(async () => ({ default: (await import('./pages/PrivacyPage')).PrivacyPage }));
export const PrivacyText = lazyScreen(async () => ({ default: (await import('./pages/PrivacyPage')).PrivacyText }));
export const PlayPage = lazyScreen(async () => ({ default: (await import('./arena/PlayPage')).PlayPage }));
export const PlayEntry = lazyScreen(async () => ({ default: (await import('./arena/SoloPlay')).PlayEntry }));
export const TopPage = lazyScreen<{ quizId?: string }>(async () => ({ default: (await import('./arena/SoloPlay')).TopPage }));
// Admin- and projector-only screens: fetched only for an admin, never with the player's pages.
export const AdminPage = lazyScreen(async () => ({ default: (await import('./admin/AdminPage')).AdminPage }));
export const QuizEditor = lazyScreen(async () => ({ default: (await import('./admin/QuizEditor')).QuizEditor }));
export const HostPage = lazyScreen(async () => ({ default: (await import('./arena/HostPage')).HostPage }));
export const ValentineShow = lazyScreen(async () => ({ default: (await import('./admin/ValentineShow')).ValentineShow }));

type Screen = Pick<LazyScreen<object>, 'preload'>;

/** The portal's top-level pages and the data each draws first (the same URLs as the nav's hover prefetch). */
const PAGES: Record<string, { screen: Screen; data?: string }> = {
  '/': { screen: HomePage, data: '/api/home' },
  '/arena': { screen: ArenaPage, data: '/api/arena/practice' },
  '/league': { screen: LeaguePage, data: '/api/league' },
  '/events': { screen: EventsPage, data: '/api/events' },
  '/news': { screen: NewsPage, data: '/api/posts' },
  '/info': { screen: InfoPage, data: '/api/pages' },
  '/materials': { screen: MaterialsPage, data: '/api/materials' },
  '/valentines': { screen: ValentinesPage, data: '/api/valentines' },
  '/profile': { screen: ProfilePage },
  '/privacy': { screen: PrivacyPage },
};

/** What the first frame of a path needs: its screens, its data, and whether it waits for the session. */
export function firstFrame(path: string): { screens: Screen[]; data?: string | undefined; session: boolean; admin: Screen[] } {
  if (path === '/play/top' || path.startsWith('/play/top/')) return { screens: [TopPage], session: false, admin: [] };
  if (path === '/play') return { screens: [PlayEntry, PlayPage], session: false, admin: [] };
  if (path.startsWith('/play/')) return { screens: [PlayPage], session: false, admin: [] };
  if (path === '/link') return { screens: [], session: false, admin: [] };
  if (path === '/host/valentines') return { screens: [], session: true, admin: [ValentineShow] };
  if (path.startsWith('/host/')) return { screens: [], session: true, admin: [HostPage] };
  if (path.startsWith('/admin/quizzes/')) return { screens: [], session: true, admin: [QuizEditor] };
  if (path === '/admin' || path.startsWith('/admin/')) return { screens: [], session: true, admin: [AdminPage] };
  if (path === '/login') return { screens: [HomePage], data: '/api/home', session: true, admin: [AdminPage] };
  if (path === '/privacy') return { screens: [PrivacyPage, PrivacyText], data: '/api/site/privacy', session: true, admin: [] };
  if (path.startsWith('/arena/games/')) return { screens: [GamePage], session: true, admin: [] };
  if (path.startsWith('/arena/events/')) return { screens: [EventPage], session: true, admin: [] };
  if (path.startsWith('/arena/practice/')) return { screens: [PracticePage], session: true, admin: [] };
  if (path.startsWith('/info/')) return { screens: [InfoPage], session: true, admin: [] };
  const page = PAGES[path];
  return { screens: page ? [page.screen] : [], data: page?.data, session: true, admin: [] };
}

/** A link about to be followed (hover, press): its screens, so the switch never waits on a chunk. */
export function preloadPath(href: string) {
  for (const screen of firstFrame(href).screens) void screen.preload().catch(() => undefined);
}

/** Once the first screen is drawn: the player's other screens, so a tap never waits on a chunk. */
export function preloadNeighbours(admin: boolean) {
  const screens: Screen[] = [...Object.values(PAGES).map((p) => p.screen), GamePage, EventPage, PracticePage, PrivacyText, PlayEntry, PlayPage, TopPage];
  if (admin) screens.push(AdminPage, QuizEditor, HostPage, ValentineShow);
  for (const screen of screens) void screen.preload().catch(() => undefined);
}
