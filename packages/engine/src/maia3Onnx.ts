import { Chess, type Move } from 'chess.js';
import {
  buildHistoryTokens,
  ensureModelNode,
  getMoveToIndex,
  HISTORY,
  Maia3NodeModel,
  mirrorMove,
} from 'maia3-js';
import {
  Maia3Error,
  type Maia3Policy,
  type Maia3Position,
  type Maia3Source,
  type Wdl,
} from './maia3.js';

const MODEL = 'maia3-5m';
const ELO_MAX = 5000;

export interface OnnxMaia3Options {
  /** The `maia3_5m.onnx` file; defaults to the copy bundled with maia3-js. */
  modelPath?: string;
  threads?: number;
}

interface Prepared {
  history: Chess[];
  board: Chess;
  after: Move[];
  eloSelf: number;
  eloOppo: number;
}

/**
 * Maia-3 in process through ONNX Runtime, answering exactly as the Python service does: the same
 * history (the position itself counts when no moves are given), rounding and terminal results.
 */
export class OnnxMaia3 implements Maia3Source {
  private constructor(private readonly model: Maia3NodeModel) {}

  static async load({ modelPath, threads = 1 }: OnnxMaia3Options = {}): Promise<OnnxMaia3> {
    const model = new Maia3NodeModel({
      modelPath: modelPath ?? (await ensureModelNode({ variant: '5m' })),
      intraOpNumThreads: threads,
    });
    await model.load();
    return new OnnxMaia3(model);
  }

  async health(): Promise<{ model: string }> {
    return { model: MODEL };
  }

  async close(): Promise<void> {
    await this.model.close();
  }

  async policy(positions: Maia3Position[]): Promise<Maia3Policy[]> {
    const prepared = positions.map((p, n) => {
      try {
        return prepare(p);
      } catch (error) {
        throw new Maia3Error(`position ${n}: ${(error as Error).message}`, 422);
      }
    });
    const results: (Maia3Policy | null)[] = prepared.map(({ board }) => {
      if (board.isCheckmate()) return { moves: {}, wdl: [0, 0, 1000], after: {} };
      if (board.moves().length === 0) return { moves: {}, wdl: [0, 1000, 0], after: {} };
      return null;
    });
    const live = prepared.flatMap((p, i) => (results[i] ? [] : [{ p, i }]));
    if (live.length === 0) return results as Maia3Policy[];

    const outs = await this.model.inferBatch(
      live.map(({ p }) => buildHistoryTokens(p.history)),
      live.map(({ p }) => p.eloSelf),
      live.map(({ p }) => p.eloOppo),
    );
    live.forEach(({ p, i }, row) => {
      results[i] = {
        moves: movePolicy(p.board, outs[row]!.logitsMove),
        wdl: wdlFromLogits(outs[row]!.logitsValue),
        after: {},
      };
    });

    // The position after a move is seen by the other side, so its ratings swap and its WDL is inverted.
    const after = live.flatMap(({ p, i }) => p.after.map((move) => ({ p, i, move })));
    if (after.length > 0) {
      const values = await this.model.inferBatch(
        after.map(({ p, move }) => {
          const next = new Chess(p.board.fen());
          next.move(move);
          return buildHistoryTokens([...p.history, next].slice(-HISTORY));
        }),
        after.map(({ p }) => p.eloOppo),
        after.map(({ p }) => p.eloSelf),
      );
      after.forEach(({ i, move }, row) => {
        const [win, draw, loss] = wdlFromLogits(values[row]!.logitsValue);
        results[i]!.after[move.lan] = [loss, draw, win];
      });
    }
    return results as Maia3Policy[];
  }
}

function prepare(position: Maia3Position): Prepared {
  let board: Chess;
  try {
    board = new Chess(position.fen);
  } catch (error) {
    throw new Error(`bad fen: ${(error as Error).message}`, { cause: error });
  }
  const history = [new Chess(board.fen())];
  for (const uci of position.moves ?? []) {
    if (!play(board, uci)) throw new Error(`illegal move ${uci}`);
    history.push(new Chess(board.fen()));
    if (history.length > HISTORY) history.shift();
  }
  const after = (position.wdlFor ?? []).map((uci) => {
    const move = legal(board, uci);
    if (!move) throw new Error(`illegal move ${uci}`);
    return move;
  });
  return { history, board, after, eloSelf: elo(position.eloSelf), eloOppo: elo(position.eloOppo) };
}

function elo(value: number): number {
  const rounded = Math.round(value);
  if (!(rounded >= 0 && rounded <= ELO_MAX)) throw new Error(`rating ${value} out of range`);
  return rounded;
}

function legal(board: Chess, uci: string): Move | undefined {
  return board.moves({ verbose: true }).find((m) => m.lan === uci);
}

function play(board: Chess, uci: string): boolean {
  const move = legal(board, uci);
  if (move) board.move(move);
  return move !== undefined;
}

function movePolicy(board: Chess, logits: Float32Array): Record<string, number> {
  const moveToIndex = getMoveToIndex();
  const black = board.turn() === 'b';
  // The model sees the board from the side to move: black moves are looked up mirrored.
  const legalMoves = board
    .moves({ verbose: true })
    .map((m) => ({ uci: m.lan, index: moveToIndex.get(black ? mirrorMove(m.lan) : m.lan) }))
    .filter((m): m is { uci: string; index: number } => m.index !== undefined)
    .sort((a, b) => a.index - b.index);
  const max = Math.max(...legalMoves.map((m) => logits[m.index]!));
  const exp = legalMoves.map((m) => Math.exp(logits[m.index]! - max));
  const total = exp.reduce((sum, e) => sum + e, 0);
  return Object.fromEntries(
    legalMoves
      .map((m, k) => [m.uci, Math.round((exp[k]! / total) * 1e6) / 1e6] as const)
      .sort((a, b) => b[1] - a[1]),
  );
}

/** Value logits come as [loss, draw, win]; permille rounding as in the maia3 package. */
function wdlFromLogits(logits: Float32Array): Wdl {
  const max = Math.max(logits[0]!, logits[1]!, logits[2]!);
  const [loss, draw, win] = [logits[0]!, logits[1]!, logits[2]!].map((v) => Math.exp(v - max));
  const total = loss! + draw! + win!;
  const scaled = [win!, draw!, loss!].map((v) => (v / total) * 1000);
  const ints = scaled.map(Math.trunc);
  const order = [0, 1, 2].sort((a, b) => scaled[b]! - ints[b]! - (scaled[a]! - ints[a]!));
  for (const k of order.slice(0, 1000 - ints.reduce((sum, v) => sum + v, 0))) ints[k]! += 1;
  return ints as Wdl;
}
