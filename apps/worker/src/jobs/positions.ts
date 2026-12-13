import type { PositionIndex } from '@sparring/db';
import { openingPositions } from '@sparring/shared';

const BATCH = 50;

/** Fills the opening positions of every game not indexed yet; how many games it read, and whose. */
export async function indexPositions(
  index: Pick<PositionIndex, 'unindexedGames' | 'savePositions'>,
) {
  let total = 0;
  const players = new Set<string>();
  for (;;) {
    const games = await index.unindexedGames(BATCH);
    for (const game of games) {
      await index.savePositions(game, openingPositions(game.pgn));
      players.add(game.playerId);
    }
    total += games.length;
    if (games.length < BATCH) return { indexed: total, players: [...players] };
  }
}
