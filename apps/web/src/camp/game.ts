import {
  BROKEN_PRINCIPLES,
  CAMP_VERDICTS,
  openingById,
  replay,
  START_FEN,
  type CampHelp,
  type CampPrinciple,
  type CampTurn,
  type CampVerdict,
  type SavedCamp,
} from '@sparring/shared';

/** A position of the camp: the moves that led to it and what the coach said there. */
export interface CampStep {
  moves: string[];
  turn: CampTurn;
}

/** A branch the player picked is already the last move sent; only the opponent's own reply is new. */
export const movesAfter = (turn: CampTurn, sent: readonly string[]) =>
  turn.reply && sent.at(-1) !== turn.reply.uci ? [...sent, turn.reply.uci] : [...sent];

/** What a programme's game lets the player see of a turn; the other replies would break the game. */
export function helpedTurn(turn: CampTurn, help: CampHelp): CampTurn {
  const brief = help === 'full' ? turn.brief : { ...turn.brief, lines: [] };
  const quiet = help === 'none' ? { judged: null, reply: null } : {};
  return { ...turn, branches: [], brief, ...quiet };
}

/**
 * Back to the position before the player's last move, so a weak move can be tried again.
 * The first step is kept: there is nothing before it.
 */
export function retry(steps: readonly CampStep[]): CampStep[] {
  return steps.length > 1 ? steps.slice(0, -1) : [...steps];
}

/** The opponent's other reply: the same moves with the last one swapped. */
export function branchMoves(step: CampStep, uci: string): string[] {
  return [...step.moves.slice(0, -1), uci];
}

export interface PrincipleCount {
  principle: CampPrinciple;
  count: number;
}

export interface CampSummary {
  moves: number;
  verdicts: Record<CampVerdict, number>;
  followed: PrincipleCount[];
  broken: PrincipleCount[];
}

/** A judged move as a saved camp keeps it. */
export type CampJudged = SavedCamp['judged'][number];

export type CampPlace = Pick<SavedCamp, 'moves' | 'judged'>;

/** The player's judged moves on the board, in the order played. */
export const judgedOf = (steps: readonly CampStep[]): CampJudged[] =>
  steps.flatMap(({ turn }) =>
    turn.judged ? [{ verdict: turn.judged.verdict, principles: turn.judged.principles }] : [],
  );

/** Every judged move of the camp. The first step of a resumed camp only shows its saved line again. */
export const judgedSoFar = (
  resumed: Pick<SavedCamp, 'judged'> | null,
  steps: readonly CampStep[],
): CampJudged[] => (resumed ? [...resumed.judged, ...judgedOf(steps.slice(1))] : judgedOf(steps));

/** What the player's judged moves did, the most frequent first. */
export function campSummary(judged: readonly CampJudged[]): CampSummary {
  const verdicts = Object.fromEntries(CAMP_VERDICTS.map((v) => [v, 0])) as Record<
    CampVerdict,
    number
  >;
  const counts = new Map<CampPrinciple, number>();
  let moves = 0;
  for (const { verdict, principles } of judged) {
    moves += 1;
    verdicts[verdict] += 1;
    for (const p of principles) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  const sorted = [...counts]
    .map(([principle, count]) => ({ principle, count }))
    .sort((a, b) => b.count - a.count);
  return {
    moves,
    verdicts,
    followed: sorted.filter((c) => !BROKEN_PRINCIPLES.has(c.principle)),
    broken: sorted.filter((c) => BROKEN_PRINCIPLES.has(c.principle)),
  };
}

/** Whether `moves` is one move played from the reviewed card's position, not from a branch. */
export function answersCard(card: readonly string[], moves: readonly string[]): boolean {
  return moves.length === card.length + 1 && card.every((uci, i) => moves[i] === uci);
}

/** The position the chosen opening reaches, for the setup board; the start without one. */
export function openingPreview(opening: string | null): {
  fen: string;
  lastMove?: [string, string];
} {
  const moves = (opening && openingById(opening)?.moves) || [];
  const last = moves.at(-1);
  return {
    fen: moves.length ? replay(START_FEN, moves).chess.fen() : START_FEN,
    ...(last && { lastMove: [last.slice(0, 2), last.slice(2, 4)] as [string, string] }),
  };
}
