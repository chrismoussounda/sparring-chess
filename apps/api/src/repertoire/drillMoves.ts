import type { RepertoireRepo } from '@sparring/db';
import {
  applyFixes,
  cardStatus,
  type CardMove,
  type FixCard,
  type RepertoireColor,
  type SrsCard,
} from '@sparring/shared';

export type DrillMovesRepo = Pick<RepertoireRepo, 'moves' | 'fixes'>;

export async function cardMoves(
  repo: DrillMovesRepo,
  playerId: string,
  color: RepertoireColor,
): Promise<CardMove[]> {
  return (await repo.moves(playerId, color)).map((move) => ({
    position: move.position,
    uci: move.uci,
    san: move.san,
    own: move.own,
    card: (move.card as SrsCard | null) ?? null,
  }));
}

export async function fixCards(
  repo: DrillMovesRepo,
  playerId: string,
  color: RepertoireColor,
): Promise<FixCard[]> {
  return (await repo.fixes(playerId, color)).map((fix) => ({
    position: fix.position,
    line: fix.line,
    habit: fix.habit,
    fix: fix.fix,
    card: (fix.card as SrsCard | null) ?? null,
  }));
}

/** The moves the repertoire drill asks: every count of due or new cards reads these. */
export async function drillMoves(
  repo: DrillMovesRepo,
  playerId: string,
  color: RepertoireColor,
): Promise<CardMove[]> {
  return applyFixes(await cardMoves(repo, playerId, color), await fixCards(repo, playerId, color));
}

/** The drilled own move overdue the longest, as the review queue lists a repertoire colour. */
export function firstDue(
  moves: readonly CardMove[],
  now: Date,
): { position: string; uci: string; due: Date } | null {
  let first: { position: string; uci: string; due: Date } | null = null;
  for (const move of moves) {
    if (!move.own || !move.card || cardStatus(move.card, now) !== 'due') continue;
    const due = new Date(move.card.due);
    if (!first || due < first.due) first = { position: move.position, uci: move.uci, due };
  }
  return first;
}
