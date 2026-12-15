import {
  goCommand,
  parseBestMove,
  parseInfo,
  type Analysis,
  type AnalysisLine,
  type SearchOptions,
} from '@sparring/shared';

export interface EngineWorker {
  postMessage(command: string): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  terminate(): void;
}

interface Search {
  fen: string;
  options: SearchOptions;
  onUpdate?: (lines: AnalysisLine[]) => void;
  /** UCI options for this search, e.g. a strength limit. */
  setup: Record<string, string | number | boolean>;
  cancelled: boolean;
  resolve: (analysis: Analysis | null) => void;
}

/**
 * UCI client for Stockfish running in a Web Worker. Only the latest request matters
 * (the position on screen), so a new search stops the running one and drops queued ones.
 */
export class BrowserEngine {
  private listener: ((line: string) => void) | null = null;
  private queue: Search[] = [];
  private running: Search | null = null;
  private readonly ready: Promise<void>;
  private failed = false;

  constructor(
    private readonly worker: EngineWorker,
    options: Record<string, string | number> = {},
  ) {
    worker.onmessage = (event) => {
      if (typeof event.data === 'string') this.listener?.(event.data);
    };
    // A worker that fails to load or crashes never answers again, so nothing should wait for it.
    worker.onerror = () => {
      this.failed = true;
      this.listener = null;
      this.running?.resolve(null);
      this.running = null;
      this.cancelAll();
    };
    this.ready = this.handshake(options);
  }

  analyse(
    fen: string,
    options: SearchOptions,
    onUpdate?: (lines: AnalysisLine[]) => void,
    setup: Search['setup'] = {},
  ): Promise<Analysis | null> {
    this.cancelAll();
    if (this.failed) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.queue.push({ fen, options, onUpdate, setup, cancelled: false, resolve });
      void this.ready.then(() => this.next());
    });
  }

  stop() {
    this.cancelAll();
  }

  terminate() {
    this.cancelAll();
    this.worker.terminate();
  }

  private cancelAll() {
    for (const search of this.queue) search.resolve(null);
    this.queue = [];
    if (this.running && !this.running.cancelled) {
      this.running.cancelled = true;
      this.worker.postMessage('stop');
    }
  }

  private async handshake(options: Record<string, string | number>) {
    await this.exchange('uci', (line) => line === 'uciok');
    for (const [name, value] of Object.entries(options)) {
      this.worker.postMessage(`setoption name ${name} value ${value}`);
    }
    await this.exchange('isready', (line) => line === 'readyok');
  }

  private exchange(command: string, done: (line: string) => boolean): Promise<void> {
    return new Promise((resolve) => {
      this.listener = (line) => {
        if (!done(line)) return;
        this.listener = null;
        resolve();
      };
      this.worker.postMessage(command);
    });
  }

  private next() {
    if (this.running) return;
    const search = this.queue.shift();
    if (!search) return;
    this.running = search;

    const multiPv = search.options.multiPv ?? 1;
    const lines = new Map<number, AnalysisLine>();
    const sorted = () => [...lines.values()].sort((a, b) => a.multipv - b.multipv);

    this.listener = (line) => {
      const info = parseInfo(line);
      if (info && info.multipv <= multiPv) {
        lines.set(info.multipv, info);
        if (!search.cancelled && info.multipv === lines.size) search.onUpdate?.(sorted());
        return;
      }
      const best = parseBestMove(line);
      if (best === undefined) return;
      this.listener = null;
      this.running = null;
      search.resolve(search.cancelled ? null : { bestMove: best, lines: sorted() });
      this.next();
    };

    for (const [name, value] of Object.entries(search.setup)) {
      this.worker.postMessage(`setoption name ${name} value ${value}`);
    }
    this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);
    this.worker.postMessage(`position fen ${search.fen}`);
    this.worker.postMessage(goCommand(search.options.limit, search.options.searchMoves));
  }
}
