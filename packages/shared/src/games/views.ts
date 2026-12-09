import { z } from 'zod';
import type { Side } from '../chess/game.js';
import { GAME_SOURCES } from './record.js';
import type { Suggestion } from '../coach/human.js';
import { coachToneSchema } from '../coach/settings.js';
import type { Phase } from '../chess/structure.js';
import type { MoveClass } from '../eval/classify.js';
import type { MoveReason } from '../coach/reason.js';
import { WEAKNESS_KINDS, type PlayerProfile, type Weakness } from '../profile.js';
import { PUZZLE_THEMES, type PuzzleTheme } from '../lichessPuzzles.js';
import type { PuzzleGoal, PuzzleMove } from '../puzzles.js';
import { SUPPORTED_LANGUAGES, type Language } from '../i18n.js';
import type { GameSource } from './record.js';

export const MAX_PGN_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_PGN_UPLOAD_GAMES = 500;

export const uploadGamesSchema = z.object({
  pgn: z.string().min(1).max(MAX_PGN_UPLOAD_BYTES),
  /** For games where neither name is the player's, e.g. over-the-board games. */
  color: z.enum(['white', 'black']).optional(),
});

export interface UploadGamesResponse {
  found: number;
  added: number;
  skipped: number;
}

export const gamesQuerySchema = z.object({
  player: z.string(),
  source: z.enum(GAME_SOURCES).optional(),
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type AnalysisStatus = 'pending' | 'running' | 'done' | 'failed';
export type MistakeStatus = 'new' | 'repeated' | 'improving' | 'fixed';

export interface GameListItem {
  id: string;
  source: GameSource;
  white: string;
  black: string;
  whiteRating: number | null;
  blackRating: number | null;
  result: string;
  myColor: Side;
  timeControl: string | null;
  timeClass: string | null;
  playedAt: string;
  openingEco: string | null;
  openingName: string | null;
  analysisStatus: AnalysisStatus;
  accuracy: { white: number | null; black: number | null };
  /** One of a new player's first online games: the review comments every mistake. */
  firstOnline: boolean;
  mistakes: number;
}

/**
 * A move graded fine only because the game was already decided, yet it gave up material or a lot
 * of eval. `pawns` is the material behind the best line, or the eval drop for `eval`.
 */
export interface MoveNote {
  position: 'won' | 'lost';
  cause: 'allowed' | 'missed' | 'eval' | 'mate';
  motif: string | null;
  pawns: number;
}

/**
 * Why a move is bad, as data the web words in the player's language. `line` (SAN) starts with the
 * best move for `mateMissed`, `misses`, `missesIdea` and `eval`, else with the reply to the move.
 * `pawns` is the material won or lost, or the mate's length for the mate kinds.
 */
export interface MoveExplanation {
  kind: 'mateMissed' | 'mateAllowed' | 'loses' | 'misses' | 'allows' | 'missesIdea' | 'eval';
  line: string[];
  motif: string | null;
  pawns: number;
  piece: { type: string; square: string } | null;
  /** Taking the line's first move back, then the answer that punishes it. */
  takeBack?: string[];
}

export interface MoveView {
  ply: number;
  fen: string;
  uci: string;
  classification: MoveClass;
  winBefore: number;
  winAfter: number;
  /** Best score before the move, from White's side. */
  evalCp: number | null;
  mate: number | null;
  bestMove: string | null;
  pv: string[];
  clockMs: number | null;
  note: MoveNote | null;
  explanation: MoveExplanation | null;
  /** Near-best moves for a human, the human best move first. */
  suggestions: Suggestion[];
}

export interface MistakeView {
  id: string;
  gameId: string;
  ply: number;
  fen: string;
  played: string;
  best: string;
  bestLine: string[];
  classification: MoveClass;
  drop: number;
  phase: Phase;
  timeTrouble: boolean;
  missedMotifs: string[];
  allowedMotifs: string[];
  familyId: string;
  status: MistakeStatus;
  timesSeen: number;
}

export interface GameDetail extends Omit<GameListItem, 'mistakes'> {
  player: string;
  playerName: string;
  canEdit: boolean;
  pgn: string;
  moves: MoveView[];
  mistakes: MistakeView[];
  reasons: MoveReason[];
}

/** A mistake from the player's own games, a chance they missed against Sparring, or a Lichess puzzle. */
export type PuzzleSource = 'mistake' | 'chance' | 'lichess';

export interface LichessPuzzleInfo {
  rating: number;
  plays: number;
  playerRating: number;
}

export interface PuzzleView {
  id: string;
  source: PuzzleSource;
  /** Null for a chance (sparring games are not stored) and a Lichess puzzle. */
  gameId: string | null;
  ply: number;
  fen: string;
  /** The opponent's move that led to `fen`, when it is known. */
  lastMove?: string;
  /** The engine's line from the puzzle position; the player plays the even indexes. */
  line: string[];
  /** Candidate moves at each of the player's turns, to accept moves that keep the result. */
  steps: PuzzleMove[][];
  goal: PuzzleGoal | null;
  mateIn?: number;
  lost: boolean;
  played: string;
  motifs: string[];
  /** Ideas the played move let the opponent use, so a filtered session can say why a puzzle is in it. */
  allowed: string[];
  explanation: MoveExplanation | null;
  status: MistakeStatus;
  timesSeen: number;
  timesFixed: number;
  opponent: string;
  playedAt: string;
  lichess?: LichessPuzzleInfo;
}

export const puzzleAttemptSchema = z.object({
  success: z.boolean(),
  timeMs: z.number().int().min(0).max(3_600_000),
  hints: z.number().int().min(0).max(3).default(0),
});

export const puzzleSessionQuerySchema = z.object({ since: z.coerce.date() });

export interface PuzzleSessionItem {
  puzzleId: string;
  source: PuzzleSource;
  gameId: string | null;
  ply: number;
  opponent: string;
  playedAt: string;
  motifs: string[];
  success: boolean;
  hints: number;
  timeMs: number;
  at: string;
  status: MistakeStatus;
  nextDueAt: string | null;
}

export interface PuzzleSessionView {
  /** Oldest first. */
  attempts: PuzzleSessionItem[];
  /** Seen puzzles due now, and puzzles never tried yet. */
  waiting: { review: number; unseen: number };
  /** Lichess puzzles can fill another session, whatever is waiting. */
  lichess: boolean;
}

export interface ProfileResponse {
  profile: PlayerProfile | null;
}

export interface ChanceCount {
  answered: number;
  taken: number;
}

export interface ChanceThemeStats extends ChanceCount {
  theme: string;
  /** The last {@link CHANCE_RECENT_DAYS} days. */
  recent: ChanceCount;
  /** Before them. */
  before: ChanceCount;
}

export const CHANCE_RECENT_DAYS = 28;

export interface ChancesResponse {
  /** Most answered first. */
  themes: ChanceThemeStats[];
}

export const weaknessRefSchema = z.object({
  kind: z.enum(WEAKNESS_KINDS),
  key: z.string().max(300).default(''),
});
export type WeaknessRef = z.infer<typeof weaknessRefSchema>;

export const puzzleNextQuerySchema = z.object({
  kind: z.enum(WEAKNESS_KINDS).optional(),
  key: z.string().max(300).default(''),
  theme: z.enum(PUZZLE_THEMES as [PuzzleTheme, ...PuzzleTheme[]]).optional(),
});

export interface WeaknessPosition {
  mistakeId: string;
  gameId: string;
  ply: number;
  fen: string;
  played: string;
  best: string;
  classification: MoveClass;
  drop: number;
  /** For an idea: whether the move missed it, allowed it, or both. */
  idea?: 'missed' | 'allowed' | 'both';
  opponent: string;
  playedAt: string;
  status: MistakeStatus;
  timesSeen: number;
  nextDueAt: string | null;
}

export interface WeaknessResponse {
  /** Null when the latest profile no longer lists it. */
  weakness: Weakness | null;
  /** Costliest first. */
  positions: WeaknessPosition[];
}

export const summaryRequestSchema = z.object({
  lang: z.enum(SUPPORTED_LANGUAGES),
  tone: coachToneSchema.default('neutral'),
});

/** A move comment in a game review: like a summary, plus the simple words setting. */
export const commentRequestSchema = summaryRequestSchema.extend({
  simple: z.boolean().optional(),
});

export interface MoveCommentView {
  ply: number;
  text: string;
  /** `facts` when the coach could not write it now; it is written on a later visit. */
  source: 'coach' | 'facts';
}

export interface MoveCommentsResponse {
  /** Every mistake of the player, in move order. */
  comments: MoveCommentView[];
  /** The player used today's coach messages: some comments are facts for now. */
  limited: boolean;
}

export interface GameSummaryView {
  lang: Language;
  lessons: string[];
  source: 'llm' | 'facts';
  createdAt: string;
}

export interface GameSummaryResponse {
  summary: GameSummaryView;
  /** The player used today's AI summaries: these lessons come from the engine facts. */
  limited: boolean;
}
