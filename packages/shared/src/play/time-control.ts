import { z } from 'zod';
import { timeClassOf, type TimeClass } from '../games/record.js';

export const timeControlSchema = z.object({
  initialMs: z
    .number()
    .int()
    .min(60_000)
    .max(180 * 60_000),
  incrementMs: z.number().int().min(0).max(60_000),
});
/** null means untimed. */
export type TimeControl = z.infer<typeof timeControlSchema> | null;

const minutes = (initial: number, increment = 0) => ({
  initialMs: initial * 60_000,
  incrementMs: increment * 1000,
});

export const TIME_CONTROL_PRESETS = {
  untimed: null,
  '10+0': minutes(10),
  '15+10': minutes(15, 10),
  '30+0': minutes(30),
} as const satisfies Record<string, TimeControl>;
export type TimeControlPreset = keyof typeof TIME_CONTROL_PRESETS;

/** The speed bucket of a time control, as for imported games; null when untimed. */
export function timeClassOfControl(tc: TimeControl): TimeClass | null {
  return tc ? timeClassOf(`${tc.initialMs / 1000}+${tc.incrementMs / 1000}`) : null;
}

/**
 * A PGN time control such as `600` or `900+10` as one the board can play; null for daily games
 * and controls it cannot hold.
 */
export function parseTimeControl(text: string | null | undefined): TimeControl {
  const match = /^(\d+)(?:\+(\d+))?$/.exec(text ?? '');
  if (!match) return null;
  const parsed = timeControlSchema.safeParse({
    initialMs: Number(match[1]) * 1000,
    incrementMs: Number(match[2] ?? 0) * 1000,
  });
  return parsed.success ? parsed.data : null;
}

export function formatTimeControl(tc: TimeControl): string {
  if (!tc) return '∞';
  return `${tc.initialMs / 60_000}+${tc.incrementMs / 1000}`;
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.floor(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(mins)}:${pad(secs)}`;
  if (clamped < 10_000) return `${mins}:${pad(secs)}.${Math.floor((clamped % 1000) / 100)}`;
  return `${mins}:${pad(secs)}`;
}
