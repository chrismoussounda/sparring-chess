import type { Personality, Side } from '@sparring/shared';

export const CAMP_RATINGS = [800, 1200, 1600, 2000] as const;

export const PROGRAM_STAGES = ['decide', 'play', 'finish'] as const;
export type ProgramStage = (typeof PROGRAM_STAGES)[number];

export const isCardId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

/** The shape alone: `parseProgramId` would bring the chess rules into the first load. */
export const isProgramShaped = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z-]{1,60}$/.test(value);

/** A camp is set up once `elo` is in the address; without it the page shows the setup. */
export interface CampSearch {
  color: Side;
  personality: Extract<Personality, 'human' | 'limited'>;
  opening?: string;
  elo?: number;
  /** A camp card to review: the camp starts from its position. */
  review?: string;
  program?: string;
  stage?: ProgramStage;
}
