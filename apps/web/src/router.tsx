import {
  endgameLesson,
  isPuzzleTheme,
  isValidFen,
  SCOUT_SOURCES,
  type DrillMode,
  type PuzzleTheme,
  type RepertoireColor,
  type ScoutSource,
  type WeaknessKind,
} from '@sparring/shared';
import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { BoardPage } from './routes/BoardPage.js';
import { DrillPage } from './routes/DrillPage.js';
import { EndgamesPage } from './routes/EndgamesPage.js';
import { GamePage } from './routes/GamePage.js';
import { HomePage } from './routes/HomePage.js';
import { OpeningsPage } from './routes/OpeningsPage.js';
import { PlayerPage } from './routes/PlayerPage.js';
import { ProgressPage } from './routes/ProgressPage.js';
import { isWeaknessKind } from './players/weakness.js';
import type { TrapSide } from './openings/trap.js';
import { PlayPage } from './routes/PlayPage.js';
import { PuzzlesPage } from './routes/PuzzlesPage.js';
import { ScoutPage } from './routes/ScoutPage.js';
import { ScoutReportPage } from './routes/ScoutReportPage.js';
import { TrapsPage } from './routes/TrapsPage.js';
import { WeaknessPage } from './routes/WeaknessPage.js';
import { MicButton } from './voice/MicButton.js';
import { StopVoice } from './voice/StopVoice.js';

const rootRoute = createRootRoute({
  component: () => (
    <div className="min-h-dvh bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <Outlet />
      <MicButton />
      <StopVoice />
    </div>
  ),
});

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/play',
    component: PlayPage,
    validateSearch: (
      search: Record<string, unknown>,
    ): {
      fen?: string;
      revenge?: string;
      pitfall?: string;
      imitate?: string;
      opportunity?: 'on';
    } => ({
      ...(typeof search.fen === 'string' && isValidFen(search.fen) && { fen: search.fen }),
      ...(typeof search.revenge === 'string' &&
        /^(auto|[0-9a-f-]{36})$/.test(search.revenge) && { revenge: search.revenge }),
      ...(typeof search.pitfall === 'string' &&
        /^[0-9a-f-]{36}$/.test(search.pitfall) && { pitfall: search.pitfall }),
      ...(typeof search.imitate === 'string' &&
        /^[0-9a-f-]{36}$/.test(search.imitate) && { imitate: search.imitate }),
      ...(search.opportunity === 'on' && { opportunity: 'on' as const }),
    }),
  }),
  createRoute({ getParentRoute: () => rootRoute, path: '/board', component: BoardPage }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/openings',
    component: OpeningsPage,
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
    component: DrillPage,
    validateSearch: (
      search: Record<string, unknown>,
    ): { color: RepertoireColor; mode: DrillMode } => ({
      color: search.color === 'black' ? 'black' : 'white',
      mode: search.mode === 'learn' ? 'learn' : 'review',
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/openings/traps',
    component: TrapsPage,
    validateSearch: (search: Record<string, unknown>): { id?: string; side: TrapSide } => ({
      ...(typeof search.id === 'string' ? { id: search.id } : {}),
      side: search.side === 'avoid' ? 'avoid' : 'set',
    }),
  }),
  createRoute({ getParentRoute: () => rootRoute, path: '/u/$username', component: PlayerPage }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/u/$username/progress',
    component: ProgressPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/u/$username/weaknesses/$kind',
    component: WeaknessPage,
    validateSearch: (search: Record<string, unknown>): { key: string } => ({
      key: typeof search.key === 'string' ? search.key : '',
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/games/$id',
    component: GamePage,
    validateSearch: (search: Record<string, unknown>): { ply?: number } => {
      const ply = Number(search.ply);
      return Number.isInteger(ply) && ply > 0 ? { ply } : {};
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/puzzles',
    component: PuzzlesPage,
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
    component: ScoutPage,
    validateSearch: (
      search: Record<string, unknown>,
    ): { source?: ScoutSource; username?: string } => ({
      ...(SCOUT_SOURCES.includes(search.source as ScoutSource) && {
        source: search.source as ScoutSource,
      }),
      ...(typeof search.username === 'string' && { username: search.username.slice(0, 50) }),
    }),
  }),
  createRoute({ getParentRoute: () => rootRoute, path: '/scout/$id', component: ScoutReportPage }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/endgames',
    component: EndgamesPage,
    validateSearch: (search: Record<string, unknown>): { lesson?: string; own?: string } =>
      typeof search.lesson === 'string' && endgameLesson(search.lesson)
        ? { lesson: search.lesson }
        : typeof search.own === 'string' && /^[0-9a-f-]{36}$/.test(search.own)
          ? { own: search.own }
          : {},
  }),
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
