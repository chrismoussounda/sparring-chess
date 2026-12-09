import { describe, expect, it, vi } from 'vitest';
import type { PlaySession } from './session.js';
import { SessionStore } from './store.js';

let next = 0;
const session = () =>
  ({ id: `game-${++next}`, dispose: vi.fn(), detach: vi.fn() }) as unknown as PlaySession;
const owner = () => ({ evict: vi.fn() });

describe('session store', () => {
  it('lets one client hold only a few games, making way for a new one with an idle game', () => {
    const store = new SessionStore({ maxPerClient: 2 });
    const first = session();
    const firstOwner = owner();
    store.add(first, firstOwner, '10.0.0.1');
    store.add(session(), owner(), '10.0.0.1');
    expect(store.roomFor('10.0.0.1')).toBe(false);
    expect(store.roomFor('10.0.0.2')).toBe(true);

    store.release(first, firstOwner);
    expect(store.roomFor('10.0.0.1')).toBe(true);
    expect(first.dispose).toHaveBeenCalled();
    expect(store.size).toBe(1);
    store.clear();
  });
});
