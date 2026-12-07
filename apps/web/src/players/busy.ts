import type { PlayerView } from '@sparring/shared';

export const isBusy = (player: PlayerView) =>
  player.games.pending > 0 || player.imports.some((i) => i.status === 'running');
