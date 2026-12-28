import { z } from 'zod';
import { positionKey } from './chess/game.js';
import { gamesIn, type ExplorerPosition } from './explorer.js';
import {
  lineMoves,
  MAX_REPERTOIRE_PLIES,
  positionAfter,
  type RepertoireColor,
  type RepertoireMove,
} from './repertoire.js';
import type { SrsCard, SrsGrade } from './srs.js';

const START = positionKey('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
const MAX_LINES = 2000;

export const DRILL_MODES = ['review', 'learn', 'fixes'] as const;
export type DrillMode = (typeof DRILL_MODES)[number];
export type CardStatus = 'new' | 'due' | 'later';
export type DrillResult = 'clean' | 'hinted' | 'missed';

export interface CardMove extends RepertoireMove {
  card: SrsCard | null;
  /** On an own move with a problem: the better move the player trains, with its own card. */
  fix?: { uci: string; san: string; card: SrsCard | null };
}

export interface DrillMove extends RepertoireMove {
  /** Null on a move that is played for the player: an opponent move, or one before a fix. */
  status: CardStatus | null;
  /** Set on a fix: the player's own move it improves. */
  habit?: { uci: string; san: string };
  /** On an own move with a problem: the better move. */
  fix?: { uci: string; san: string };
  /** A fix asked right after the own move it improves, from the same position. */
  followUp?: true;
}

export interface FixCard {
  position: string;
  line: string[];
  habit: { uci: string; san: string };
  fix: { uci: string; san: string };
  card: SrsCard | null;
}

export interface DrillLine {
  moves: DrillMove[];
  /** Share of games that follow the line among your prepared replies. */
  weight: number;
}

export interface DrillSession {
  mode: DrillMode;
  lines: DrillLine[];
}

export interface DrillCounts {
  due: number;
  new: number;
  total: number;
  /** The first card not yet due, and how many come due within a day of it. */
  next?: { at: string; count: number } | null;
}

const DAY_MS = 86_400_000;

export type RepertoireDue = Record<RepertoireColor, DrillCounts>;

export const drillQuerySchema = z.object({
  mode: z.enum(DRILL_MODES).default('review'),
  rating: z.coerce.number().int().min(0).max(4000).optional(),
  /** The lines of this camp programme instead of the repertoire's. */
  program: z.string().max(60).optional(),
});

export const drillAnswerSchema = z.object({
  position: z.string().min(1),
  uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/),
  result: z.enum(['clean', 'hinted', 'missed']),
  timeMs: z.number().int().min(0).max(3_600_000),
  program: z.string().max(60).optional(),
});

export interface DrillAnswerResponse {
  card: SrsCard;
}

export const drillGrade = (result: DrillResult): SrsGrade =>
  result === 'missed' ? 'again' : result === 'hinted' ? 'hard' : 'good';

export function cardStatus(card: SrsCard | null, now: Date): CardStatus {
  if (!card) return 'new';
  return new Date(card.due) <= now ? 'due' : 'later';
}

export function drillCounts(moves: readonly CardMove[], now: Date): DrillCounts {
  const counts: DrillCounts = { due: 0, new: 0, total: 0, next: null };
  const later: number[] = [];
  for (const move of moves) {
    if (!move.own) continue;
    for (const card of move.fix ? [move.card, move.fix.card] : [move.card]) {
      counts.total += 1;
      const status = cardStatus(card, now);
      if (status === 'later') later.push(new Date(card!.due).getTime());
      else counts[status] += 1;
    }
  }
  if (later.length > 0) {
    const first = Math.min(...later);
    counts.next = {
      at: new Date(first).toISOString(),
      count: later.filter((at) => at < first + DAY_MS).length,
    };
  }
  return counts;
}

function byPosition<T extends RepertoireMove>(moves: readonly T[]) {
  const map = new Map<string, T[]>();
  for (const move of moves) map.set(move.position, [...(map.get(move.position) ?? []), move]);
  return map;
}

/** Every line from the start to a move with no continuation; a repeated position ends a line. */
export function repertoireLines<T extends RepertoireMove>(moves: readonly T[]): T[][] {
  const children = byPosition(moves);
  const lines: T[][] = [];
  const walk = (position: string, line: T[], onPath: Set<string>) => {
    const next = children.get(position) ?? [];
    if (next.length === 0 || line.length >= MAX_REPERTOIRE_PLIES) {
      if (line.length > 0) lines.push(line);
      return;
    }
    for (const move of next) {
      if (lines.length >= MAX_LINES) return;
      const after = positionAfter(position, move.uci);
      if (onPath.has(after)) lines.push([...line, move]);
      else walk(after, [...line, move], new Set(onPath).add(after));
    }
  };
  walk(START, [], new Set([START]));
  return lines;
}

