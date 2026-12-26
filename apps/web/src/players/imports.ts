import type { LinkSource, PlayerView } from '@sparring/shared';

const SOURCES = ['chesscom', 'lichess'] as const satisfies readonly LinkSource[];

export const usernameOn = (player: PlayerView, source: LinkSource) =>
  source === 'chesscom' ? player.chesscomUsername : player.lichessUsername;

export const linkedSources = (player: PlayerView): LinkSource[] =>
  SOURCES.filter((source) => usernameOn(player, source));

/** The site being read now, or the one just linked, whose first import has not started yet. */
export function importingFrom(player: PlayerView): { source: LinkSource; games: number } | null {
  const running = player.imports.find((i) => i.status === 'running');
  if (running) return { source: running.source, games: running.games };
  const waiting = linkedSources(player).find(
    (source) => !player.imports.some((i) => i.source === source),
  );
  return waiting ? { source: waiting, games: 0 } : null;
}

/** A player whose handle is their chess.com username stays linked to it. */
export const canUnlinkSite = (player: PlayerView, source: LinkSource) =>
  source === 'lichess' || player.origin !== 'chesscom';
