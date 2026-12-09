import type { SkillRepo } from '@sparring/db';
import { initialPlayRating, ratePlayedGame, type PlayEstimate } from '@sparring/shared';

export type EstimateRepo = Pick<SkillRepo, 'playRating' | 'savePlayRating'>;

/** Moves the estimate after a game against an engine level. */
export async function recordPlayedGame(
  repo: EstimateRepo,
  playerId: string,
  engineRating: number,
  result: 'win' | 'draw' | 'loss',
): Promise<void> {
  const { play, puzzle } = await repo.playRating(playerId);
  await repo.savePlayRating(
    playerId,
    ratePlayedGame(play ?? initialPlayRating(puzzle), engineRating, result),
  );
}

export const playEstimate = (
  play: { rating: number; deviation: number; games: number } | null,
): PlayEstimate | null =>
  play && play.games > 0
    ? {
        rating: Math.round(play.rating),
        deviation: Math.round(play.deviation),
        games: play.games,
      }
    : null;
