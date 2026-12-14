import type { KeyValueStore } from './store.js';

export interface BudgetLimits {
  /** LLM coach messages per player per day; templates and cached answers are free. */
  messagesPerPlayer: number;
  /** Tokens across all players per day; past it the coach uses templates only. */
  tokensPerDay: number;
}

export type BudgetCheck = 'ok' | 'player-limit' | 'global-limit';

export type CoachQuota = Pick<CoachBudget, 'check' | 'claim' | 'refund' | 'spend'>;

/** For a player who pays with their own key: no daily limit, nothing counted. */
export const UNLIMITED_QUOTA: CoachQuota = {
  check: async () => 'ok',
  claim: async () => 'ok',
  refund: async () => {},
  spend: async () => {},
};

const TWO_DAYS = 2 * 24 * 3600;

export class CoachBudget {
  constructor(
    private readonly store: KeyValueStore,
    private readonly limits: BudgetLimits,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private day() {
    return this.now().toISOString().slice(0, 10);
  }

  async check(subject: string): Promise<BudgetCheck> {
    const day = this.day();
    const [tokens, messages] = await Promise.all([
      this.store.get(`coach:tokens:${day}`),
      this.store.get(`coach:messages:${day}:${subject}`),
    ]);
    if (Number(tokens ?? 0) >= this.limits.tokensPerDay) return 'global-limit';
    if (Number(messages ?? 0) >= this.limits.messagesPerPlayer) return 'player-limit';
    return 'ok';
  }

  /**
   * Counts the message before the model is asked: requests sent together would all pass a check
   * made before any of them is recorded.
   */
  async claim(subject: string): Promise<BudgetCheck> {
    const day = this.day();
    const tokens = `coach:tokens:${day}`;
    const messages = `coach:messages:${day}:${subject}`;
    if (Number((await this.store.get(tokens)) ?? 0) >= this.limits.tokensPerDay) {
      return 'global-limit';
    }
    const count = await this.store.incrby(messages, 1);
    await this.store.expire(messages, TWO_DAYS);
    if (count <= this.limits.messagesPerPlayer) return 'ok';
    await this.store.incrby(messages, -1);
    return 'player-limit';
  }

  /** Gives back a claimed message that brought the player no answer. */
  async refund(subject: string): Promise<void> {
    await this.store.incrby(`coach:messages:${this.day()}:${subject}`, -1);
  }

  async spend(tokens: number): Promise<void> {
    const key = `coach:tokens:${this.day()}`;
    await this.store.incrby(key, tokens);
    await this.store.expire(key, TWO_DAYS);
  }
}
