import {
  CP_CEILING,
  type Difficulty,
  type Principle,
  type Score,
  type Suggestion,
  type SuggestionKind,
} from '@sparring/shared';
import {
  cook,
  moveFacts,
  OUTCOME_MOTIFS,
  playerLine,
  positionFacts,
  type Motif,
  type MoveFacts,
  type PositionFacts,
} from '@sparring/tactics';
import type { EngineLine } from './report.js';
import { lineToSan } from './san.js';

export interface HumanSuggestion {
  uci: string;
  san: string;
  line: string[];
  /** Side to move's point of view. */
  score: Score;
  kind: SuggestionKind;
  principle?: Principle;
  /** Tactical motifs of the line, outcome tags left out. */
  motifs: Motif[];
  /** Maia probability at the level asked for, when known. */
  humanProbability?: number;
  /** Known when Maia answered, and always `advanced` for an engine-only move. */
  difficulty?: Difficulty;
  /** 1 for the engine's top move. */
  engineRank: number;
}

export interface HumanSuggestionsInput {
  fen: string;
  /** Engine lines for `fen`, best first. */
  lines: readonly EngineLine[];
  /** Maia move probabilities for the side to move, by UCI move. */
  humanProbabilities?: Readonly<Record<string, number>>;
  /** How far below the best move a candidate may score, in centipawns. */
  marginCp?: number;
}

/** A position for the human model, ratings on the Lichess scale as Maia-3 expects. */
export interface HumanPosition {
  fen: string;
  /** Moves played from `fen` to reach the position: the model reads the recent history. */
  moves: string[];
  eloSelf: number;
  eloOppo: number;
}

export type HumanModel = (positions: HumanPosition[]) => Promise<Record<string, number>[]>;

/** Suggestions aim a little above the mover's level, so they teach without being out of reach. */
export const HUMAN_LEVEL_STEP = 100;

/** The probabilities worth keeping for a move: the played move and the engine's candidates. */
export function keptProbabilities(
  probabilities: Readonly<Record<string, number>>,
  played: string,
  lines: readonly EngineLine[],
): Record<string, number> {
  const kept: Record<string, number> = {};
  for (const uci of [played, ...lines.map((l) => l.moves[0])]) {
    if (uci) kept[uci] = probabilities[uci] ?? 0;
  }
  return kept;
}

export const DEFAULT_MARGIN_CP = 40;
/** Lichess puzzles stop at the mover's 4th move: longer lines are not a short, concrete idea. */
const MAX_TACTIC_PLIES = 7;
const MAX_LINE_PLIES = 8;
const EASY_PROBABILITY = 0.25;
const MEDIUM_PROBABILITY = 0.08;
/** A move Maia almost never plays is hard to find whatever rule it follows. */
const ENGINE_ONLY_PROBABILITY = 0.02;
/**
 * Maia spreads little weight over book moves outside the main one (1. Nf3 gets 2-5 % beside 1. e4),
 * so a move that follows a named rule is held to a lower floor and is never worse than medium.
 */
const PRINCIPLE_ENGINE_ONLY_PROBABILITY = 0.01;

/** What the player is shown: the human best move first, at most `limit` moves. */
export function suggestionViews(suggestions: readonly HumanSuggestion[], limit = 3): Suggestion[] {
  return suggestions.slice(0, limit).map((s) => ({
    uci: s.uci,
    san: s.san,
    kind: s.kind,
    ...(s.principle && { principle: s.principle }),
    ...(s.difficulty && { difficulty: s.difficulty }),
  }));
}

const NOT_TACTICAL: ReadonlySet<Motif> = new Set<Motif>([
  ...(OUTCOME_MOTIFS as ReadonlySet<Motif>),
  'quietMove',
  'defensiveMove',
  'advancedPawn',
  'castling',
  'collinearMove',
  'kingsideAttack',
  'queensideAttack',
  'pawnEndgame',
  'queenEndgame',
  'rookEndgame',
  'bishopEndgame',
  'knightEndgame',
  'queenRookEndgame',
]);

/** Comparable centipawns: any mate beats any eval, a shorter mate beats a longer one. */
function comparable(score: Score): number {
  if ('mate' in score) {
    const plies = Math.min(Math.abs(score.mate), 99);
    return score.mate > 0 ? CP_CEILING + 100 - plies : -CP_CEILING - 100 + plies;
  }
  return Math.max(-CP_CEILING, Math.min(CP_CEILING, score.cp));
}

function tacticalMotifs(fen: string, moves: readonly string[]): Motif[] {
  const plies = Math.min(moves.length, MAX_TACTIC_PLIES);
  const odd = plies % 2 === 1 ? plies : plies - 1;
  if (odd < 1) return [];
  try {
    const motifs = cook(playerLine(fen, moves.slice(0, odd)));
    const mates = motifs.some((m) => m === 'mate');
    return motifs.filter((m) => !NOT_TACTICAL.has(m) || (mates && m === 'mate'));
  } catch {
    return [];
  }
}

