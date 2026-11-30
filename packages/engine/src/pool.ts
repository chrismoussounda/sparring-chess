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
}

export class EnginePool {
  private idle: UciEngine[] = [];
  private queues: Record<Priority, Job[]> = { live: [], batch: [] };
  private closed = false;

  private constructor(private readonly options: EnginePoolOptions) {}

  static async create(options: EnginePoolOptions): Promise<EnginePool> {
    const pool = new EnginePool(options);
    pool.idle = await Promise.all(Array.from({ length: options.size }, () => pool.spawn()));
    return pool;
  }

  get pending() {
    return this.queues.live.length + this.queues.batch.length;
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
    await Promise.all(this.idle.splice(0).map((engine) => engine.quit()));
  }

  private async spawn(): Promise<UciEngine> {
    const engine = new UciEngine(this.options);
    await engine.start();
    return engine;
  }

  private dispatch() {
    while (this.idle.length > 0) {
      const job = this.queues.live.shift() ?? this.queues.batch.shift();
      if (!job) return;
      const engine = this.idle.pop() as UciEngine;
      void this.execute(engine, job);
    }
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
    let next = engine;
    if (!engine.alive && !this.closed) {
      try {
        next = await this.spawn();
      } catch {
        return;
      }
    }
    if (this.closed) {
      await next.quit();
      return;
    }
    this.idle.push(next);
    this.dispatch();
  }
}
