// Kept apart from training.ts, whose zod schemas would join the web first load with them.
export const PLAN_PUZZLES = 5;
/** A new player's plan is 10 to 15 minutes: one lesson, a few puzzles, one vision game, one game. */
export const PLAN_NEW_PUZZLES = 3;
export const PLAN_ENDGAMES_MAX = 3;
/** The most opening cards one plan asks for, however many are due. */
export const PLAN_DRILL_MAX = 10;
/** Shorter games against the bot do not count, so a resignation at move 2 is no training. */
export const PLAN_GAME_MIN_PLIES = 20;
