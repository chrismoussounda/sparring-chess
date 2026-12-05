import type { KeyValueStore } from './store.js';

export interface BudgetLimits {
  /** LLM coach messages per player per day; templates and cached answers are free. */
  messagesPerPlayer: number;
  /** Tokens across all players per day; past it the coach uses templates only. */
  tokensPerDay: number;
}

export type BudgetCheck = 'ok' | 'player-limit' | 'global-limit';

export type CoachQuota = Pick<CoachBudget, 'check' | 'record'>;

/** For a player who pays with their own key: no daily limit, nothing counted. */
export const UNLIMITED_QUOTA: CoachQuota = {
  check: async () => 'ok',
  record: async () => {},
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

  /** A retry or fallback for the same question spends tokens but not another message. */
  async record(subject: string, tokens: number, newMessage = true): Promise<void> {
    const day = this.day();
    const keys = [`coach:tokens:${day}`, `coach:messages:${day}:${subject}`];
    await Promise.all([
      this.store.incrby(keys[0]!, tokens),
      this.store.incrby(keys[1]!, newMessage ? 1 : 0),
    ]);
    await Promise.all(keys.map((key) => this.store.expire(key, TWO_DAYS)));
  }
}
