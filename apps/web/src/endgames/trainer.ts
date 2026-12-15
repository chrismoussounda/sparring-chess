import {
  bestTablebaseMove,
  endgameDrift,
  keepsGoal,
  pieceCount,
  positionKey,
  tablebaseOutcome,
  type EndgameDrift,
  type EndgameLesson,
  type OwnEndgameView,
  type TablebaseCategory,
  type TablebaseMove,
  type TablebasePosition,
} from '@sparring/shared';
import { Chess } from 'chess.js';

export const MAX_HINTS = 3;

export type EndgameTask = Pick<EndgameLesson, 'fen' | 'goal' | 'finish'>;

/** An own endgame starts with a fresh 50-move count, as the scan judged it. */
export function ownTask(own: Pick<OwnEndgameView, 'fen' | 'before'>): EndgameTask {
  const [board, turn, castling, ep] = own.fen.split(' ');
  return { fen: `${board} ${turn} ${castling} ${ep} 0 1`, goal: own.before, finish: 'hold' };
}

export type MoveJudgement =
  { keeps: true } | { keeps: false; category: TablebaseCategory; best: TablebaseMove | null };

/** A move missing from the probe or of unknown result cannot be judged, so it is let through. */
export function judgeMove(
  task: EndgameTask,
  position: TablebasePosition,
  uci: string,
): MoveJudgement {
  const move = position.moves.find((m) => m.uci === uci);
  if (!move || move.category === 'unknown' || keepsGoal(task.goal, move.category)) {
    return { keeps: true };
  }
  return { keeps: false, category: move.category, best: bestTablebaseMove(position) };
}

export interface Guide {
  drift: EndgameDrift;
  best: TablebaseMove | null;
}

/** For a new player, a drifting move is taken back with a coach sentence instead of failing. */
export function guideFor(
  task: EndgameTask,
  position: TablebasePosition,
  uci: string,
  after: string,
): Guide | null {
  const drift = endgameDrift(task, position, uci, after);
  return drift && { drift, best: bestTablebaseMove(position) };
}

export type GameEnd = 'checkmate' | 'stalemate' | 'repetition' | 'fifty' | 'material';

/** How the game in `fen` ended, if it did; `seen` holds the key of every position so far. */
export function gameEnd(fen: string, seen: readonly string[]): GameEnd | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isInsufficientMaterial()) return 'material';
  const key = positionKey(fen);
  if (seen.filter((k) => k === key).length >= 3) return 'repetition';
  if (chess.isDrawByFiftyMoves()) return 'fifty';
  return null;
}

/** Whether the game's end meets the goal: a mate by the player, or for a draw goal any draw. */
export function endKeepsGoal(task: EndgameTask, end: GameEnd, fen: string): boolean {
  if (end !== 'checkmate') return task.goal === 'draw';
  return new Chess(fen).turn() !== new Chess(task.fen).turn();
}

export function playUci(fen: string, uci: string): string | null {
  try {
    return new Chess(fen).move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    }).after;
  } catch {
    return null;
  }
}

/** The hinted move, or null when there is none or the player has left the position meanwhile. */
export async function hintFor(
  fen: string,
  probe: (fen: string) => Promise<TablebasePosition>,
  stillHere: () => boolean,
): Promise<string | null> {
  const best = bestTablebaseMove(await probe(fen));
  return best && stillHere() ? best.uci : null;
}

/** What the Retry button repeats; it runs once, so a second press cannot replay an old step. */
export function retrySlot() {
  let action: (() => void) | null = null;
  return {
    set(next: () => void) {
      action = next;
    },
    run() {
      const current = action;
      action = null;
      current?.();
    },
  };
}

export const attemptTime = (startedAt: number, endedAt: number) =>
  Math.min(Math.max(0, Math.round(endedAt - startedAt)), 3_600_000);

/** Draw moves the defender compares by probing the position each one leaves. */
export function drawCandidates(position: TablebasePosition): TablebaseMove[] {
  const best = bestTablebaseMove(position);
  if (!best || tablebaseOutcome(best.category) !== 'draw') return [];
  const draws = position.moves.filter((m) => tablebaseOutcome(m.category) === 'draw');
  return draws.length > 1 ? draws : [];
}

/**
 * When the defender can only draw, it still plays for a win: a draw that leaves nothing hanging,
 * then the one that leaves the player the most losing replies. A piece is hanging when every reply
 * that does not lose is a capture: the many losing replies are then no real chance.
 */
export function trickiestDraw(
  candidates: readonly { move: TablebaseMove; after: string; replies: TablebasePosition }[],
): TablebaseMove | null {
  let best: { move: TablebaseMove; traps: number; hangs: boolean } | null = null;
  for (const { move, after, replies } of candidates) {
    const traps = replies.moves.filter((m) => tablebaseOutcome(m.category) === 'loss').length;
    const safe = replies.moves.filter((m) => tablebaseOutcome(m.category) !== 'loss');
    const hangs = safe.length > 0 && safe.every((m) => isCapture(after, m.uci));
    if (!best || (best.hangs && !hangs) || (best.hangs === hangs && traps > best.traps)) {
      best = { move, traps, hangs };
    }
  }
  return best?.move ?? null;
}

