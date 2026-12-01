import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { BoardPage } from './routes/BoardPage.js';
import { GamePage } from './routes/GamePage.js';
import { HomePage } from './routes/HomePage.js';
import { PlayerPage } from './routes/PlayerPage.js';
import { PlayPage } from './routes/PlayPage.js';
import { PuzzlesPage } from './routes/PuzzlesPage.js';

const rootRoute = createRootRoute({
  component: () => (
    <div className="min-h-dvh bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <Outlet />
    </div>
  ),
});

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/play', component: PlayPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/board', component: BoardPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/u/$username', component: PlayerPage }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/games/$id',
    component: GamePage,
    validateSearch: (search: Record<string, unknown>): { ply?: number } => {
      const ply = Number(search.ply);
      return Number.isInteger(ply) && ply > 0 ? { ply } : {};
    },
  }),
  createRoute({ getParentRoute: () => rootRoute, path: '/puzzles', component: PuzzlesPage }),
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
