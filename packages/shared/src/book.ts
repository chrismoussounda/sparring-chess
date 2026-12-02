import { z } from 'zod';
import type { GamePosition } from './games/positions.js';
import type { RepertoireColor, RepertoireMove } from './repertoire.js';

/**
 * Where a game left the repertoire: `you` played another move than your prepared one,
 * `opponent` played a reply you had not prepared, `end` means your preparation stopped there,
 * `stayed` means the game never left it.
 */
export type BookExitKind = 'you' | 'opponent' | 'end' | 'stayed';

export interface BookExit {
  kind: BookExitKind;
  /** 1-based ply of the move that left the repertoire; the last ply checked for `stayed`. */
  ply: number;
  position: string;
  played: { uci: string; san: string } | null;
  prepared: { uci: string; san: string }[];
  /** UCI moves from the start up to the exit position. */
  line: string[];
}

export function bookExit(
  color: RepertoireColor,
  plies: readonly GamePosition[],
  repertoire: readonly RepertoireMove[],
): BookExit | null {
  if (repertoire.length === 0 || plies.length === 0) return null;
  const byPosition = new Map<string, RepertoireMove[]>();
  for (const move of repertoire) {
    byPosition.set(move.position, [...(byPosition.get(move.position) ?? []), move]);
  }
  const line: string[] = [];
  for (const step of plies) {
    const options = byPosition.get(step.position) ?? [];
    if (!options.some((move) => move.uci === step.uci)) {
      const mine = (step.ply % 2 === 1) === (color === 'white');
      return {
        kind: options.length === 0 ? 'end' : mine ? 'you' : 'opponent',
        ply: step.ply,
        position: step.position,
        played: { uci: step.uci, san: step.san },
        prepared: options.map(({ uci, san }) => ({ uci, san })),
        line,
      };
    }
    line.push(step.uci);
  }
  const last = plies.at(-1)!;
  return {
    kind: 'stayed',
    ply: last.ply,
    position: last.position,
    played: null,
    prepared: [],
    line,
  };
}

export const moveNumber = (ply: number) => Math.ceil(ply / 2);

/** "Italian Game: Giuoco Piano" → "Italian Game". */
export const openingFamily = (name: string | null) => name?.split(':')[0]?.trim() || null;

export interface BookOpening {
  color: RepertoireColor;
  name: string;
  games: number;
  /** Average move number where the game left the repertoire, games that stayed in it left out. */
  averageMove: number | null;
  you: number;
  opponent: number;
  end: number;
  stayed: number;
}

export function bookSummary(
  games: readonly { color: RepertoireColor; openingName: string | null; exit: BookExit }[],
): BookOpening[] {
  const groups = new Map<string, BookOpening & { plies: number[] }>();
  for (const game of games) {
    const name = openingFamily(game.openingName);
    if (!name) continue;
    const key = `${game.color}|${name}`;
    const group = groups.get(key) ?? {
      color: game.color,
      name,
      games: 0,
      averageMove: null,
      you: 0,
      opponent: 0,
      end: 0,
      stayed: 0,
      plies: [],
    };
    group.games += 1;
    group[game.exit.kind] += 1;
    if (game.exit.kind !== 'stayed') group.plies.push(game.exit.ply);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(({ plies, ...group }) => ({
      ...group,
      averageMove:
        plies.length > 0
          ? Math.round((plies.reduce((sum, ply) => sum + moveNumber(ply), 0) / plies.length) * 10) /
            10
          : null,
    }))
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
}

export interface BookView {
  openings: BookOpening[];
}

export interface GameBookView {
  color: RepertoireColor;
  exit: BookExit | null;
  /** Share of explorer games with the move played at the exit, at the player's level. */
  theory: { share: number; games: number } | null;
}

export const bookQuerySchema = z.object({
  rating: z.coerce.number().int().min(0).max(4000).optional(),
});
