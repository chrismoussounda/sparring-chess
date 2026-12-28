import {
  BROKEN_PRINCIPLES,
  briefLines,
  campTolerance,
  gamesIn,
  ideaAt,
  judgeCampMove,
  judgedText,
  openingById,
  planNames,
  positionKey,
  replay,
  replyText,
  STRUCTURE_TEXTS,
  toLichess,
  winPercent,
  type CampPrinciple,
  type CampTurn,
  type CampTurnRequest,
  type Opening,
  type PieceLetter,
  type Score,
} from '@sparring/shared';
import {
  Board,
  movePrinciples,
  moveFacts,
  parseSquare,
  positionFacts,
  positionalFacts,
  structureOf,
} from '@sparring/tactics';
import type { Maia3Source } from '@sparring/engine';
import { Chess } from 'chess.js';
import {
  BOOK_MIN_SHARE,
  BOOK_WAIT_MS,
  type ExplorerLookup,
  type PlayEngine,
} from '../play/engine.js';

export interface CampDeps {
  engine: PlayEngine;
  explorer?: ExplorerLookup | null;
  /** Stands in for the explorer where there is none, as on the desktop app. */
  maia?: Maia3Source | null;
}

const START = new Chess().fen();
const TIME_CONTROL = { initialMs: 15 * 60_000, incrementMs: 10_000 };
const MOVETIME_MS = 500;
const MAX_BRANCHES = 4;
/** Maia never runs out of moves; past this the game is no longer the opening to study. */
const MAIA_BRANCH_PLIES = 20;
/** Maia spreads a little weight over moves almost nobody plays: higher than the explorer's floor. */
const MAIA_MIN_SHARE = 0.05;

export class IllegalCampMoves extends Error {}

const negate = (score: Score): Score =>
  'mate' in score ? { mate: -score.mate } : { cp: -score.cp };

const sanOf = (fen: string, uci: string) =>
  new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;

const follows = (opening: Opening | undefined, moves: readonly string[]) =>
  opening !== undefined &&
  moves.length <= opening.moves.length &&
  moves.every((uci, i) => opening.moves[i] === uci);

const kept = (principles: CampPrinciple[]) => principles.filter((p) => !BROKEN_PRINCIPLES.has(p));

/**
 * Whether the plan shown to the player for this position, or for the opening so far, asks for the
 * last move. A piece that comes back to a square it already had follows no plan.
 */
function inPlan(
  color: CampTurnRequest['color'],
  before: string,
  moves: ReturnType<typeof replay>['moves'],
): boolean {
  const move = moves.at(-1)!;
  const mover = (san: string) => /^[KQRBN]/.exec(san)?.[0];
  const own = moves.slice(0, -1).filter((_, i) => i % 2 === (color === 'white' ? 0 : 1));
  if (own.some((past) => past.to === move.to && mover(past.san) === mover(move.san))) return false;
  const structure = structureOf(before);
  const mine = structure?.owner === (color === 'white' ? 'w' : 'b');
  const plans = [
    ...(structure ? [STRUCTURE_TEXTS[structure.id].en[mine ? 'owner' : 'other']] : []),
    ...moves.slice(0, -1).flatMap(({ fenAfter }) => {
      const idea = ideaAt(positionKey(fenAfter));
      return idea?.color === color ? [idea.text.en.plan] : [];
    }),
  ];
  return plans.some((plan) => planNames(plan, color, move));
}

export async function campTurn(deps: CampDeps, request: CampTurnRequest): Promise<CampTurn> {
  const { language: lang } = request;
  const player = request.color === 'white' ? 'w' : 'b';
  let game;
  try {
    game = replay(START, request.moves);
  } catch {
    throw new IllegalCampMoves();
  }
  const { chess } = game;
  const moves = [...request.moves];
  const opening = request.opening ? openingById(request.opening) : undefined;
  const result: CampTurn = {
    judged: null,
    reply: null,
    branches: [],
    brief: { structure: null, lines: [] },
    over: false,
  };

  if (moves.length && chess.turn() !== player) {
    const played = moves.at(-1)!;
    const before = moves.length === 1 ? START : game.moves.at(-2)!.fenAfter;
    const after = chess.fen();
    const [best, answer] = await Promise.all([
      deps.engine.line!(before),
      chess.isGameOver() ? null : deps.engine.line!(after),
    ]);
    const scoreAfter = answer
      ? negate(answer.score)
      : chess.isCheckmate()
        ? { mate: 1 }
        : { cp: 0 };
    const bestUci = best.pv[0] ?? null;
    // Two separate searches disagree a little, and a general rule knows nothing of the position:
    // the engine's own move and the opening being studied are never marked down.
    const sound = bestUci === played || follows(opening, moves);
    const drop = sound ? 0 : Math.max(0, winPercent(best.score) - winPercent(scoreAfter));
    const all = movePrinciples(before, played, moves.slice(0, -1));
    const san = game.moves.at(-1)!.san;
    const planned = drop <= campTolerance(request.elo) && inPlan(request.color, before, game.moves);
    const principles = sound || planned ? kept(all) : all;
    const verdict = judgeCampMove({ principles, drop, rating: request.elo });
    const bestMove =
      bestUci && bestUci !== played ? { uci: bestUci, san: sanOf(before, bestUci) } : null;
    result.judged = {
      uci: played,
      san,
      verdict,
      principles,
      drop: Math.round(drop * 10) / 10,
      best: bestMove,
      text: judgedText(lang, {
        san,
        verdict,
        principles,
        best: bestMove?.san ?? null,
        exposed: positionFacts(after)
          .hanging.filter((p) => p.color === player)
          .map((p) => ({ piece: p.piece, square: p.square })),
      }),
    };
  }

  if (!chess.isGameOver() && chess.turn() !== player) {
    const fen = chess.fen();
    const [move, branches] = await Promise.all([
      deps.engine.play(fen, {
        elo: request.elo,
        movetimeMs: MOVETIME_MS,
        personality: request.personality,
        timeControl: TIME_CONTROL,
        startFen: START,
        moves,
        ...(opening && { steer: { line: [...opening.moves] } }),
      }),
      replies(deps, fen, moves, request.elo),
    ]);
    result.branches = branches;
    if (!move) throw new Error('the engine found no move');
    result.reply = describeReply(lang, fen, move.uci, moves, opening);
    chess.move({ from: move.uci.slice(0, 2), to: move.uci.slice(2, 4), promotion: move.uci[4] });
    moves.push(move.uci);
  } else if (moves.length && !result.judged) {
    // A branch picked from the tree: the opponent's move is already on the board.
    const before = moves.length === 1 ? START : game.moves.at(-2)!.fenAfter;
    result.branches = await replies(deps, before, moves.slice(0, -1), request.elo);
    result.reply = describeReply(lang, before, moves.at(-1)!, moves.slice(0, -1), opening);
  }

  result.over = chess.isGameOver();
  if (!result.over && chess.turn() === player) {
    result.brief = briefOf(lang, chess.fen(), moves, request.color);
  }
  return result;
}

