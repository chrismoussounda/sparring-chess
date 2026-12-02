import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import {
  goCommand,
  parseBestMove,
  parseInfo,
  type Analysis,
  type AnalysisLine,
  type SearchOptions,
} from '@sparring/shared';

export interface UciEngineOptions {
  path: string;
  options?: Record<string, string | number | boolean>;
  timeoutMs?: number;
}

export class EngineTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Engine did not answer within ${timeoutMs} ms`);
    this.name = 'EngineTimeoutError';
  }
}

// Loading the network can take seconds on a busy machine, whatever the search timeout.
const START_TIMEOUT_MS = 30_000;

type Waiter = { match: (line: string) => boolean; resolve: () => void; reject: (e: Error) => void };

export class UciEngine {
  private process: ChildProcessWithoutNullStreams | null = null;
  private waiters: Waiter[] = [];
  private listeners = new Set<(line: string) => void>();
  private busy: Promise<unknown> = Promise.resolve();
  private exitError: Error | null = null;

  constructor(private readonly config: UciEngineOptions) {}

  get alive() {
    return this.process !== null && this.exitError === null;
  }

  async start(): Promise<void> {
    // A terminal's Ctrl+C reaches the whole process group (on Windows, every process on the
    // console): in a group of its own the engine finishes the current search while the app
    // shuts down. Stockfish still quits when its parent dies, as stdin then closes.
    const child = spawn(this.config.path, [], {
      stdio: 'pipe',
      detached: true,
      windowsHide: true,
    });
    this.process = child;
    this.exitError = null;

    createInterface({ input: child.stdout }).on('line', (line) => this.onLine(line));
    child.on('error', (err) => this.fail(err));
    child.stdin.on('error', (err) => this.fail(err));
    child.on('exit', (code, signal) =>
      this.fail(new Error(`Engine exited (code ${code ?? 'none'}, signal ${signal ?? 'none'})`)),
    );

    const startTimeout = Math.max(this.timeoutMs, START_TIMEOUT_MS);
    this.send('uci');
    await this.waitFor((l) => l === 'uciok', startTimeout);
    for (const [name, value] of Object.entries(this.config.options ?? {})) {
      this.send(`setoption name ${name} value ${value}`);
    }
    await this.ready(startTimeout);
  }

  async setOptions(options: Record<string, string | number | boolean>): Promise<void> {
    for (const [name, value] of Object.entries(options)) {
      this.send(`setoption name ${name} value ${value}`);
    }
    await this.ready();
  }

  async newGame(): Promise<void> {
    this.send('ucinewgame');
    await this.ready();
  }

  /** One search at a time; concurrent calls run in order. */
  analyse(fen: string, search: SearchOptions): Promise<Analysis> {
    return this.queue(() => this.search(fen, search));
  }

  /** Sends `commands` (the last one a `go`) and passes every line to `onLine` until `bestmove`. */
  run(commands: string[], onLine: (line: string) => void): Promise<void> {
    return this.queue(() => this.exchange(commands, onLine));
  }

  private queue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.busy.then(task);
    this.busy = run.catch(() => undefined);
    return run;
  }

  async quit(): Promise<void> {
    const child = this.process;
    if (!child || this.exitError) return;
    const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
    this.send('quit');
    const timer = setTimeout(() => child.kill('SIGKILL'), 1000);
    await exited;
    clearTimeout(timer);
  }

  private async search(fen: string, { limit, multiPv = 1 }: SearchOptions): Promise<Analysis> {
    const lines = new Map<number, AnalysisLine>();
    let bestMove: string | null = null;
    await this.exchange(
      [`setoption name MultiPV value ${multiPv}`, `position fen ${fen}`, goCommand(limit)],
      (line) => {
        const info = parseInfo(line);
        if (info && info.multipv <= multiPv) lines.set(info.multipv, info);
        const best = parseBestMove(line);
        if (best !== undefined) bestMove = best;
      },
    );

    return {
      bestMove,
      lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv),
    };
  }

  private async exchange(commands: string[], onLine: (line: string) => void) {
    this.listeners.add(onLine);
    try {
      for (const command of commands) this.send(command);
      await this.waitFor((l) => parseBestMove(l) !== undefined);
    } finally {
      this.listeners.delete(onLine);
    }
  }

  private async ready(timeoutMs = this.timeoutMs) {
    this.send('isready');
    await this.waitFor((l) => l === 'readyok', timeoutMs);
  }

  private send(command: string) {
    if (this.exitError) throw this.exitError;
    if (!this.process) throw new Error('Engine not started');
    this.process.stdin.write(`${command}\n`);
  }

  private get timeoutMs() {
    return this.config.timeoutMs ?? 60_000;
  }

  private waitFor(match: (line: string) => boolean, timeoutMs = this.timeoutMs): Promise<void> {
    if (this.exitError) return Promise.reject(this.exitError);
    return new Promise((resolve, reject) => {
      // A late answer would resolve the next search with this one's result, so the engine goes.
      const timer = setTimeout(() => this.fail(new EngineTimeoutError(timeoutMs)), timeoutMs);
      const waiter: Waiter = {
        match,
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      this.waiters.push(waiter);
    });
  }

  private onLine(line: string) {
    for (const listener of this.listeners) listener(line);
    const index = this.waiters.findIndex((w) => w.match(line));
    if (index === -1) return;
    const [waiter] = this.waiters.splice(index, 1);
    waiter?.resolve();
  }

  private fail(err: Error) {
    if (this.exitError) return;
    this.exitError = err;
    this.process?.kill();
    for (const waiter of this.waiters.splice(0)) waiter.reject(err);
  }
}
