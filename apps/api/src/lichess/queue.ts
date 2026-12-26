const BACK_OFF_MS = 60_000;
const TIMEOUT_MS = 10_000;
// Past this, a caller would wait minutes behind a 429; better to say the service is busy.
const MAX_WAITING = 30;

/** Background scans ask with `low` priority so that a live lookup never waits behind them. */
export type LichessPriority = 'high' | 'low';

interface QueuedLookup {
  key: string;
  priority: LichessPriority;
  run: () => void;
}

export class LichessError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** No Lichess account is connected, or Lichess no longer accepts its token. */
export class LichessNotConnected extends LichessError {
  constructor(name: string) {
    super(`${name} is not connected`, 403);
  }
}

export interface LichessQueueDeps {
  /** How errors name the service, e.g. "the Lichess explorer". */
  name: string;
  /** A function when the token can change while the API runs (connected from the desktop app). */
  token?: string | (() => string | null);
  /** Lichess refused a connected account's token: it expired or was revoked there. */
  onUnauthorized?: (refused: string) => void;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Lichess asks API clients for one request at a time and a full minute of silence after a 429,
 * so every lookup to one Lichess service goes through one queue. Live lookups go ahead of
 * background scans, and a lookup already queued or running is shared.
 */
export class LichessQueue {
  private readonly fetch: typeof fetch;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly queued: QueuedLookup[] = [];
  private busy = false;
  private waiting = 0;
  private pausedUntil = 0;
  private readonly pending = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: LichessQueueDeps) {
    this.fetch = deps.fetch ?? fetch;
    this.now = deps.now ?? Date.now;
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async run<T>(key: string, priority: LichessPriority, task: () => Promise<T>): Promise<T> {
    const running = this.pending.get(key) as Promise<T> | undefined;
    if (running) {
      if (priority === 'high') this.promote(key);
      return running;
    }
    const lookup = this.enqueue(key, priority, task);
    this.pending.set(key, lookup);
    try {
      return await lookup;
    } finally {
      this.pending.delete(key);
    }
  }

  /** GETs JSON, waiting out a 429 once; to be called from inside `run`. */
  async getJson(url: URL, retried = false): Promise<unknown> {
    const wait = this.pausedUntil - this.now();
    if (wait > 0) await this.sleep(wait);

    const { name, token } = this.deps;
    const bearer = typeof token === 'function' ? token() : token;
    // The account can be disconnected while its lookups wait in the queue.
    if (typeof token === 'function' && !bearer) throw new LichessNotConnected(name);
    const response = await this.fetch(url, {
      headers: {
        accept: 'application/json',
        ...(bearer && { authorization: `Bearer ${bearer}` }),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((err: unknown) => {
      const timedOut = err instanceof Error && err.name === 'TimeoutError';
      throw new LichessError(
        timedOut ? `${name} is too slow` : `${name} cannot be reached`,
        timedOut ? 503 : 502,
      );
    });
    if (response.status === 429) {
      this.pausedUntil = this.now() + BACK_OFF_MS;
      if (retried) throw new LichessError(`${name} is rate limiting us`, 503);
      return this.getJson(url, true);
    }
    if (response.status === 401 && typeof token === 'function' && bearer) {
      const current = token();
      if (current && current !== bearer) return this.getJson(url, retried);
      this.deps.onUnauthorized?.(bearer);
      throw new LichessNotConnected(name);
    }
    if (!response.ok) throw new LichessError(`${name} answered ${response.status}`, 502);
    return response.json().catch(() => null);
  }

  private enqueue<T>(key: string, priority: LichessPriority, run: () => Promise<T>): Promise<T> {
    if (this.waiting >= MAX_WAITING) {
      return Promise.reject(new LichessError(`${this.deps.name} is busy`, 503));
    }
    this.waiting += 1;
    return new Promise<T>((resolve, reject) => {
      const lookup: QueuedLookup = {
        key,
        priority,
        run: () => {
          run()
            .then(resolve, reject)
            .finally(() => {
              this.waiting -= 1;
              this.busy = false;
              this.next();
            });
        },
      };
      this.insert(lookup);
      this.next();
    });
  }

  private insert(lookup: QueuedLookup) {
    const firstLow = this.queued.findIndex((q) => q.priority === 'low');
    if (lookup.priority === 'low' || firstLow < 0) this.queued.push(lookup);
    else this.queued.splice(firstLow, 0, lookup);
  }

  /** A live lookup that finds a scan already asking for the same thing moves it up. */
  private promote(key: string) {
    const index = this.queued.findIndex((q) => q.key === key && q.priority === 'low');
    if (index < 0) return;
    const [lookup] = this.queued.splice(index, 1);
    this.insert({ ...lookup!, priority: 'high' });
  }

  private next() {
    if (this.busy) return;
    const lookup = this.queued.shift();
    if (!lookup) return;
    this.busy = true;
    lookup.run();
  }
}
