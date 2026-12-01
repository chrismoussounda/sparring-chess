import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  type Card,
  type Grade,
  type State,
} from 'ts-fsrs';

export type SrsGrade = 'again' | 'hard' | 'good' | 'easy';

/** An FSRS card as stored in JSON, with dates as ISO strings. */
export interface SrsCard {
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: number;
  lastReview: string | null;
}

const GRADES: Record<SrsGrade, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

// A miss comes back in minutes, like Chessable; a first success after 4 hours, then FSRS
// spaces reviews to keep about 90% recall.
const scheduler = fsrs(
  generatorParameters({
    request_retention: 0.9,
    learning_steps: ['10m', '4h'],
    relearning_steps: ['10m'],
    enable_fuzz: false,
  }),
);

const toCard = (card: SrsCard): Card => ({
  due: new Date(card.due),
  stability: card.stability,
  difficulty: card.difficulty,
  elapsed_days: card.elapsedDays,
  scheduled_days: card.scheduledDays,
  learning_steps: card.learningSteps,
  reps: card.reps,
  lapses: card.lapses,
  state: card.state as State,
  ...(card.lastReview && { last_review: new Date(card.lastReview) }),
});

const fromCard = (card: Card): SrsCard => ({
  due: card.due.toISOString(),
  stability: card.stability,
  difficulty: card.difficulty,
  elapsedDays: card.elapsed_days,
  scheduledDays: card.scheduled_days,
  learningSteps: card.learning_steps,
  reps: card.reps,
  lapses: card.lapses,
  state: card.state,
  lastReview: card.last_review?.toISOString() ?? null,
});

/** The card after a review graded `grade` at `now`; a missing card is a new one. */
export function reviewCard(card: SrsCard | null, grade: SrsGrade, now: Date): SrsCard {
  const current = card ? toCard(card) : createEmptyCard(now);
  return fromCard(scheduler.next(current, now, GRADES[grade]).card);
}
