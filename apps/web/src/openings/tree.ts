import {
  ideaAt,
  parseUci,
  positionKey,
  type CoverageGap,
  type OpeningIdea,
  type RepertoireColor,
  type RepertoireMove,
} from '@sparring/shared';
import { Chess } from 'chess.js';

/** Black's repertoire is built against White's first move. */
export type BlackSection = 'e4' | 'd4' | 'others';

export const SECTION_LINES: Record<BlackSection, string[]> = {
  e4: ['e2e4'],
  d4: ['d2d4'],
  others: [],
};

export function sectionOf(line: readonly string[]): BlackSection {
  if (line[0] === 'e2e4') return 'e4';
  if (line[0] === 'd2d4') return 'd4';
  return 'others';
}

export interface LineStep {
  uci: string;
  san: string;
}

/** Replays a line from the start; stops at the first illegal move. */
export function walkLine(ucis: readonly string[]) {
  const chess = new Chess();
  const steps: LineStep[] = [];
  for (const uci of ucis) {
    try {
      steps.push({ uci, san: chess.move(parseUci(uci)).san });
    } catch {
      break;
    }
  }
  return { chess, steps };
}

export function movesAt(moves: readonly RepertoireMove[], fen: string) {
  const position = positionKey(fen);
  return moves.filter((move) => move.position === position);
}

export function lineSaved(moves: readonly RepertoireMove[], ucis: readonly string[]) {
  const known = new Set(moves.map((move) => `${move.position}|${move.uci}`));
  const chess = new Chess();
  for (const uci of ucis) {
    if (!known.has(`${positionKey(chess.fen())}|${uci}`)) return false;
    chess.move(parseUci(uci));
  }
  return true;
}

/** The line to open for a gap: a missing reply is played so the player picks the answer. */
export const gapLine = (gap: CoverageGap) =>
  gap.kind === 'reply' && gap.move ? [...gap.line, gap.move.uci] : gap.line;

export function gapInSection(gap: CoverageGap, color: RepertoireColor, section: BlackSection) {
  if (color === 'white') return true;
  const line = gapLine(gap);
  return line.length === 0 ? section === 'others' : sectionOf(line) === section;
}

/** "1.e4 e5 2.Nf3", from the start position. */
export const lineText = (sans: readonly string[]) =>
  sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(' ');

/** The idea card of the deepest position on a line that has one. */
export function ideaOnLine(line: readonly string[]): OpeningIdea | undefined {
  const chess = new Chess();
  let found: OpeningIdea | undefined;
  for (const uci of line) {
    try {
      chess.move(parseUci(uci));
    } catch {
      break;
    }
    found = ideaAt(positionKey(chess.fen())) ?? found;
  }
  return found;
}

/** The `line` search param, kept up to its last legal move. */
export function startLine(param: string): string[] {
  const moves = param.split(',');
  const { steps } = walkLine(moves);
  return moves.slice(0, steps.length);
}
