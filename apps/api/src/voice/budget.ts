import type { KeyValueStore } from '@sparring/coach';

export interface VoiceLimits {
  charactersPerMonth: number;
  charactersPerAccount: number;
}

export type VoiceClaim =
  | { ok: true; refund: () => Promise<void> }
  | { ok: false; error: 'server-limit' | 'account-limit' };

const DAY = 24 * 3600;

// Google's free characters start again at midnight Pacific time on the 1st, not UTC.
const pacificMonth = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
});

/** Past Google's free characters each one is billed, so they are counted before Google is asked. */
export class VoiceBudget {
  constructor(
    private readonly store: Pick<KeyValueStore, 'incrby' | 'expire'>,
    private readonly limits: VoiceLimits,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async claim(accountId: string, characters: number): Promise<VoiceClaim> {
    const now = this.now();
    const month = `voice:month:${pacificMonth.format(now)}`;
    const day = `voice:day:${now.toISOString().slice(0, 10)}:${accountId}`;
    const { charactersPerAccount, charactersPerMonth } = this.limits;
    if (!(await this.take(day, characters, charactersPerAccount, 2 * DAY))) {
      return { ok: false, error: 'account-limit' };
    }
    if (!(await this.take(month, characters, charactersPerMonth, 40 * DAY))) {
      await this.store.incrby(day, -characters);
      return { ok: false, error: 'server-limit' };
    }
    return {
      ok: true,
      refund: async () => {
        await this.store.incrby(month, -characters);
        await this.store.incrby(day, -characters);
      },
    };
  }

  private async take(key: string, characters: number, limit: number, seconds: number) {
    const total = await this.store.incrby(key, characters);
    await this.store.expire(key, seconds);
    if (total <= limit) return true;
    await this.store.incrby(key, -characters);
    return false;
  }
}
