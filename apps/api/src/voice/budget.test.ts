import { MemoryStore } from '@sparring/coach';
import { describe, expect, it } from 'vitest';
import { VoiceBudget } from './budget.js';

const LIMITS = { charactersPerMonth: 100, charactersPerAccount: 60 };

function at(iso: string, store = new MemoryStore()) {
  const clock = { now: new Date(iso) };
  return { clock, budget: new VoiceBudget(store, LIMITS, () => clock.now) };
}

describe('voice budget', () => {
  it('stops an account at its day and everyone at the month', async () => {
    const { budget } = at('2026-12-10T12:00:00Z');
    expect(await budget.claim('a', 60)).toMatchObject({ ok: true });
    expect(await budget.claim('a', 1)).toEqual({ ok: false, error: 'account-limit' });
    expect(await budget.claim('b', 41)).toEqual({ ok: false, error: 'server-limit' });
    // A refused claim leaves both counts as they were.
    expect(await budget.claim('b', 40)).toMatchObject({ ok: true });
    expect(await budget.claim('c', 1)).toEqual({ ok: false, error: 'server-limit' });
  });

  it('never passes the month with claims sent together', async () => {
    const { budget } = at('2026-12-10T12:00:00Z');
    const claims = await Promise.all(
      Array.from({ length: 30 }, (_, i) => budget.claim(`player-${i}`, 10)),
    );
    expect(claims.filter((c) => c.ok).length).toBeLessThanOrEqual(10);
  });

  it('gives characters back', async () => {
    const { budget } = at('2026-12-10T12:00:00Z');
    const claim = await budget.claim('a', 60);
    if (claim.ok) await claim.refund();
    expect(await budget.claim('a', 60)).toMatchObject({ ok: true });
  });

  it('starts the month again at midnight Pacific time', async () => {
    const { budget, clock } = at('2026-12-31T12:00:00Z');
    await budget.claim('a', 60);
    await budget.claim('b', 40);
    clock.now = new Date('2027-01-01T07:59:00Z');
    expect(await budget.claim('a', 1)).toEqual({ ok: false, error: 'server-limit' });
    clock.now = new Date('2027-01-01T08:01:00Z');
    expect(await budget.claim('a', 1)).toMatchObject({ ok: true });
  });
});