const homeRank = (facts: MoveFacts) => (facts.color === 'w' ? '1' : '8');
const CENTRE = new Set(['d4', 'e4', 'd5', 'e5']);

function principleOf(
  fen: string,
  facts: MoveFacts,
  position: PositionFacts,
): Principle | undefined {
  const from = facts.uci.slice(0, 2);
  const to = facts.uci.slice(2, 4);
  if (facts.san.startsWith('O-O')) return 'castle';
  if (position.hanging.some((p) => p.square === from && p.color === facts.color)) {
    if (!facts.leftHanging.some((p) => p.square === to)) return 'save-piece';
  }
  if (facts.createdTargets.length > 0 || facts.attacks.some((a) => isLoose(position, a.square))) {
    if (!facts.leftHanging.length) return 'attack-loose';
  }
  if ((facts.piece === 'n' || facts.piece === 'b') && from[1] === homeRank(facts)) return 'develop';
  if (facts.piece === 'p' && CENTRE.has(to)) return 'centre';
  if ((facts.piece === 'r' || facts.piece === 'q') && from[0] !== to[0] && openFile(fen, to[0]!)) {
    return 'open-file';
  }
  return undefined;
}

const isLoose = (position: PositionFacts, square: string) =>
  position.loose.some((p) => p.square === square && p.color !== position.turn);

function openFile(fen: string, file: string): boolean {
  const rows = fen.split(' ')[0]!.split('/');
  const index = file.charCodeAt(0) - 97;
  return rows.every((row) => {
    let column = 0;
    for (const c of row) {
      if (/\d/.test(c)) column += Number(c);
      else {
        if (column === index && (c === 'p' || c === 'P')) return false;
        column += 1;
      }
    }
    return true;
  });
}

function difficultyOf(probability: number, namedRule: boolean): Difficulty {
  if (probability >= EASY_PROBABILITY) return 'easy';
  if (probability >= MEDIUM_PROBABILITY || namedRule) return 'medium';
  return 'advanced';
}

/**
 * The engine's moves within a small margin of the best, labelled for a human: the "human best
 * move" comes first (the likeliest Maia move that is not engine-only), the engine's order breaks ties.
 */
export function humanSuggestions(input: HumanSuggestionsInput): HumanSuggestion[] {
  const top = input.lines[0];
  if (!top?.moves[0]) return [];
  const margin = input.marginCp ?? DEFAULT_MARGIN_CP;
  const best = comparable(top.score);
  const position = positionFacts(input.fen);
  const seen = new Set<string>();
  const suggestions: HumanSuggestion[] = [];

  input.lines.forEach((line, index) => {
    const uci = line.moves[0];
    if (!uci || seen.has(uci)) return;
    if (index > 0 && best - comparable(line.score) > margin) return;
    const facts = moveFacts(input.fen, uci);
    if (!facts) return;
    seen.add(uci);
    // A quiet move whose line holds a tactic later on is not one: the player would not see it.
    const forcing = facts.captured !== null || facts.check || facts.createdTargets.length > 0;
    const motifs = forcing ? tacticalMotifs(input.fen, line.moves) : [];
    const principle = principleOf(input.fen, facts, position);
    const probability = input.humanProbabilities?.[uci];
    const known = input.humanProbabilities !== undefined;
    const floor = principle ? PRINCIPLE_ENGINE_ONLY_PROBABILITY : ENGINE_ONLY_PROBABILITY;
    const rare = known && (probability ?? 0) < floor;
    // Without a named rule, a move humans often play is still a natural one, not the engine's.
    const natural = (probability ?? 0) >= MEDIUM_PROBABILITY;
    const kind: SuggestionKind = motifs.length
      ? 'tactical'
      : (principle && !rare) || natural
        ? 'principle'
        : 'engine-only';
    const difficulty: Difficulty | undefined =
      kind === 'engine-only'
        ? 'advanced'
        : known
          ? difficultyOf(probability ?? 0, kind === 'principle' && principle !== undefined)
          : undefined;
    suggestions.push({
      uci,
      san: facts.san,
      line: lineToSan(input.fen, line.moves.slice(0, MAX_LINE_PLIES)),
      score: line.score,
      kind,
      ...(principle && { principle }),
      motifs,
      ...(known && { humanProbability: probability ?? 0 }),
      ...(difficulty && { difficulty }),
      engineRank: index + 1,
    });
  });

  return suggestions.sort((a, b) => {
    const engineOnly = Number(a.kind === 'engine-only') - Number(b.kind === 'engine-only');
    if (engineOnly) return engineOnly;
    const human = (b.humanProbability ?? 0) - (a.humanProbability ?? 0);
    return human || a.engineRank - b.engineRank;
  });
}
