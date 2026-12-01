import { baseTimeMs, incrementMs, TIME_TROUBLE_SHARE, type MoveView } from '@sparring/shared';

export function formatClock(ms: number) {
  const tenths = ms < 10_000;
  const total = tenths ? ms / 1000 : Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const ss = tenths ? seconds.toFixed(1).padStart(4, '0') : String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}` : `${minutes}:${ss}`;
}

/** The clock after each ply of a live game, or nothing for daily games and games without clocks. */
export function clocksOf(moves: readonly MoveView[], timeControl: string | null) {
  if (baseTimeMs(timeControl) === null) return {};
  return Object.fromEntries(
    moves.filter((m) => m.clockMs !== null).map((m) => [m.ply, m.clockMs!]),
  ) as Record<number, number>;
}

/** Time the mover spent on `ply`: their clock before it, plus the increment, minus their clock after. */
export function spentMs(clocks: Record<number, number>, ply: number, timeControl: string | null) {
  const after = clocks[ply];
  const before = ply > 2 ? clocks[ply - 2] : baseTimeMs(timeControl);
  if (after === undefined || before === undefined || before === null) return null;
  return Math.max(0, before + incrementMs(timeControl) - after);
}

export function troubleBelowMs(timeControl: string | null) {
  const base = baseTimeMs(timeControl);
  return base === null ? null : base * TIME_TROUBLE_SHARE;
}
