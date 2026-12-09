import { describe, expect, it } from 'vitest';
import { initialPlayRating, ratePlayedGame } from './playRating.js';
import { ONLINE_CORE_SKILLS, onlineReadiness, showReadiness } from './readiness.js';
import type { SkillKey } from './skills.js';

const solid = (keys: readonly SkillKey[]) => keys.map((key) => ({ key, level: 3 as const }));
const settled = { rating: 900, deviation: 110, games: 9 };

describe('online readiness', () => {
  it('needs every core skill solid and a stable estimate', () => {
    expect(onlineReadiness(solid(ONLINE_CORE_SKILLS), settled)).toEqual({
      ready: true,
      missing: [],
      solid: 6,
      total: 6,
      stable: true,
      games: 9,
    });
    const short = onlineReadiness(
      [...solid(['pieces', 'checkmate', 'hanging']), { key: 'forks', level: 2 }],
      settled,
    );
    expect(short).toMatchObject({ ready: false, missing: ['mate-patterns', 'forks', 'endgames'] });
    expect(onlineReadiness(solid(ONLINE_CORE_SKILLS), null)).toMatchObject({
      ready: false,
      stable: false,
      games: 0,
    });
    expect(onlineReadiness(solid(ONLINE_CORE_SKILLS), { ...settled, deviation: 150 }).ready).toBe(
      false,
    );
  });

  it('takes about eight games for the estimate to settle', () => {
    let r = initialPlayRating({ rating: 800, deviation: 80, volatility: 0.06, games: 30 });
    const stableAfter = Array.from({ length: 12 }, (_, i) => {
      r = ratePlayedGame(r, 800, i % 2 ? 'win' : 'loss');
      return onlineReadiness([], r).stable;
    }).indexOf(true);
    expect(stableAfter + 1).toBe(8);
  });

  it('comes back after a dismissal once there is progress', () => {
    const ready = onlineReadiness(solid(ONLINE_CORE_SKILLS), settled);
    expect(showReadiness(ready, null)).toBe(true);
    expect(showReadiness(ready, { solid: 6, games: 9 })).toBe(false);
    expect(showReadiness({ ...ready, games: 18 }, { solid: 6, games: 9 })).toBe(false);
    expect(showReadiness({ ...ready, games: 19 }, { solid: 6, games: 9 })).toBe(true);
    expect(showReadiness(ready, { solid: 5, games: 9 })).toBe(true);
    expect(showReadiness({ ...ready, ready: false }, null)).toBe(false);
  });
});
