import {
  findOpportunities,
  MAX_OPPORTUNITY_GAIN,
  MIN_OPPORTUNITY_GAIN,
  pickOpportunity,
  type EngineLine,
  type Opportunity,
  type OpportunityChoice,
} from '@sparring/coach';
import { Chess } from 'chess.js';
import { playMove, sampleHumanMove, type EnginePool, type Maia3Client } from '@sparring/engine';
import {
  positionDistance,
  START_FEN,
  scoreToCp,
  timeClassOfControl,
  toLichess,
  winPercent,
  type OpportunityLevel,
  type Personality,
  type SimilarityInput,
  type TimeControl,
} from '@sparring/shared';

export interface PlayRequest {
  /** The opponent's rating, on the chess.com scale the player knows. */
  elo: number;
  movetimeMs: number;
  personality: Personality;
  timeControl: TimeControl;
  /** The whole game, since Maia-3 reads the positions before the current one. */
  startFen: string;
  moves: string[];
  /** The player's own Lichess-scale rating, when their games tell it; else the opponent's is used. */
  playerRating?: number | null;
  /** Steers a revenge game toward the position of a past mistake. */
  steer?: Steer;
}

export interface Steer {
  /** The past game's moves before the mistake, from the standard start. */
  line: string[];
  goal: SimilarityInput;
}

/** Win-% points the opponent may give up to head for the target, so it stays a fair game. */
export const STEER_MAX_LOSS = 8;
/** Win-% points one unit of distance is worth when choosing among the fair moves. */
export const STEER_DISTANCE_WEIGHT = 1.5;
const STEER_LINES = 6;

/** The next move of the past game while this game is still on its line. */
export function lineMove(steer: Steer, startFen: string, moves: readonly string[]): string | null {
  if (startFen !== START_FEN || moves.length >= steer.line.length) return null;
  return moves.every((m, i) => steer.line[i] === m) ? steer.line[moves.length]! : null;
}

export interface OfferRequest extends Omit<PlayRequest, 'movetimeMs' | 'personality' | 'steer'> {
  level: OpportunityLevel;
  choice?: OpportunityChoice;
}

export interface EngineMove {
  uci: string;
  /** Stockfish played in place of Maia for a human-like opponent. */
  standIn?: boolean;
}

export interface PlayEngine {
  play(fen: string, request: PlayRequest): Promise<EngineMove | null>;
  /** A move that hands the player a chance fitting their level, or null when none fits. */
  offer(fen: string, request: OfferRequest): Promise<Opportunity | null>;
  /** Centipawns from the side to move's point of view. */
  evaluate(fen: string): Promise<number>;
}

export interface PoolEngineDeps {
  maia?: Maia3Client | null;
  random?: () => number;
  onMaiaError?: (error: unknown) => void;
}

