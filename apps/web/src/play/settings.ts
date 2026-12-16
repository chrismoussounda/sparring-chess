import {
  clampRating,
  isValidFen,
  openingById,
  START_FEN,
  STRENGTH_PRESETS,
  TIME_CONTROL_PRESETS,
  type CoachSettings,
  type GameSnapshot,
  type GameStart,
  type OpportunityLevel,
  type OpportunityMode,
  type Personality,
  type RevengeTarget,
  type StrengthPreset,
  type TimeControl,
  type TimeControlPreset,
} from '@sparring/shared';
import { readStorage, writeStorage } from '../storage.js';

export type StartPosition =
  { kind: 'standard' } | { kind: 'opening'; id: string } | { kind: 'fen'; fen: string };

/** One of the player's own mistakes, or a common mistake at their level. */
export interface RevengePick {
  kind: 'mistake' | 'pitfall';
  id: string;
  /** Start at the mistake itself, replaying the past game's moves up to it. */
  jump?: boolean;
}

/** Off, a target drawn by the server, or one the player chose (the first listed until then). */
export type RevengeChoice =
  { kind: 'off' } | { kind: 'auto' } | { kind: 'pick'; pick: RevengePick | null };

const revengeStart = (pick: RevengePick) => ({
  ...(pick.kind === 'mistake' ? { mistakeId: pick.id } : { pitfallId: pick.id }),
  ...(pick.jump && { jump: true }),
});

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
  revenge: RevengeChoice;
  /** The opponent plays like this scouted player; never saved as a default. */
  imitate: { scoutId: string } | null;
  adaptive: boolean;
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
  revenge: { kind: 'off' },
  imitate: null,
  adaptive: false,
};

const STORAGE_KEY = 'sparring.newGame';

export function loadSettings(): NewGameSettings {
  try {
    const saved = JSON.parse(readStorage(STORAGE_KEY) ?? 'null') as Partial<NewGameSettings>;
    return saved && typeof saved === 'object'
      ? { ...DEFAULT_SETTINGS, ...saved, imitate: null }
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

export const revengePickOf = (target: RevengeTarget): RevengePick =>
  target.kind === 'mistake'
    ? { kind: 'mistake', id: target.mistakeId }
    : { kind: 'pitfall', id: target.pitfallId };

/** A revenge game on one chosen target, or on one the server picks. */
export function revengeOn(settings: NewGameSettings, pick: RevengePick | null): NewGameSettings {
  return { ...settings, revenge: pick ? { kind: 'pick', pick } : { kind: 'auto' } };
}

/**
 * What to remember of a game's settings: a position played from, a chosen mistake and a scouted
 * opponent with their rating stay out of the saved defaults.
 */
export function settingsToSave(
  next: NewGameSettings,
  saved: NewGameSettings,
  playedFrom: string | null,
): NewGameSettings {
  const own = next.imitate
    ? { ...next, imitate: null, rating: saved.rating, personality: saved.personality }
    : next;
  const kept = own.revenge.kind === 'pick' ? { ...own, revenge: saved.revenge } : own;
  if (kept.start.kind !== 'fen' || kept.start.fen !== playedFrom) return kept;
  return { ...kept, start: saved.start, color: saved.color };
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
  const base: GameStart = {
    type: 'game.start',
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
  const { start, revenge, imitate } = settings;
  if (imitate) return withStart({ ...base, personality: 'human', imitate }, start);
  if (settings.adaptive && settings.personality !== 'full') base.mode = 'adaptive';
  // The server plays the past game's line and colour, so the start and colour choices do not apply.
  if (revenge.kind !== 'off') {
    return {
      ...base,
      revenge: revenge.kind === 'pick' && revenge.pick ? revengeStart(revenge.pick) : {},
    };
  }
  return withStart(base, start);
}

function withStart(base: GameStart, start: StartPosition): GameStart | null {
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
  game: Pick<
    GameSnapshot,
    'color' | 'rating' | 'personality' | 'opportunity' | 'timeControl' | 'adaptive'
  >,
  target: RevengePick,
  opportunityLevel: OpportunityLevel,
  coach?: CoachSettings,
): GameStart {
  return {
    type: 'game.start',
    ...(coach && { coach }),
    ...(game.adaptive && { mode: 'adaptive' as const }),
    color: game.color,
    rating: clampRating(game.rating),
    personality: game.personality,
    timeControl: game.timeControl,
    ...(game.opportunity !== 'off' && { opportunity: game.opportunity, opportunityLevel }),
    revenge: { ...revengeStart(target), jump: true },
  };
}

export const presetOf = (rating: number) =>
  (Object.entries(STRENGTH_PRESETS) as [StrengthPreset, number][]).find(
    ([, r]) => r === rating,
  )?.[0] ?? null;
