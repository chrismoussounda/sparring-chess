import { isPuzzleTheme, type PuzzleTheme } from '../lichessPuzzles.js';
import type { Language } from '../i18n.js';

export type ThreeLink =
  | { kind: 'lesson'; id: string }
  | { kind: 'puzzles'; theme: PuzzleTheme }
  | { kind: 'review'; ply: number };

export interface ThreeThing {
  ply: number;
  text: string;
  link: ThreeLink;
}

export interface ThreeThingsView {
  lang: Language;
  /** Costliest first. */
  things: ThreeThing[];
  source: 'llm' | 'facts';
  createdAt: string;
}

export type ThreeThingsResponse =
  | { status: 'pending'; gameId: string }
  | {
      status: 'ready';
      gameId: string;
      three: ThreeThingsView;
      /** The player used today's AI summaries: these come from the engine facts. */
      limited: boolean;
    };

const MISSED_LESSON: Partial<Record<string, string>> = {
  hangingPiece: 'free-pieces',
  fork: 'knight-fork',
  pin: 'pin',
  skewer: 'skewer',
  backRankMate: 'back-rank',
  mate: 'checkmate',
  mateIn1: 'checkmate',
  mateIn2: 'checkmate',
  promotion: 'promote',
  advancedPawn: 'promote',
};

const ALLOWED_LESSON: Partial<Record<string, string>> = {
  ...MISSED_LESSON,
  hangingPiece: 'save-your-piece',
};

export interface ThreeMoment {
  ply: number;
  missedMotifs: readonly string[];
  allowedMotifs: readonly string[];
}

/** The lesson that teaches the moment's idea, else puzzles on it, else the move in the review. */
export function threeLink({ ply, missedMotifs, allowedMotifs }: ThreeMoment): ThreeLink {
  const lesson =
    missedMotifs.map((m) => MISSED_LESSON[m]).find(Boolean) ??
    allowedMotifs.map((m) => ALLOWED_LESSON[m]).find(Boolean);
  if (lesson) return { kind: 'lesson', id: lesson };
  const theme = [...missedMotifs, ...allowedMotifs].find(isPuzzleTheme);
  if (theme) return { kind: 'puzzles', theme };
  return { kind: 'review', ply };
}
