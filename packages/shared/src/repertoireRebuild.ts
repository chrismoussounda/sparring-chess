import {
  habitFixes,
  rebuildChanges,
  repertoireFromGames,
  type HabitFix,
  type OpeningGame,
} from './gameRepertoire.js';
import { unreachableMoves, type RepertoireColor, type RepertoireMove } from './repertoire.js';
import { STARTER_DEPTHS, STARTER_REPERTOIRES, starterMoves } from './starters.js';

/** The latest games of a colour a repertoire is built from. */
export const FROM_GAMES_LIMIT = 300;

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

function starterKeys() {
  const deepest = STARTER_DEPTHS[STARTER_DEPTHS.length - 1]!;
  return new Set(STARTER_REPERTOIRES.flatMap((s) => starterMoves(s, deepest)).map(keyOf));
}

export interface RebuildStore {
  games(playerId: string, color: RepertoireColor): Promise<OpeningGame[]>;
  moves(playerId: string, color: RepertoireColor): Promise<RepertoireMove[]>;
  change(
    playerId: string,
    color: RepertoireColor,
    change: { remove: RepertoireMove[]; add: RepertoireMove[]; fill?: boolean },
  ): Promise<number>;
  addFixes(playerId: string, color: RepertoireColor, fixes: HabitFix[]): Promise<string[]>;
  removedMoves(
    playerId: string,
    color: RepertoireColor,
  ): Promise<{ position: string; uci: string }[]>;
}

/**
 * Makes the repertoire play what the games play; the positions whose fix was added or replaced.
 * With `keep`, a move the repertoire already plays stays, only the gaps are filled (never with a
 * move the player deleted; `fill` has the store check that again as it writes) and a fix is
 * saved only where the kept move is the habit it fixes.
 * With `dropStarters`, starter moves the games never play go too: no column says where a move
 * came from, so one added by hand that matches a starter line goes as well.
 */
export async function rebuildFromGames(
  store: RebuildStore,
  playerId: string,
  color: RepertoireColor,
  { keep = false, dropStarters = false } = {},
): Promise<{ replaced: number; added: number; fixes: string[] }> {
  const built = repertoireFromGames(color, await store.games(playerId, color));
  const current = await store.moves(playerId, color);
  const changes = rebuildChanges(current, built);
  const played = new Set(built.moves.map(keyOf));
  const starters = dropStarters ? starterKeys() : new Set<string>();
  const unplayed = current.filter((m) => starters.has(keyOf(m)) && !played.has(keyOf(m)));
  const remove = keep
    ? unplayed
    : [...changes.remove, ...unplayed.filter((m) => !changes.remove.includes(m))];
  const gone = new Set(remove.map(keyOf));
  const playing = new Map(
    current.filter((m) => m.own && !gone.has(keyOf(m))).map((m) => [m.position, m.uci]),
  );
  const deleted = new Set(keep ? (await store.removedMoves(playerId, color)).map(keyOf) : []);
  const add = keep
    ? changes.add.filter(
        (move) => !(move.own && playing.has(move.position)) && !deleted.has(keyOf(move)),
      )
    : changes.add;
  const added = await store.change(playerId, color, {
    ...reachableChange(current, remove, add),
    fill: keep,
  });
  const habits = habitFixes(built.own);
  const fixes = await store.addFixes(
    playerId,
    color,
    keep ? habits.filter((f) => (playing.get(f.position) ?? f.habit.uci) === f.habit.uci) : habits,
  );
  return { replaced: remove.length, added, fixes };
}
