import {
  habitFixes,
  rebuildChanges,
  repertoireFromGames,
  type HabitFix,
  type OpeningGame,
} from './gameRepertoire.js';
import { unreachableMoves, type RepertoireColor, type RepertoireMove } from './repertoire.js';

const keyOf = (move: { position: string; uci: string }) => `${move.position}|${move.uci}`;

/** A change that also drops whatever it cuts off from the start position. */
export function reachableChange(
  current: readonly RepertoireMove[],
  remove: readonly RepertoireMove[],
  add: readonly RepertoireMove[],
): { remove: RepertoireMove[]; add: RepertoireMove[] } {
  const removed = new Set(remove.map(keyOf));
  const next = [...current.filter((move) => !removed.has(keyOf(move))), ...add];
  const cut = new Set(unreachableMoves(next).map(keyOf));
  return {
    remove: [...remove, ...current.filter((move) => cut.has(keyOf(move)))],
    add: add.filter((move) => !cut.has(keyOf(move))),
  };
}

export interface RebuildStore {
  games(playerId: string, color: RepertoireColor): Promise<OpeningGame[]>;
  moves(playerId: string, color: RepertoireColor): Promise<RepertoireMove[]>;
  change(
    playerId: string,
    color: RepertoireColor,
    change: { remove: RepertoireMove[]; add: RepertoireMove[] },
  ): Promise<number>;
  addFixes(playerId: string, color: RepertoireColor, fixes: HabitFix[]): Promise<string[]>;
}

/** Makes the repertoire play what the games play; the positions whose fix was added or replaced. */
export async function rebuildFromGames(
  store: RebuildStore,
  playerId: string,
  color: RepertoireColor,
): Promise<{ replaced: number; added: number; fixes: string[] }> {
  const built = repertoireFromGames(color, await store.games(playerId, color));
  const current = await store.moves(playerId, color);
  const { remove, add } = rebuildChanges(current, built);
  const added = await store.change(playerId, color, reachableChange(current, remove, add));
  const fixes = await store.addFixes(playerId, color, habitFixes(built.own));
  return { replaced: remove.length, added, fixes };
}
