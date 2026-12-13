import type { PositionIndex } from '@sparring/db';
import {
  FROM_GAMES,
  FROM_GAMES_LIMIT,
  REPERTOIRE_COLORS,
  rebuildFromGames,
  type RebuildStore,
} from '@sparring/shared';

/**
 * Fills both colours of the repertoire with what the player's games play, keeping the player's
 * own picks; with `dropStarters`, starter moves the games never play go.
 */
export async function rebuildRepertoire(
  repo: Omit<RebuildStore, 'games'>,
  positions: Pick<PositionIndex, 'openingGames'>,
  playerId: string,
  dropStarters = false,
) {
  const store: RebuildStore = {
    ...repo,
    games: (id, color) =>
      positions.openingGames(id, color, { limit: FROM_GAMES_LIMIT, maxPlies: FROM_GAMES.maxPlies }),
  };
  for (const color of REPERTOIRE_COLORS) {
    await rebuildFromGames(store, playerId, color, { keep: true, dropStarters });
  }
}
