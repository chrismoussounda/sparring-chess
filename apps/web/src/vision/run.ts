import { squareColour, type VisionRound } from '@sparring/shared';
import { Chess, type Square } from 'chess.js';

export type VisionPick =
  | { kind: 'square'; square: string }
  | { kind: 'choice'; value: string }
  | { kind: 'move'; from: string; to: string };

/** How the round before ended, for the feedback line. */
export interface RoundResult {
  right: boolean;
  round: VisionRound;
  moves: number;
}

export interface VisionRun {
  index: number;
  round: VisionRound;
  score: number;
  /** Where the moving piece stands now (route and capture rounds). */
  at: string | null;
  taken: string[];
  moves: number;
  /** Checks (from + to) or attacked squares found so far. */
  found: string[];
  wrong: number;
  /** The last wrong pick, drawn on the board until the next pick. */
  miss: string | null;
  last: RoundResult | null;
  log: RoundResult[];
}

const fresh = (round: VisionRound) => ({
  round,
  at: round.kind === 'route' || round.kind === 'capture' ? round.from : null,
  taken: [],
  moves: 0,
  found: [],
  wrong: 0,
  miss: null,
});

export const startRun = (round: VisionRound): VisionRun => ({
  index: 0,
  score: 0,
  last: null,
  log: [],
  ...fresh(round),
});

/** The round is over once this is set; the caller then gives the next round to `nextRound`. */
export const solved = (run: VisionRun): boolean | null => {
  const { round } = run;
  switch (round.kind) {
    case 'route':
      return run.at === round.to ? run.moves <= round.fewest : null;
    case 'capture':
      return run.taken.length === round.pawns.length ? run.moves <= round.fewest : null;
    case 'checks':
    case 'attacked':
      return run.found.length === round.answers.length ? run.wrong === 0 : null;
    default:
      return run.last?.round === round ? run.last.right : null;
  }
};

export function nextRound(run: VisionRun, round: VisionRound): VisionRun {
  const right = solved(run) ?? false;
  const last = { right, round: run.round, moves: run.moves };
  return {
    ...run,
    ...fresh(round),
    index: run.index + 1,
    score: run.score + (right ? 1 : 0),
    last,
    log: [...run.log, last],
  };
}

const ownPiece = (fen: string, square: string) => {
  const chess = new Chess(fen);
  return chess.get(square as Square)?.color === chess.turn();
};

export function pick(run: VisionRun, choice: VisionPick): VisionRun {
  const { round } = run;
  const single = (right: boolean): VisionRun => ({
    ...run,
    last: { right, round, moves: 0 },
  });
  const cleared = { ...run, miss: null };
  switch (round.kind) {
    case 'find':
      return choice.kind === 'square' ? single(choice.square === round.square) : run;
    case 'name':
      return choice.kind === 'choice' ? single(choice.value === round.square) : run;
    case 'colour':
      return choice.kind === 'choice' ? single(choice.value === squareColour(round.square)) : run;
    case 'read':
      return choice.kind === 'move' ? single(choice.from + choice.to === round.uci) : run;
    case 'write':
      return choice.kind === 'choice' ? single(choice.value === round.san) : run;
    case 'route':
    case 'capture':
      if (choice.kind !== 'move' || choice.from !== run.at) return run;
      return {
        ...cleared,
        at: choice.to,
        moves: run.moves + 1,
        taken:
          round.kind === 'capture' &&
          round.pawns.includes(choice.to) &&
          !run.taken.includes(choice.to)
            ? [...run.taken, choice.to]
            : run.taken,
      };
    case 'checks': {
      if (choice.kind !== 'move') return run;
      const uci = choice.from + choice.to;
      if (run.found.includes(uci)) return cleared;
      if (round.answers.includes(uci)) return { ...cleared, found: [...run.found, uci] };
      return { ...run, wrong: run.wrong + 1, miss: uci };
    }
    case 'attacked': {
      if (choice.kind !== 'square' || !ownPiece(round.fen, choice.square)) return run;
      if (run.found.includes(choice.square)) return cleared;
      if (round.answers.includes(choice.square))
        return { ...cleared, found: [...run.found, choice.square] };
      return { ...run, wrong: run.wrong + 1, miss: choice.square };
    }
  }
}
