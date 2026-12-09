import { z } from 'zod';

export const VISION_GAMES = [
  { id: 'find-square', seconds: 30 },
  { id: 'name-square', seconds: 30 },
  { id: 'square-colour', seconds: 30 },
  { id: 'knight-route', seconds: 60 },
  { id: 'capture-pawns', seconds: 60 },
  { id: 'find-checks', seconds: 60 },
  { id: 'attacked-pieces', seconds: 60 },
  { id: 'read-move', seconds: 60 },
  { id: 'write-move', seconds: 60 },
] as const;

export type VisionGameId = (typeof VISION_GAMES)[number]['id'];

export const VISION_GAME_IDS = VISION_GAMES.map((g) => g.id) as [VisionGameId, ...VisionGameId[]];

export const visionGameSchema = z.enum(VISION_GAME_IDS);

export const isVisionGame = (id: string): id is VisionGameId =>
  (VISION_GAME_IDS as readonly string[]).includes(id);

export const visionSeconds = (game: VisionGameId) =>
  VISION_GAMES.find((g) => g.id === game)!.seconds;

// Three answers a second is past what a person keeps up for a whole game.
export const plausibleVisionScore = (game: VisionGameId, score: number) =>
  score <= visionSeconds(game) * 3;

export const visionScoreSchema = z.object({
  score: z.number().int().min(0).max(500),
  ms: z.number().int().min(0).max(120_000),
});
export type VisionScoreInput = z.infer<typeof visionScoreSchema>;

export interface VisionGameView {
  game: VisionGameId;
  best: number | null;
  last: number | null;
  plays: number;
}

export interface VisionView {
  games: VisionGameView[];
}

export interface VisionScoreResult extends VisionGameView {
  newBest: boolean;
}
