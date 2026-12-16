import type { RevengeResult } from '@sparring/shared';

// result.ply is the player's answer, so result.ply + 2 plies means they have moved again.
export const verdictShown = (result: RevengeResult, plies: number, over: boolean) =>
  over || plies < result.ply + 2;
