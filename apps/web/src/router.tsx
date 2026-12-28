import {
  isPuzzleTheme,
  openingById,
  SCOUT_SOURCES,
  type DrillMode,
  type PuzzleTheme,
  type RepertoireColor,
  type ScoutSource,
  type WeaknessKind,
} from '@sparring/shared';
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
} from '@tanstack/react-router';
import { parseAccountSearch, type AccountSearch } from './account/account.js';
import { parseConnectSearch, type ConnectSearch } from './account/connectApp.js';
import { AppShell } from './components/AppShell.js';
import { HomePage } from './routes/HomePage.js';
import { isWeaknessKind } from './players/weakness.js';
import { isPlayerTab, type PlayerTab } from './players/tabs.js';
import type { BoardSearch } from './game/boardLink.js';
import type { TrapSide } from './openings/trap.js';
import {
  CAMP_RATINGS,
  PROGRAM_STAGES,
  isCardId,
  isProgramShaped,
  type CampSearch,
} from './camp/search.js';
import { StopVoice } from './voice/StopVoice.js';
import { LazyMicButton } from './voice/LazyMicButton.js';

const rootRoute = createRootRoute({
  component: () => (
    <div className="min-h-dvh bg-page font-sans text-ink">
      <AppShell>
        <Outlet />
      </AppShell>
      <LazyMicButton />
      <StopVoice />
    </div>
  ),
});

function programStage({ program, stage }: Record<string, unknown>) {
  const known = PROGRAM_STAGES.find((s) => s === stage);
  return known && isProgramShaped(program) ? { program, stage: known } : {};
}