export function poolEngine(
  pool: EnginePool,
  { maia, random = Math.random, onMaiaError }: PoolEngineDeps = {},
): PlayEngine {
  return {
    play: async (
      fen,
      { elo, movetimeMs, personality, timeControl, startFen, moves, playerRating, steer },
    ) => {
      if (steer) {
        const next = lineMove(steer, startFen, moves);
        if (next) return { uci: next };
        const steered = await steerMove(pool, fen, moves.length, steer, movetimeMs);
        if (steered) return { uci: steered };
      }
      if (personality === 'full') {
        const best = (await pool.analyse(fen, { limit: { movetimeMs } }, 'live')).bestMove;
        return best ? { uci: best } : null;
      }
      if (personality === 'human' && maia) {
        try {
          // Maia-3 learned from Lichess games, whose ratings run higher than chess.com's.
          const rating = toLichess(elo, timeClassOfControl(timeControl));
          const [policy] = await maia.policy([
            { fen: startFen, moves, eloSelf: rating, eloOppo: playerRating ?? rating },
          ]);
          const move = policy && sampleHumanMove(policy.moves, random);
          if (move) return { uci: move };
        } catch (error) {
          onMaiaError?.(error);
        }
      }
      const move = await playMove(pool, fen, { elo, movetimeMs, priority: 'live', random });
      if (!move) return null;
      return personality === 'human' ? { uci: move, standIn: true } : { uci: move };
    },
    offer: async (fen, { elo, level, choice, timeControl, startFen, moves, playerRating }) => {
      const top = await pool.analyse(
        fen,
        { limit: { depth: OFFER_DEPTH }, multiPv: OFFER_LINES },
        'live',
      );
      const best = top.lines[0];
      if (!best) return null;
      const cap = level === 'beginner' ? Infinity : MAX_OPPORTUNITY_GAIN;
      const band = top.lines.filter((line) => {
        const gain = winPercent(best.score) - winPercent(line.score);
        return line.pv[0] && gain >= MIN_OPPORTUNITY_GAIN && gain <= cap;
      });
      if (band.length === 0) return null;
      const replies = await Promise.all(
        band.map((line) =>
          pool.analyse(afterMove(fen, line.pv[0]!), { limit: { depth: OFFER_DEPTH } }, 'live'),
        ),
      );
      const rating = toLichess(elo, timeClassOfControl(timeControl));
      const player = playerRating ?? rating;
      const policies = maia
        ? await maia
            .policy([
              { fen: startFen, moves, eloSelf: rating, eloOppo: player },
              ...band.map((line) => ({
                fen: startFen,
                moves: [...moves, line.pv[0]!],
                eloSelf: player,
                eloOppo: rating,
              })),
            ])
            .catch((error: unknown) => {
              onMaiaError?.(error);
              return null;
            })
        : null;
      const chances = findOpportunities({
        fen,
        bestScore: best.score,
        level,
        candidates: band.map((line, i) => {
          const uci = line.pv[0]!;
          return {
            uci,
            replies: replies[i]!.lines.map((l) => ({ moves: l.pv, score: l.score })),
            ...(policies && {
              naturalness: policies[0]?.moves[uci] ?? 0,
              findProbabilities: policies[i + 1]?.moves ?? {},
            }),
          };
        }),
      });
      return pickOpportunity(chances, choice);
    },
    evaluate: async (fen) => {
      const analysis = await pool.analyse(fen, { limit: { depth: 12 } }, 'live');
      const score = analysis.lines[0]?.score;
      return score ? scoreToCp(score) : 0;
    },
  };
}

async function steerMove(
  pool: EnginePool,
  fen: string,
  ply: number,
  steer: Steer,
  movetimeMs: number,
): Promise<string | null> {
  const { lines } = await pool.analyse(
    fen,
    { limit: { movetimeMs }, multiPv: STEER_LINES },
    'live',
  );
  const best = lines[0];
  if (!best) return null;
  let choice: string | null = null;
  let top = -Infinity;
  for (const line of lines) {
    const uci = line.pv[0];
    const win = winPercent(line.score);
    if (!uci || winPercent(best.score) - win > STEER_MAX_LOSS) continue;
    const distance = positionDistance({ fen: afterMove(fen, uci), ply: ply + 1 }, steer.goal);
    const value = win - STEER_DISTANCE_WEIGHT * distance;
    if (value > top) [choice, top] = [uci, value];
  }
  return choice;
}

const OFFER_DEPTH = 12;
/** Quiet positions rarely hold a gift among the top 6 moves; 10 finds one about twice as often. */
const OFFER_LINES = 10;

function afterMove(fen: string, uci: string): string {
  const chess = new Chess(fen);
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return chess.fen();
}

/** Engine lines for the coach, searched in the live lane so they keep up with the game. */
export function poolLines(pool: EnginePool, depth: number) {
  return {
    lines: async (fen: string, multiPv: number): Promise<EngineLine[]> => {
      const analysis = await pool.analyse(fen, { limit: { depth }, multiPv }, 'live');
      return analysis.lines.map((line) => ({ moves: line.pv, score: line.score }));
    },
  };
}
