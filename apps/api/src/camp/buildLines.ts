import {
  FROM_GAMES,
  gamesIn,
  isOwnPosition,
  lineMoves,
  negateScore,
  parseUci,
  positionAfter,
  positionKey,
  winPercent,
  type ExplorerPosition,
  type OpeningGame,
  type RepertoireColor,
  type RepertoireMove,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import type { LineEngine } from '../coach/gameCoach.js';

export interface BuildSources {
  engine: LineEngine;
  /** What players of the player's rating play here. */
  players: ((fen: string) => Promise<ExplorerPosition>) | null;
  masters: ((fen: string) => Promise<ExplorerPosition>) | null;
  /** Stands in for the players where there is no explorer: the share of each reply after `line`. */
  human: ((line: readonly string[]) => Promise<Record<string, number>>) | null;
}

export interface BuildRequest {
  color: RepertoireColor;
  /** The opening's first moves. */
  trunk: readonly string[];
  ownMoves: number;
  repertoire: readonly RepertoireMove[];
  games: readonly OpeningGame[];
}

export class NoOpponentReplies extends Error {}

/** Win points a move new to the player may lose; one they already play stays until it is a problem. */
const SOUND = 2;
/** Below this many games the explorer's shares are noise. */
const MIN_GAMES = 50;
const MIN_CHOICE_SHARE = 0.1;
/** Moves played nearly as often as the first are equals: the engine picks among them. */
const CLOSE_SECOND = 0.75;
const MIN_REPLY_SHARE = 0.03;
/** Lines met less often than this are left to the player's own sense. */
const MIN_LINE_SHARE = 0.01;
/** The rating group's shares weigh as much as this many of the player's own games. */
const PRIOR_GAMES = 20;
const MAX_PLIES = 24;

const fenOf = (position: string) => `${position} 0 1`;
const sanOf = (position: string, uci: string) => new Chess(fenOf(position)).move(parseUci(uci)).san;

interface Node {
  position: string;
  line: string[];
  share: number;
  /** The opponent's move that leads here, kept only once it has an answer. */
  via: RepertoireMove | null;
}

/**
 * The lines one player needs: always growing the position they are most likely to meet next, until
 * the number of own moves their rating calls for is reached.
 */
export async function buildLines(
  { color, trunk, ownMoves, repertoire, games }: BuildRequest,
  sources: BuildSources,
): Promise<RepertoireMove[]> {
  const start = lineMoves(color, trunk);
  if (!start) throw new Error('illegal opening');
  const met = tally(games);
  const mine = new Map(repertoire.filter((m) => m.own).map((m) => [m.position, m.uci]));

  const moves = new Map<string, RepertoireMove>();
  const add = (move: RepertoireMove) => moves.set(`${move.position}|${move.uci}`, move);
  const answered = new Set(start.filter((m) => m.own).map((m) => m.position));
  const last = start.at(-1)!;
  const root = positionAfter(last.position, last.uci);
  const queue: Node[] = [];
  start.forEach(add);

  const grow = async (position: string, line: string[], share: number) => {
    if (line.length >= MAX_PLIES) return;
    for (const [uci, part] of await replies(position, line, met.get(position), sources)) {
      if (share * part < MIN_LINE_SHARE) continue;
      const via = { position, uci, san: sanOf(position, uci), own: false };
      queue.push({
        position: positionAfter(position, uci),
        line: [...line, uci],
        share: share * part,
        via,
      });
    }
  };

  if (isOwnPosition(root, color))
    queue.push({ position: root, line: [...trunk], share: 1, via: null });
  else await grow(root, [...trunk], 1);
  let left = ownMoves;
  while (left > 0 && queue.length > 0) {
    queue.sort((a, b) => b.share - a.share);
    const node = queue.shift()!;
    if (answered.has(node.position)) {
      if (node.via) add(node.via);
      continue;
    }
    const uci = await answer(node.position, mine.get(node.position), sources);
    if (!uci) continue;
    if (node.via) add(node.via);
    add({ position: node.position, uci, san: sanOf(node.position, uci), own: true });
    answered.add(node.position);
    left -= 1;
    await grow(positionAfter(node.position, uci), [...node.line, uci], node.share);
  }
  if (![...moves.values()].slice(start.length).some((move) => !move.own)) {
    throw new NoOpponentReplies();
  }
  return [...moves.values()];
}

function tally(games: readonly OpeningGame[]) {
  const met = new Map<string, Map<string, number>>();
  for (const { plies } of games) {
    for (const { position, uci } of plies) {
      const moves = met.get(position) ?? new Map<string, number>();
      met.set(position, moves.set(uci, (moves.get(uci) ?? 0) + 1));
    }
  }
  return met;
}

async function replies(
  position: string,
  line: readonly string[],
  met: ReadonlyMap<string, number> | undefined,
  sources: BuildSources,
): Promise<[uci: string, share: number][]> {
  const usual = await usualReplies(position, line, sources);
  const own = [...(met ?? [])];
  const visits = own.reduce((sum, [, count]) => sum + count, 0);
  const prior = usual.size > 0 ? PRIOR_GAMES : 0;
  if (visits + prior === 0) return [];
  const shares = new Map([...usual].map(([uci, share]) => [uci, share * prior]));
  for (const [uci, count] of own) shares.set(uci, (shares.get(uci) ?? 0) + count);
  return [...shares]
    .map(([uci, weight]): [string, number] => [uci, weight / (visits + prior)])
    .filter(([, share]) => share >= MIN_REPLY_SHARE);
}

/** The share of each reply among players of the rating; empty where too few games got there. */
export async function usualReplies(
  position: string,
  line: readonly string[],
  { players, human }: Pick<BuildSources, 'players' | 'human'>,
): Promise<Map<string, number>> {
  let failure: unknown = null;
  const stats = await players?.(fenOf(position)).catch((err: unknown) => {
    failure = err;
    return null;
  });
  if (stats) {
    const total = gamesIn(stats);
    if (total < MIN_GAMES) return new Map();
    return new Map(stats.moves.map((move) => [move.uci, gamesIn(move) / total]));
  }
  if (human) return new Map(Object.entries(await human(line)));
  // Going on without them would save a programme that misses most of its lines.
  if (failure) throw failure;
  return new Map();
}

/**
 * The player's own move while it holds up, then what masters play most, then what players of the
 * rating play most, each only when the engine finds it sound; its own choice comes last.
 */
async function answer(
  position: string,
  own: string | undefined,
  { engine, players, masters }: BuildSources,
): Promise<string | null> {
  const fen = fenOf(position);
  const [best] = await engine.lines(fen, 1);
  if (!best?.moves[0]) return null;
  const top = winPercent(best.score);

  const drop = async (uci: string) => {
    if (uci === best.moves[0]) return 0;
    const chess = new Chess(fen);
    chess.move(parseUci(uci));
    if (chess.isGameOver()) return chess.isCheckmate() ? 0 : top - 50;
    const [reply] = await engine.lines(chess.fen(), 1);
    return reply ? top - winPercent(negateScore(reply.score)) : Infinity;
  };

  if (own && (await drop(own)) < FROM_GAMES.problem) return own;
  for (const source of [masters, players]) {
    const stats = await source?.(fen).catch(() => null);
    const total = stats ? gamesIn(stats) : 0;
    if (!stats || total < MIN_GAMES) continue;
    const popular = stats.moves
      .filter((move) => gamesIn(move) / total >= MIN_CHOICE_SHARE)
      .sort((a, b) => gamesIn(b) - gamesIn(a));
    const lead = popular[0] ? gamesIn(popular[0]) * CLOSE_SECOND : 0;
    const equals = await Promise.all(
      popular
        .filter((move) => gamesIn(move) >= lead)
        .map(async ({ uci }) => ({ uci, drop: await drop(uci) })),
    );
    const [pick] = equals.filter((move) => move.drop <= SOUND).sort((a, b) => a.drop - b.drop);
    if (pick) return pick.uci;
    for (const { uci } of popular.slice(equals.length)) if ((await drop(uci)) <= SOUND) return uci;
  }
  return best.moves[0];
}

/** How often each opening came up in the player's games in one colour, and how they scored. */
export function openingRecord(
  games: readonly OpeningGame[],
  trunk: readonly string[],
): { games: number; score: number | null } {
  const line = lineMoves('white', trunk)!;
  const last = line.at(-1)!;
  const root = positionKey(fenOf(positionAfter(last.position, last.uci)));
  const reached = games.filter((game) => game.plies.some((ply) => ply.position === root));
  const score = reached.reduce((sum, game) => sum + game.score, 0);
  return { games: reached.length, score: reached.length ? score / reached.length : null };
}
