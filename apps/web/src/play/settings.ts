import {
  clampRating,
  isValidFen,
  openingById,
  START_FEN,
  TIME_CONTROL_PRESETS,
  type CoachSettings,
  type GameSnapshot,
  type GameStart,
  type OpportunityLevel,
  type OpportunityMode,
  type Personality,
  type TimeControl,
  type TimeControlPreset,
} from '@sparring/shared';
import { readStorage, writeStorage } from '../storage.js';

export type StartPosition =
  { kind: 'standard' } | { kind: 'opening'; id: string } | { kind: 'fen'; fen: string };

export interface NewGameSettings {
  rating: number;
  personality: Personality;
  color: 'white' | 'black' | 'random';
  timeControl: TimeControlPreset | 'custom';
  customMinutes: number;
  customIncrement: number;
  start: StartPosition;
  takebacks: boolean;
  opportunity: OpportunityMode;
  opportunityLevel: OpportunityLevel;
  blunderCheck: boolean;
}

export const DEFAULT_SETTINGS: NewGameSettings = {
  rating: 1200,
  personality: 'human',
  color: 'random',
  timeControl: '15+10',
  customMinutes: 20,
  customIncrement: 5,
  start: { kind: 'standard' },
  takebacks: true,
  opportunity: 'off',
  opportunityLevel: 'normal',
  blunderCheck: false,
};

const STORAGE_KEY = 'sparring.newGame';

export function loadSettings(): NewGameSettings {
  try {
    const saved = JSON.parse(readStorage(STORAGE_KEY) ?? 'null') as Partial<NewGameSettings>;
    return saved && typeof saved === 'object'
      ? { ...DEFAULT_SETTINGS, ...saved }
      : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: NewGameSettings) {
  writeStorage(STORAGE_KEY, JSON.stringify(settings));
}

/** The player takes the side to move, so a puzzle or a missed chance plays on from their turn. */
export function playFrom(settings: NewGameSettings, fen: string): NewGameSettings {
  return {
    ...settings,
    start: { kind: 'fen', fen },
    color: fen.split(' ')[1] === 'b' ? 'black' : 'white',
  };
}

/** What to remember of a game's settings: a position played from stays out of the saved defaults. */
export function settingsToSave(
  next: NewGameSettings,
  saved: NewGameSettings,
  playedFrom: string | null,
): NewGameSettings {
  if (next.start.kind !== 'fen' || next.start.fen !== playedFrom) return next;
  return { ...next, start: saved.start, color: saved.color };
}

export const CUSTOM_LIMITS = { minMinutes: 1, maxMinutes: 180, maxIncrement: 60 } as const;

export function timeControlOf(settings: NewGameSettings): TimeControl {
  if (settings.timeControl !== 'custom') return TIME_CONTROL_PRESETS[settings.timeControl];
  const minutes = Math.min(
    CUSTOM_LIMITS.maxMinutes,
    Math.max(CUSTOM_LIMITS.minMinutes, Math.round(settings.customMinutes)),
  );
  const increment = Math.min(
    CUSTOM_LIMITS.maxIncrement,
    Math.max(0, Math.round(settings.customIncrement)),
  );
  return { initialMs: minutes * 60_000, incrementMs: increment * 1000 };
}

/** The game.start message for these settings, or null when the chosen position is not usable. */
export function toGameStart(settings: NewGameSettings, coach?: CoachSettings): GameStart | null {
  const base = {
    type: 'game.start' as const,
    ...(coach && { coach }),
    color: settings.color,
    rating: clampRating(settings.rating),
    personality: settings.personality,
    timeControl: timeControlOf(settings),
    ...(settings.opportunity !== 'off' && {
      opportunity: settings.opportunity,
      opportunityLevel: settings.opportunityLevel,
    }),
  };
  const { start } = settings;
  if (start.kind === 'standard') return base;
  if (start.kind === 'opening') {
    const opening = openingById(start.id);
    return opening ? { ...base, startFen: START_FEN, moves: [...opening.moves] } : null;
  }
  const fen = start.fen.trim();
  return isValidFen(fen) ? { ...base, startFen: fen } : null;
}

/** Restarts on the revenge target itself; the server sets the position, colour and clocks. */
export function toRevengeJump(
  game: Pick<GameSnapshot, 'color' | 'rating' | 'personality' | 'opportunity' | 'timeControl'>,
  mistakeId: string,
  opportunityLevel: OpportunityLevel,
  coach?: CoachSettings,
): GameStart {
  return {
    type: 'game.start',
    ...(coach && { coach }),
    color: game.color,
    rating: clampRating(game.rating),
    personality: game.personality,
    timeControl: game.timeControl,
    ...(game.opportunity !== 'off' && { opportunity: game.opportunity, opportunityLevel }),
    revenge: { mistakeId, jump: true },
  };
}
