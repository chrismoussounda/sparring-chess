import type { OnlinePlayersView, SyncPlayerView } from '@sparring/shared';

export interface MergePlan {
  /** The same chess.com or Lichess player on both sides: they become one. */
  both: { here: SyncPlayerView; online: SyncPlayerView }[];
  here: SyncPlayerView[];
  online: SyncPlayerView[];
}

const same = (a: string | null, b: string | null) => !!a && a === b;

/** What the first sync does, as `settle` pairs the players in the app's database. */
export function mergePlan({ here, online }: OnlinePlayersView): MergePlan {
  const plan: MergePlan = { both: [], here: [], online: [] };
  for (const player of here) {
    const twin =
      online.find((other) => same(other.chesscomUsername, player.chesscomUsername)) ??
      online.find(
        (other) =>
          same(other.lichessUsername, player.lichessUsername) &&
          !(other.chesscomUsername && player.chesscomUsername),
      );
    if (twin) plan.both.push({ here: player, online: twin });
    else plan.here.push(player);
  }
  plan.online = online.filter((player) => !plan.both.some((pair) => pair.online === player));
  return plan;
}
