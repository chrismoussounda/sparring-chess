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
import { LichessNotConnected } from '../lichess/queue.js';
import {
  DEFAULT_SPEEDS,
  gamesIn,
  positionDistance,
  pickTreeMove,
  positionKey,
  scoreToCp,
  styleBias,
  timeClassOfControl,
  toLichess,
  winPercent,
  type ExplorerPosition,
  type ExplorerSpeed,
  type OpportunityLevel,
  type Personality,
  type Score,
  type ScoutStyle,
  type TimeControl,
  type TreeMove,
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
  imitate?: Imitation;
}

/** The opponent plays like a scouted player: their opening moves, then Maia leaning to their style. */
export interface Imitation {
  tree(position: string): Promise<TreeMove[]>;
  style: Pick<ScoutStyle, 'aggression' | 'tradeTendency'>;
  /** Their own Lichess-scale rating for the game's time class, for Maia. */
  rating: number | null;
}

export interface Steer {
  /** The past game's moves before the mistake, from the standard start. */
  line: string[];
}

export type ExplorerLookup = (request: {
  fen: string;
  rating: number;
  speeds: readonly ExplorerSpeed[];
}) => Promise<ExplorerPosition>;

/** Below this many games the explorer's choices are noise: the opening is over. */
export const BOOK_MIN_GAMES = 50;
/** A move this rare at the rating is not one the opponent would find. */
export const BOOK_MIN_SHARE = 0.02;
/** Plies past the mistake the explorer still steers, as move orders differ. */
export const BOOK_SLACK = 4;
/** The opponent's thinking is short; a slow explorer must not hold the game up. */
export const BOOK_WAIT_MS = 1500;
const NEAR_PLIES = 2;

/** The next move of the past game when this position is on its line, transpositions included. */
export function lineMove(line: readonly string[], fen: string): string | null {
  const i = linePositions(line).findIndex((key) => key === positionKey(fen));
  return i >= 0 && i < line.length ? line[i]! : null;
}

function linePositions(line: readonly string[]): string[] {
  const chess = new Chess();
  const keys = [positionKey(chess.fen())];
  for (const uci of line) {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    keys.push(positionKey(chess.fen()));
  }
  return keys;
}

/**
 * Among the moves players at the opponent's rating make here, the one that brings the game back
 * onto the past line, or nearest to it; null once the position is out of the explorer's book.
 */
export function bookMove(
  position: ExplorerPosition,
  fen: string,
  ply: number,
  line: readonly string[],
): string | null {
  const total = gamesIn(position);
  if (total < BOOK_MIN_GAMES) return null;
  const keys = linePositions(line);
  const fens = lineFens(line);
  let choice: { uci: string; distance: number; games: number } | null = null;
  for (const move of position.moves) {
    const games = gamesIn(move);
    if (games / total < BOOK_MIN_SHARE) continue;
    let after: string;
    try {
      after = afterMove(fen, move.uci);
    } catch {
      continue;
    }
    const key = positionKey(after);
    let distance = keys.includes(key) ? 0 : Infinity;
    for (let j = Math.max(0, ply + 1 - NEAR_PLIES); distance > 0 && j < fens.length; j++) {
      if (j > ply + 1 + NEAR_PLIES) break;
      distance = Math.min(
        distance,
        positionDistance({ fen: after, ply: ply + 1 }, { fen: fens[j]!, ply: j }),
      );
    }
    if (
      !choice ||
      distance < choice.distance ||
      (distance === choice.distance && games > choice.games)
    ) {
      choice = { uci: move.uci, distance, games };
    }
  }
  return choice?.uci ?? null;
}

function lineFens(line: readonly string[]): string[] {
  const chess = new Chess();
  const fens = [chess.fen()];
  for (const uci of line) {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    fens.push(chess.fen());
  }
  return fens;
}

function explorerSpeeds(timeControl: TimeControl): readonly ExplorerSpeed[] {
  const timeClass = timeClassOfControl(timeControl);
  if (!timeClass) return DEFAULT_SPEEDS;
  return [timeClass === 'daily' ? 'correspondence' : timeClass];
}

export interface OfferRequest extends Omit<PlayRequest, 'movetimeMs' | 'personality' | 'steer'> {
  level: OpportunityLevel;
  choice?: OpportunityChoice;
}

/** How a steered move was chosen: the past line, the explorer, or neither since the game left both. */
export type SteerSource = 'line' | 'book' | 'off';

export interface EngineMove {
  uci: string;
  /** The move came from the scouted player's own games. */
  tree?: boolean;
  /** Stockfish played in place of Maia for a human-like opponent. */
  standIn?: boolean;
  steer?: SteerSource;
}