function mailTokenSearch(search: Record<string, unknown>): { token?: string } {
  return typeof search.token === 'string' ? { token: search.token } : {};
}

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/play',
    component: lazyRouteComponent(() => import('./routes/PlayPage.js'), 'PlayPage'),
    validateSearch: (
      search: Record<string, unknown>,
    ): {
      fen?: string;
      revenge?: string;
      jump?: 'on';
      pitfall?: string;
      imitate?: string;
      opportunity?: 'on';
      adaptive?: 'on';
      plan?: 'on';
    } => ({
      ...(typeof search.fen === 'string' && { fen: search.fen }),
      ...(typeof search.revenge === 'string' &&
        /^(auto|[0-9a-f-]{36})$/.test(search.revenge) && { revenge: search.revenge }),
      ...(search.jump === 'on' && { jump: 'on' as const }),
      ...(typeof search.pitfall === 'string' &&
        /^[0-9a-f-]{36}$/.test(search.pitfall) && { pitfall: search.pitfall }),
      ...(typeof search.imitate === 'string' &&
        /^[0-9a-f-]{36}$/.test(search.imitate) && { imitate: search.imitate }),
      ...(search.opportunity === 'on' && { opportunity: 'on' as const }),
      ...(search.adaptive === 'on' && { adaptive: 'on' as const }),
      ...(search.plan === 'on' && { plan: 'on' as const }),
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/start',
    component: lazyRouteComponent(() => import('./routes/StartPage.js'), 'StartPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/board',
    component: lazyRouteComponent(() => import('./routes/BoardPage.js'), 'BoardPage'),
    validateSearch: (search: Record<string, unknown>): BoardSearch => ({
      ...(typeof search.fen === 'string' && { fen: search.fen }),
      ...((search.side === 'white' || search.side === 'black') && { side: search.side }),
      ...(search.back === 'puzzle' && { back: 'puzzle' as const }),
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/openings',
    component: lazyRouteComponent(() => import('./routes/OpeningsPage.js'), 'OpeningsPage'),
    validateSearch: (
      search: Record<string, unknown>,
    ): { color: RepertoireColor; line?: string } => ({
      color: search.color === 'black' ? 'black' : 'white',
      ...(typeof search.line === 'string' && /^[a-h1-8qrbn,]+$/.test(search.line)
        ? { line: search.line }
        : {}),
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/openings/drill',
    component: lazyRouteComponent(() => import('./routes/DrillPage.js'), 'DrillPage'),
    validateSearch: (
      search: Record<string, unknown>,
    ): { color: RepertoireColor; mode: DrillMode; program?: string } => ({
      color: search.color === 'black' ? 'black' : 'white',
      mode: search.mode === 'learn' || search.mode === 'fixes' ? search.mode : 'review',
      ...(isProgramShaped(search.program) ? { program: search.program } : {}),
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/camp',
    component: lazyRouteComponent(() => import('./routes/CampPage.js'), 'CampPage'),
    validateSearch: (search: Record<string, unknown>): CampSearch => ({
      color: search.color === 'black' ? 'black' : 'white',
      personality: search.personality === 'limited' ? 'limited' : 'human',
      ...(typeof search.opening === 'string' && openingById(search.opening)
        ? { opening: search.opening }
        : {}),
      ...(isCardId(search.review) ? { review: search.review } : {}),
      ...programStage(search),
      ...((CAMP_RATINGS as readonly unknown[]).includes(search.elo)
        ? { elo: search.elo as number }
        : {}),
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/openings/traps',
    component: lazyRouteComponent(() => import('./routes/TrapsPage.js'), 'TrapsPage'),
    validateSearch: (search: Record<string, unknown>): { id?: string; side: TrapSide } => ({
      ...(typeof search.id === 'string' ? { id: search.id } : {}),
      side: search.side === 'avoid' ? 'avoid' : 'set',
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/u/$handle',
    validateSearch: (search: Record<string, unknown>): { tab?: PlayerTab } =>
      isPlayerTab(search.tab) && search.tab !== 'overview' ? { tab: search.tab } : {},
    component: lazyRouteComponent(() => import('./routes/PlayerPage.js'), 'PlayerPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/u/$handle/progress',
    component: lazyRouteComponent(() => import('./routes/ProgressPage.js'), 'ProgressPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/u/$handle/weaknesses/$kind',
    component: lazyRouteComponent(() => import('./routes/WeaknessPage.js'), 'WeaknessPage'),
    validateSearch: (search: Record<string, unknown>): { key: string } => ({
      key: typeof search.key === 'string' ? search.key : '',
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/games/$id',
    component: lazyRouteComponent(() => import('./routes/GamePage.js'), 'GamePage'),
    validateSearch: (search: Record<string, unknown>): { ply?: number; moment?: 'first' } => {
      const ply = Number(search.ply);
      if (Number.isInteger(ply) && ply > 0) return { ply };
      return search.moment === 'first' ? { moment: 'first' } : {};
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/puzzles',
    component: lazyRouteComponent(() => import('./routes/PuzzlesPage.js'), 'PuzzlesPage'),
    validateSearch: (
      search: Record<string, unknown>,
    ): { kind?: WeaknessKind; key?: string; theme?: PuzzleTheme } =>
      isPuzzleTheme(search.theme)
        ? { theme: search.theme }
        : isWeaknessKind(search.kind)
          ? { kind: search.kind, key: typeof search.key === 'string' ? search.key : '' }
          : {},
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/scout',
    component: lazyRouteComponent(() => import('./routes/ScoutPage.js'), 'ScoutPage'),
    validateSearch: (
      search: Record<string, unknown>,
    ): { source?: ScoutSource; username?: string } => ({
      ...(SCOUT_SOURCES.includes(search.source as ScoutSource) && {
        source: search.source as ScoutSource,
      }),
      ...(typeof search.username === 'string' && { username: search.username.slice(0, 50) }),
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/scout/$id',
    component: lazyRouteComponent(() => import('./routes/ScoutReportPage.js'), 'ScoutReportPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/learn',
    component: lazyRouteComponent(() => import('./routes/learn/LearnPage.js'), 'LearnPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/learn/openings',
    component: lazyRouteComponent(() => import('./routes/learn/StartersPage.js'), 'StartersPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/learn/online',
    component: lazyRouteComponent(() => import('./routes/learn/OnlinePage.js'), 'OnlinePage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/learn/vision',
    component: lazyRouteComponent(() => import('./routes/learn/VisionPage.js'), 'VisionPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/learn/vision/$game',
    component: lazyRouteComponent(
      () => import('./routes/learn/VisionGamePage.js'),
      'VisionGamePage',
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/learn/$id',
    component: lazyRouteComponent(() => import('./routes/learn/LessonPage.js'), 'LessonPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/review',
    component: lazyRouteComponent(() => import('./routes/ReviewPage.js'), 'ReviewPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/endgames',
    component: lazyRouteComponent(() => import('./routes/EndgamesPage.js'), 'EndgamesPage'),
    validateSearch: (
      search: Record<string, unknown>,
    ): { lesson?: string; own?: string; next?: 'on' } => ({
      ...(search.next === 'on' && { next: 'on' as const }),
      ...(typeof search.lesson === 'string' &&
        /^[a-z-]+$/.test(search.lesson) && { lesson: search.lesson }),
      ...(typeof search.own === 'string' &&
        /^[0-9a-f-]{36}$/.test(search.own) && { own: search.own }),
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/account',
    component: lazyRouteComponent(() => import('./routes/AccountPage.js'), 'AccountPage'),
    validateSearch: (search: Record<string, unknown>): AccountSearch => parseAccountSearch(search),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/privacy',
    component: lazyRouteComponent(() => import('./routes/PrivacyPage.js'), 'PrivacyPage'),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/connect-app',
    component: lazyRouteComponent(() => import('./routes/ConnectAppPage.js'), 'ConnectAppPage'),
    validateSearch: (search: Record<string, unknown>): ConnectSearch => parseConnectSearch(search),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/account/verify',
    component: lazyRouteComponent(() => import('./routes/VerifyEmailPage.js'), 'VerifyEmailPage'),
    validateSearch: mailTokenSearch,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/account/email',
    component: lazyRouteComponent(() => import('./routes/VerifyEmailPage.js'), 'ConfirmEmailPage'),
    validateSearch: mailTokenSearch,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/account/reset',
    component: lazyRouteComponent(
      () => import('./routes/ResetPasswordPage.js'),
      'ResetPasswordPage',
    ),
    validateSearch: mailTokenSearch,
  }),
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