/**
 * How often each prepared opponent reply is played among the prepared ones, from explorer
 * counts; without counts the replies share evenly.
 */
export function replyShares(
  moves: readonly RepertoireMove[],
  stats: (position: string) => ExplorerPosition | undefined,
): (move: RepertoireMove) => number {
  const children = byPosition(moves.filter((move) => !move.own));
  return (move) => {
    if (move.own) return 1;
    const siblings = children.get(move.position) ?? [move];
    const explorer = stats(move.position);
    const games = (uci: string) => {
      const found = explorer?.moves.find((m) => m.uci === uci);
      return found ? gamesIn(found) : 0;
    };
    const total = siblings.reduce((sum, sibling) => sum + games(sibling.uci), 0);
    return total > 0 ? games(move.uci) / total : 1 / siblings.length;
  };
}

const keyOf = (move: RepertoireMove) => `${move.position}|${move.uci}`;

/** The repertoire with each fix on the own move it improves; a fix whose move is gone is left out. */
export function withFixes(moves: readonly CardMove[], fixes: readonly FixCard[]): CardMove[] {
  const at = new Map(fixes.map((fix) => [fix.position, fix]));
  return moves.map((move) => {
    const fix = move.own ? at.get(move.position) : undefined;
    return fix && fix.habit.uci === move.uci
      ? { ...move, fix: { ...fix.fix, card: fix.card } }
      : move;
  });
}

/**
 * One line per fix not yet scheduled for later, from the start to the fix; only the fixes
 * `drilled` (the repertoire after withFixes) still holds, since answers are checked against it.
 */
export function fixSession(
  color: RepertoireColor,
  fixes: readonly FixCard[],
  drilled: readonly CardMove[],
  now: Date,
): DrillSession {
  const held = new Set(drilled.filter((move) => move.fix).map((move) => move.position));
  const lines: DrillLine[] = [];
  for (const fix of fixes) {
    const status = cardStatus(fix.card, now);
    const before = lineMoves(color, fix.line);
    if (status === 'later' || !before || !held.has(fix.position)) continue;
    lines.push({
      moves: [
        ...before.map((move) => ({ ...move, status: null })),
        { ...fix.fix, position: fix.position, own: true, status, habit: fix.habit },
      ],
      weight: 1,
    });
  }
  return { mode: 'fixes', lines };
}

/**
 * The lines to drill: the most played first, each one bringing cards the earlier ones did not,
 * cut after its last card to drill.
 */
export function drillSession(
  mode: Exclude<DrillMode, 'fixes'>,
  moves: readonly CardMove[],
  share: (move: RepertoireMove) => number,
  now: Date,
  maxLines = 10,
): DrillSession {
  const target: CardStatus = mode === 'review' ? 'due' : 'new';
  const candidates = repertoireLines(moves)
    .map((line) => ({
      moves: line.flatMap(({ card, fix, ...move }): DrillMove[] => {
        if (!move.own) return [{ ...move, status: null }];
        if (!fix) return [{ ...move, status: cardStatus(card, now) }];
        const own: DrillMove = {
          ...move,
          status: cardStatus(card, now),
          fix: { uci: fix.uci, san: fix.san },
        };
        const status = cardStatus(fix.card, now);
        if (status !== target) return [own];
        const habit = { uci: move.uci, san: move.san };
        const better = { position: move.position, uci: fix.uci, san: fix.san, own: true };
        return [own, { ...better, status, habit, followUp: true }];
      }),
      weight: line.reduce((product, move) => product * share(move), 1),
    }))
    .sort((a, b) => b.weight - a.weight);

  const covered = new Set<string>();
  const lines: DrillLine[] = [];
  for (const line of candidates) {
    if (lines.length >= maxLines) break;
    const fresh = line.moves.filter((m) => m.status === target && !covered.has(keyOf(m)));
    if (fresh.length === 0) continue;
    for (const move of fresh) covered.add(keyOf(move));
    const last = line.moves.findLastIndex((m) => m.status === target);
    lines.push({ moves: line.moves.slice(0, last + 1), weight: line.weight });
  }
  return { mode, lines };
}
