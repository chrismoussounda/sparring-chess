export const PLAYER_TABS = ['overview', 'games', 'practice', 'data'] as const;
export type PlayerTab = (typeof PLAYER_TABS)[number];

export const isPlayerTab = (value: unknown): value is PlayerTab =>
  PLAYER_TABS.includes(value as PlayerTab);