/** What the position asks of the player to move, reached by `moves` from the start. */
export function briefOf(
  lang: CampTurnRequest['language'],
  fen: string,
  moves: readonly string[],
  color: CampTurnRequest['color'],
): CampTurn['brief'] {
  const player = color === 'white' ? 'w' : 'b';
  const board = Board.fromFen(fen);
  const side = positionalFacts(fen, [...moves]).sides[player];
  const found = structureOf(fen);
  const structure = found && { id: found.id, mine: found.owner === player };
  return {
    structure,
    lines: briefLines(lang, {
      structure,
      undeveloped: side.undeveloped.map((square) => ({
        piece: board.pieceAt(parseSquare(square))!.type as PieceLetter,
        square,
      })),
      kingInCentre: !side.castled && side.canCastle,
      breaks: side.breaks,
      hanging: positionFacts(fen)
        .hanging.filter((p) => p.color === player)
        .map((p) => ({ piece: p.piece, square: p.square })),
    }),
  };
}

export function describeReply(
  lang: CampTurnRequest['language'],
  fen: string,
  uci: string,
  history: readonly string[],
  opening: Opening | undefined,
): NonNullable<CampTurn['reply']> {
  const facts = moveFacts(fen, uci);
  const structureBefore = structureOf(fen)?.id ?? null;
  const structureAfter = facts ? (structureOf(afterFen(fen, uci))?.id ?? null) : null;
  const san = facts?.san ?? sanOf(fen, uci);
  const principles = movePrinciples(fen, uci, history);
  return {
    uci,
    san,
    text: replyText(lang, {
      san,
      principles: follows(opening, [...history, uci]) ? kept(principles) : principles,
      attacks: (facts?.attacks ?? []).map((p) => ({ piece: p.piece, square: p.square })),
      structure: structureAfter !== structureBefore ? structureAfter : null,
    }),
  };
}

const afterFen = (fen: string, uci: string) => {
  const chess = new Chess(fen);
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return chess.fen();
};

/** What players of the opponent's rating answer here, after `moves` from the start, for the study tree. */
async function replies(
  deps: CampDeps,
  fen: string,
  moves: string[],
  elo: number,
): Promise<CampTurn['branches']> {
  const rating = toLichess(elo, 'rapid');
  if (deps.explorer) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // The bot's move waits on these replies: a slow explorer must not hold the turn up.
      const position = await Promise.race([
        deps.explorer({ fen, rating, speeds: ['rapid', 'classical'] }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('the explorer is slow')), BOOK_WAIT_MS);
        }),
      ]);
      const total = position.moves.reduce((sum, m) => sum + gamesIn(m), 0);
      if (!total) return [];
      return position.moves
        .map((m) => ({ uci: m.uci, san: m.san, share: gamesIn(m) / total }))
        .filter((m) => m.share >= BOOK_MIN_SHARE)
        .slice(0, MAX_BRANCHES);
    } catch {
      // Maia below still knows what players of the rating answer.
    } finally {
      clearTimeout(timer);
    }
  }
  if (!deps.maia || moves.length >= MAIA_BRANCH_PLIES) return [];
  try {
    const [policy] = await deps.maia.policy([
      { fen: START, moves, eloSelf: rating, eloOppo: rating },
    ]);
    return Object.entries(policy?.moves ?? {})
      .filter(([, share]) => share >= MAIA_MIN_SHARE)
      .sort(([, a], [, b]) => b - a)
      .slice(0, MAX_BRANCHES)
      .map(([uci, share]) => ({ uci, san: sanOf(fen, uci), share }));
  } catch {
    return [];
  }
}