function isCapture(fen: string, uci: string) {
  const next = playUci(fen, uci);
  return next !== null && pieceCount(next) < pieceCount(fen);
}

/** Lichess answers one probe at a time for every player: a few tries are enough to set a trap. */
export const DRAW_TRIES = 6;
const PROBES_AT_ONCE = 2;

/**
 * The defender's reply: the tablebase's best move, or among drawing moves the trickiest one. A
 * candidate whose probe fails is skipped; when none answers, the best move still holds the draw.
 */
export async function defenderMove(
  fen: string,
  probe: (fen: string) => Promise<TablebasePosition>,
): Promise<TablebaseMove | null> {
  const position = await probe(fen);
  const draws = drawCandidates(position).slice(0, DRAW_TRIES);
  if (draws.length === 0) return bestTablebaseMove(position);
  const candidates: { move: TablebaseMove; after: string; replies: TablebasePosition }[] = [];
  for (let i = 0; i < draws.length; i += PROBES_AT_ONCE) {
    const batch = await Promise.allSettled(
      draws.slice(i, i + PROBES_AT_ONCE).map(async (move) => {
        const after = playUci(fen, move.uci)!;
        return { move, after, replies: await probe(after) };
      }),
    );
    for (const r of batch) if (r.status === 'fulfilled') candidates.push(r.value);
  }
  return trickiestDraw(candidates) ?? bestTablebaseMove(position);
}

const keepers = (goal: EndgameTask['goal'], position: TablebasePosition) =>
  position.moves.filter((m) => m.category !== 'unknown' && keepsGoal(goal, m.category));

export interface MoveVerdict {
  fen: string;
  san: string;
  only: boolean;
  fastest: boolean;
  /** The moves from this one to mate against the best defence, when the mate is near. */
  line: string[] | null;
}

export function moveVerdict(
  task: EndgameTask,
  fen: string,
  position: TablebasePosition,
  uci: string,
): MoveVerdict | null {
  const keeping = keepers(task.goal, position);
  const move = keeping.find((m) => m.uci === uci);
  if (!move) return null;
  const only = keeping.length === 1 && position.moves.length > 1;
  const distances = keeping.flatMap((m) => (m.dtm === null ? [] : [Math.abs(m.dtm)]));
  const fastest =
    !only &&
    task.goal === 'win' &&
    move.dtm !== null &&
    Math.abs(move.dtm) === Math.min(...distances);
  return { fen, san: move.san, only, fastest, line: null };
}

/** A mate line is only looked for this close, each ply costing a probe. */
export const MATE_LINE_PLIES = 9;

/** Best play from `fen` to mate, or null when the probes find no mate within the limit. */
export async function mateLine(
  fen: string,
  probe: (fen: string) => Promise<TablebasePosition>,
  plies = MATE_LINE_PLIES,
): Promise<string[] | null> {
  const sans: string[] = [];
  let current = fen;
  for (let i = 0; i < plies; i += 1) {
    const best = bestTablebaseMove(await probe(current));
    const next = best && playUci(current, best.uci);
    if (!best || !next) return null;
    sans.push(best.san);
    if (new Chess(next).isCheckmate()) return sans;
    current = next;
  }
  return null;
}

export const mateMoves = (line: readonly string[]) => Math.ceil(line.length / 2);

export interface ReplyVerdict {
  fen: string;
  san: string;
  /** The player's moves that keep the goal after the reply, and those that lose. */
  keeping: number;
  losing: number;
}

export function replyVerdict(
  task: EndgameTask,
  fen: string,
  san: string,
  position: TablebasePosition,
): ReplyVerdict {
  return {
    fen,
    san,
    keeping: keepers(task.goal, position).length,
    losing: position.moves.filter((m) => tablebaseOutcome(m.category) === 'loss').length,
  };
}

export interface Said {
  key: string;
  move?: string;
  count?: number;
}

export function verdictSentences(
  goal: EndgameTask['goal'],
  verdict: MoveVerdict | null,
  reply: ReplyVerdict | null,
): Said[] {
  const said: Said[] = [];
  if (verdict) {
    const kind = verdict.only ? `only.${goal}` : verdict.fastest ? 'fastest' : `keeps.${goal}`;
    said.push({ key: kind, move: verdict.san });
    if (verdict.line) said.push({ key: 'mate', count: mateMoves(verdict.line) });
  }
  if (reply && goal === 'win') {
    said.push({ key: 'longest', move: reply.san });
    if (reply.keeping === 1) said.push({ key: 'onlyWin' });
  } else if (reply) {
    said.push(
      reply.keeping === 1
        ? { key: 'onlyDraw', move: reply.san }
        : reply.losing > 0
          ? { key: 'traps', move: reply.san, count: reply.losing }
          : { key: 'safe', move: reply.san },
    );
  }
  return said;
}

export const clock = () => performance.now();

export const newRun = (id: number, fen: string) => ({
  id,
  seen: [positionKey(fen)],
  reached: false,
  startedAt: clock(),
  playerMoves: 0,
  guides: 0,
  recorded: false,
});

export function moveSan(fen: string, uci: string): string {
  return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
}