export interface PlayEngine {
  play(fen: string, request: PlayRequest): Promise<EngineMove | null>;
  /** A move that hands the player a chance fitting their level, or null when none fits. */
  offer(fen: string, request: OfferRequest): Promise<Opportunity | null>;
  /** Centipawns from the side to move's point of view. */
  evaluate(fen: string): Promise<number>;
  /** The best line for the side to move, scored from its point of view. */
  line?(fen: string): Promise<{ score: Score; pv: string[] }>;
}

export interface PoolEngineDeps {
  maia?: Maia3Client | null;
  explorer?: ExplorerLookup | null;
  random?: () => number;
  onMaiaError?: (error: unknown) => void;
  onExplorerError?: (error: unknown) => void;
}

export function poolEngine(
  pool: EnginePool,
  { maia, explorer, random = Math.random, onMaiaError, onExplorerError }: PoolEngineDeps = {},
): PlayEngine {
  const steered = async (fen: string, request: PlayRequest, steer: Steer) => {
    const next = lineMove(steer.line, fen);
    if (next) return { uci: next, steer: 'line' } as const;
    if (!explorer || request.moves.length >= steer.line.length + BOOK_SLACK) return 'off';
    const rating = toLichess(request.elo, timeClassOfControl(request.timeControl));
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const position = await Promise.race([
        explorer({ fen, rating, speeds: explorerSpeeds(request.timeControl) }),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), BOOK_WAIT_MS);
        }),
      ]);
      if (!position) return null;
      const uci = bookMove(position, fen, request.moves.length, steer.line);
      return uci ? ({ uci, steer: 'book' } as const) : 'off';
    } catch (error) {
      // As without an explorer: the game is told at once that it left the line.
      if (error instanceof LichessNotConnected) return 'off';
      onExplorerError?.(error);
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const play = async (
    fen: string,
    {
      elo,
      movetimeMs,
      personality,
      timeControl,
      startFen,
      moves,
      playerRating,
      imitate,
    }: PlayRequest,
  ): Promise<EngineMove | null> => {
    if (personality === 'full') {
      const best = (await pool.analyse(fen, { limit: { movetimeMs } }, 'live')).bestMove;
      return best ? { uci: best } : null;
    }
    if (personality === 'human' && maia) {
      try {
        // Maia-3 learned from Lichess games, whose ratings run higher than chess.com's.
        const rating = imitate?.rating ?? toLichess(elo, timeClassOfControl(timeControl));
        const [policy] = await maia.policy([
          { fen: startFen, moves, eloSelf: rating, eloOppo: playerRating ?? rating },
        ]);
        const human =
          policy && (imitate ? styleBias(policy.moves, fen, imitate.style) : policy.moves);
        const move = human && sampleHumanMove(human, random);
        if (move) return { uci: move };
      } catch (error) {
        onMaiaError?.(error);
      }
    }
    const move = await playMove(pool, fen, { elo, movetimeMs, priority: 'live', random });
    if (!move) return null;
    return personality === 'human' ? { uci: move, standIn: true } : { uci: move };
  };

  return {
    play: async (fen, request) => {
      if (request.imitate) {
        const theirs = await request.imitate.tree(positionKey(fen)).catch((error: unknown) => {
          onExplorerError?.(error);
          return [];
        });
        const uci = pickTreeMove(theirs, random);
        if (uci) return { uci, tree: true };
      }
      if (!request.steer) return play(fen, request);
      const book = await steered(fen, request, request.steer);
      if (book && book !== 'off') return book;
      const move = await play(fen, request);
      return move && book === 'off' ? { ...move, steer: 'off' } : move;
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
    line: async (fen) => {
      const top = (await pool.analyse(fen, { limit: { depth: 12 } }, 'live')).lines[0];
      return { score: top?.score ?? { cp: 0 }, pv: top?.pv ?? [] };
    },
  };
}

const OFFER_DEPTH = 12;
/** Quiet positions rarely hold a gift among the top 6 moves; 10 finds one about twice as often. */
const OFFER_LINES = 10;

function afterMove(fen: string, uci: string): string {
  const chess = new Chess(fen);
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return chess.fen();
}

/**
 * Engine lines, searched in the live lane by default so the coach keeps up with the game;
 * background scans use the batch lane and wait behind live games.
 */
export function poolLines(pool: EnginePool, depth: number, lane: 'live' | 'batch' = 'live') {
  return {
    lines: async (fen: string, multiPv: number): Promise<EngineLine[]> => {
      const analysis = await pool.analyse(fen, { limit: { depth }, multiPv }, lane);
      return analysis.lines.map((line) => ({ moves: line.pv, score: line.score }));
    },
  };
}
