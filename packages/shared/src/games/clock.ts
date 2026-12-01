export const TIME_TROUBLE_SHARE = 0.1;

const liveParts = (timeControl: string | null | undefined) =>
  timeControl && !timeControl.includes('/') ? timeControl.split('+').map(Number) : [];

export function baseTimeMs(timeControl: string | null | undefined): number | null {
  const [base] = liveParts(timeControl);
  return base !== undefined && base > 0 ? base * 1000 : null;
}

export const incrementMs = (timeControl: string | null | undefined) =>
  (liveParts(timeControl)[1] || 0) * 1000;

export const inTimeTrouble = (clockMs: number | null, baseMs: number | null) =>
  baseMs !== null && clockMs !== null && clockMs < baseMs * TIME_TROUBLE_SHARE;
