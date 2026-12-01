/** Arrow and square colours, as chess.com's coach uses them. */
export const STEP_COLORS = ['good', 'danger', 'idea', 'plan'] as const;
export type StepColor = (typeof STEP_COLORS)[number];

/** `played` is the move played then the best answer; `best` is the engine's best line. */
export type StepLine = 'played' | 'best';

export interface StepArrow {
  from: string;
  to: string;
  color: StepColor;
}

export interface StepSquare {
  square: string;
  color: StepColor;
}

/** One sentence of a move explanation, shown on the position after `plies` moves of `line`. */
export interface CoachStep {
  text: string;
  line: StepLine;
  plies: number;
  arrows: StepArrow[];
  squares: StepSquare[];
  /** The position the step shows and the UCI move that led to it. */
  fen: string;
  lastMove: string | null;
}

/** What the coach is doing while a step answer is on its way. */
export type CoachStage = 'thinking' | 'checking' | 'retrying' | 'writing';
