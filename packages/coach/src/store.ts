/** The few key-value commands the budget and the cache need, with Redis names and expiry rules. */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown>;
  incrby(key: string, by: number): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export class MemoryStore implements KeyValueStore {
  private values = new Map<string, { value: string; expires: number }>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxEntries = 5000,
  ) {}

  async get(key: string) {
    return this.read(key);
  }

  private read(key: string) {
    const entry = this.values.get(key);
    if (!entry) return null;
    if (entry.expires <= this.now()) {
      this.values.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, _mode: 'EX', seconds: number) {
    this.values.delete(key);
    this.values.set(key, { value, expires: this.now() + seconds * 1000 });
    if (this.values.size > this.maxEntries) {
      this.values.delete(this.values.keys().next().value!);
    }
    return 'OK';
  }

  async incrby(key: string, by: number) {
    // Read and written in one step, as Redis does: claims sent together rely on it.
    const current = Number(this.read(key) ?? 0) + by;
    const expires = this.values.get(key)?.expires ?? Number.POSITIVE_INFINITY;
    this.values.set(key, { value: String(current), expires });
    return current;
  }

  async expire(key: string, seconds: number) {
    const entry = this.values.get(key);
    if (entry) entry.expires = this.now() + seconds * 1000;
    return entry ? 1 : 0;
  }
}
