import { BrowserEngine } from './browserEngine.js';

const MAX_THREADS = 4;

/** Multi-threaded build when the page is cross-origin isolated (SharedArrayBuffer), else single. */
export function engineFile() {
  return globalThis.crossOriginIsolated ? 'stockfish-19-lite.js' : 'stockfish-19-lite-single.js';
}

export function createBrowserEngine(): BrowserEngine {
  const worker = new Worker(`${import.meta.env.BASE_URL}stockfish/${engineFile()}`);
  const threads = globalThis.crossOriginIsolated
    ? Math.max(1, Math.min(MAX_THREADS, (navigator.hardwareConcurrency || 2) - 1))
    : 1;
  return new BrowserEngine(worker, { Threads: threads, Hash: 32 });
}

/** A one-thread engine of its own, so the shared one stays free for hints and the eval bar. */
export function createLocalEngine(): BrowserEngine {
  const worker = new Worker(`${import.meta.env.BASE_URL}stockfish/${engineFile()}`);
  return new BrowserEngine(worker, { Threads: 1, Hash: 16 });
}

let shared: BrowserEngine | null = null;

export function browserEngine(): BrowserEngine {
  shared ??= createBrowserEngine();
  return shared;
}
