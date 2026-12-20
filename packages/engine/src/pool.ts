import type { Analysis, SearchOptions } from '@sparring/shared';
import { UciEngine, type UciEngineOptions } from './uci-engine.js';

export type Priority = 'live' | 'batch';

interface Job {
  run: (engine: UciEngine) => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (err: unknown) => void;
}

export interface EnginePoolOptions extends UciEngineOptions {
  size: number;
  /** Engines kept running when there is no work; defaults to `size`. */
  min?: number;
  /** How long an engine above `min` may stay idle before it quits. */
  idleMs?: number;
}

const DEFAULT_IDLE_MS = 60_000;

export class EnginePool {
  private idle: UciEngine[] = [];
  private idleTimers = new Map<UciEngine, NodeJS.Timeout>();
  private running = 0;
  private queues: Record<Priority, Job[]> = { live: [], batch: [] };
  private closed = false;

  private constructor(private readonly options: EnginePoolOptions) {}

  static async create(options: EnginePoolOptions): Promise<EnginePool> {
    const pool = new EnginePool(options);
    const warm = Math.min(options.min ?? options.size, options.size);
    pool.running = warm;
    pool.idle = await Promise.all(Array.from({ length: warm }, () => pool.spawn()));
    return pool;
  }

  get pending() {
    return this.queues.live.length + this.queues.batch.length;
  }

  get engines() {
    return this.running;
  }

  analyse(fen: string, search: SearchOptions, priority: Priority = 'batch'): Promise<Analysis> {
    return this.withEngine((engine) => engine.analyse(fen, search), priority);
  }

  withEngine<T>(run: (engine: UciEngine) => Promise<T>, priority: Priority = 'batch'): Promise<T> {
    if (this.closed) return Promise.reject(new Error('Engine pool is closed'));
    return new Promise<T>((resolve, reject) => {
      this.queues[priority].push({
        run,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.dispatch();
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    for (const job of [...this.queues.live.splice(0), ...this.queues.batch.splice(0)]) {
      job.reject(new Error('Engine pool is closed'));
    }
    for (const timer of this.idleTimers.values()) clearTimeout(timer);
    this.idleTimers.clear();
    await Promise.all(this.idle.splice(0).map((engine) => engine.quit()));
  }

  private async spawn(): Promise<UciEngine> {
    const engine = new UciEngine(this.options);
    await engine.start();
    return engine;
  }

  private dispatch() {
    while (this.pending > 0) {
      const engine = this.idle.pop();
      if (engine) {
        this.takeIdle(engine);
        void this.execute(engine, this.nextJob());
      } else if (this.running < this.options.size) {
        this.running++;
        void this.startFor(this.nextJob());
      } else {
        return;
      }
    }
  }

  private nextJob(): Job {
    return (this.queues.live.shift() ?? this.queues.batch.shift()) as Job;
  }

  private takeIdle(engine: UciEngine) {
    clearTimeout(this.idleTimers.get(engine));
    this.idleTimers.delete(engine);
  }

  private async startFor(job: Job) {
    let engine: UciEngine;
    try {
      engine = await this.spawn();
    } catch (err) {
      this.running--;
      job.reject(err);
      if (!this.closed) this.dispatch();
      return;
    }
    await this.execute(engine, job);
  }

  private async execute(engine: UciEngine, job: Job) {
    try {
      job.resolve(await job.run(engine));
    } catch (err) {
      job.reject(err);
    }
    await this.release(engine);
  }

  private async release(engine: UciEngine) {
    if (this.closed || !engine.alive) {
      this.running--;
      await engine.quit();
      if (!this.closed) this.dispatch();
      return;
    }
    this.idle.push(engine);
    this.dispatch();
    if (this.idle.includes(engine)) this.scheduleIdleQuit(engine);
  }

  private scheduleIdleQuit(engine: UciEngine) {
    const timer = setTimeout(() => {
      this.idleTimers.delete(engine);
      if (this.running <= (this.options.min ?? this.options.size)) return;
      const at = this.idle.indexOf(engine);
      if (at === -1) return;
      this.idle.splice(at, 1);
      this.running--;
      void engine.quit();
    }, this.options.idleMs ?? DEFAULT_IDLE_MS);
    timer.unref();
    this.idleTimers.set(engine, timer);
  }
}
