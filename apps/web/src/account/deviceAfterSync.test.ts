import type { OnlineConnectionView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { deviceAfterSync, NOTHING_FOLLOWED, parseFollowed } from './deviceAfterSync.js';

const view = (
  players: string[],
  renames: OnlineConnectionView['sync']['renames'] = [],
): OnlineConnectionView => ({
  connected: true,
  ready: true,
  accountId: 'a',
  players,
  name: 'ann@example.com',
  pending: false,
  site: 'https://site.test',
  sync: { state: 'idle', rows: 0, syncedAt: null, renames },
});
const device = (username: string, token: string | null = null) => ({ username, token });

describe('deviceAfterSync', () => {
  it('follows a merge, not the first player of the account', () => {
    const renames = [{ from: 'bob', to: 'bobby', at: '1' }];
    expect(
      deviceAfterSync(device('bob', 'secret'), view(['alice', 'bobby'], renames), NOTHING_FOLLOWED),
    ).toEqual({ device: device('bobby'), merged: true, followed: { at: '1', accountId: 'a' } });
  });

  it('applies the renames of one sync together, and each only once', () => {
    const renames = [
      { from: 'kim', to: 'sam', at: '1' },
      { from: 'sam', to: 'sam.a1b2c3', at: '1' },
      { from: 'sam.a1b2c3', to: 'sam.d4e5f6', at: '2' },
    ];
    const first = deviceAfterSync(device('sam'), view(['sam'], renames), {
      at: '',
      accountId: 'a',
    });
    expect(first.device).toEqual(device('sam.d4e5f6'));
    const chosen = device('sam');
    expect(deviceAfterSync(chosen, view(['sam'], renames), first.followed).device).toBe(chosen);
  });

  it("takes the account's player after its first sync only", () => {
    const first = deviceAfterSync(device('old'), view(['alice']), NOTHING_FOLLOWED);
    expect(first).toMatchObject({ device: device('alice'), merged: false });
    const other = device('old');
    expect(deviceAfterSync(other, view(['alice']), first.followed).device).toBe(other);
    const waiting = { ...view([]), ready: false };
    expect(deviceAfterSync(other, waiting, NOTHING_FOLLOWED).followed).toEqual(NOTHING_FOLLOWED);
  });
});

it('reads what was followed, and starts again from a broken entry', () => {
  expect(parseFollowed('{"at":"1","accountId":"a"}')).toEqual({ at: '1', accountId: 'a' });
  for (const raw of [null, '{', '{}']) expect(parseFollowed(raw)).toEqual(NOTHING_FOLLOWED);
});
