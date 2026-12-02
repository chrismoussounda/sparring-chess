import { join, resolve } from 'node:path';
import { Chess } from 'chess.js';
import { UciEngine } from './uci-engine.js';

export const MAIA1_LEVELS = [1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900] as const;
export type Maia1Level = (typeof MAIA1_LEVELS)[number];

export interface MaiaPolicy {
  /** Probability (0..1) that a human at the level plays each legal move, by UCI. */
  moves: Record<string, number>;
  /** Expected score (0..1) for the side to move, from the network's value head. */
  score: number;
}

export interface Maia1Options {
  path: string;
  weightsDir: string;
  timeoutMs?: number;
}

export interface MaiaPosition {
  fen: string;
  /** Moves played from `fen` (UCI): Maia reads the last positions, so the history matters. */
  moves?: string[];
}

export function maia1Level(elo: number): Maia1Level {
  const level = Math.round(Math.min(1900, Math.max(1100, elo)) / 100) * 100;
  return level as Maia1Level;
}

const MOVE_STAT = /^info string ([a-h][1-8][a-h][1-8][qrbn]?)\s+\(\s*\d+\s*\).*\(P:\s*([\d.]+)%\)/;
const NODE_STAT = /^info string node\s.*\(WL:\s*(-?[\d.]+)\)/;

export function parseMoveStat(line: string): { move: string; p: number } | null {
  const match = MOVE_STAT.exec(line);
  return match ? { move: match[1]!, p: Number(match[2]) / 100 } : null;
}

// lc0 writes castling as the king taking its own rook.
const CASTLING: Record<string, string> = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };

/** Reads an lc0 move as standard UCI, or null when it is not legal in the position. */
export function lc0MoveReader({ fen, moves = [] }: MaiaPosition): (move: string) => string | null {
  const chess = new Chess(fen);
  for (const move of moves) chess.move(move);
  const legal = new Set(chess.moves({ verbose: true }).map((m) => m.lan));
  return (move) => {
    if (legal.has(move)) return move;
    const castle = CASTLING[move];
    return castle && legal.has(castle) && chess.get(move.slice(0, 2) as 'e1')?.type === 'k'
      ? castle
      : null;
  };
}

export function parseNodeValue(line: string): number | null {
  const match = NODE_STAT.exec(line);
  return match ? Number(match[1]) : null;
}

/** Maia-1 through lc0: one node of search returns the network's policy, the human move distribution. */
export class Maia1 {
  private constructor(
    private readonly engine: UciEngine,
    private readonly weightsDir: string,
  ) {}

  static async create({ path, weightsDir, timeoutMs }: Maia1Options): Promise<Maia1> {
    // lc0 sharpens the policy by default (PolicyTemperature 1.359); Maia's distribution needs 1.
    const engine = new UciEngine({
      path,
      timeoutMs,
      options: { PolicyTemperature: 1, VerboseMoveStats: true, Threads: 1 },
    });
    await engine.start();
    return new Maia1(engine, resolve(weightsDir));
  }

  get alive() {
    return this.engine.alive;
  }

  async policy({ fen, moves = [] }: MaiaPosition, elo: number): Promise<MaiaPolicy> {
    const weights = join(this.weightsDir, `maia-${maia1Level(elo)}.pb.gz`);
    const standard = lc0MoveReader({ fen, moves });
    const raw: Record<string, number> = {};
    let value = 0;
    await this.engine.run(
      [
        `setoption name WeightsFile value ${weights}`,
        // Without it lc0 answers from the tree and cache of the last query, made with other weights.
        'ucinewgame',
        `position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`,
        'go nodes 1',
      ],
      (line) => {
        const stat = parseMoveStat(line);
        const move = stat && standard(stat.move);
        if (stat && move) raw[move] = stat.p;
        const node = parseNodeValue(line);
        if (node !== null) value = node;
      },
    );
    const total = Object.values(raw).reduce((sum, p) => sum + p, 0);
    const policy: Record<string, number> = {};
    for (const [move, p] of Object.entries(raw)) policy[move] = total > 0 ? p / total : 0;
    return { moves: policy, score: (value + 1) / 2 };
  }

  close(): Promise<void> {
    return this.engine.quit();
  }
}
