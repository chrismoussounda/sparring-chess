import { describe, expect, it } from 'vitest';
import { BrowserEngine, type EngineWorker } from './browserEngine.js';

const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

class FakeWorker implements EngineWorker {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  sent: string[] = [];
  terminated = false;

  postMessage(command: string) {
    this.sent.push(command);
    if (command === 'uci') this.reply('id name Fake', 'uciok');
    if (command === 'isready') this.reply('readyok');
  }

  terminate() {
    this.terminated = true;
  }

  reply(...lines: string[]) {
    queueMicrotask(() => {
      for (const data of lines) this.onmessage?.({ data } as MessageEvent<unknown>);
    });
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('BrowserEngine', () => {
  it('sets options after the handshake and returns the analysis', async () => {
    const worker = new FakeWorker();
    const engine = new BrowserEngine(worker, { Threads: 2 });
    const updates: string[][] = [];
    const result = engine.analyse(FEN, { limit: { depth: 10 }, multiPv: 2 }, (lines) =>
      updates.push(lines.map((l) => l.pv[0] ?? '')),
    );
    await flush();

    expect(worker.sent).toEqual([
      'uci',
      'setoption name Threads value 2',
      'isready',
      'setoption name MultiPV value 2',
      `position fen ${FEN}`,
      'go depth 10',
    ]);

    worker.reply(
      'info depth 10 multipv 1 score cp 30 pv e2e4 e7e5',
      'info depth 10 multipv 2 score cp 20 pv d2d4 d7d5',
      'bestmove e2e4 ponder e7e5',
    );
    const analysis = await result;
    expect(analysis?.bestMove).toBe('e2e4');
    expect(analysis?.lines.map((l) => l.score)).toEqual([{ cp: 30 }, { cp: 20 }]);
    expect(updates).toEqual([['e2e4'], ['e2e4', 'd2d4']]);
  });

  it('stops the running search when a new one starts', async () => {
    const worker = new FakeWorker();
    const engine = new BrowserEngine(worker);
    const first = engine.analyse(FEN, { limit: { depth: 20 } });
    await flush();
    const second = engine.analyse(FEN, { limit: { depth: 5 } });
    const third = engine.analyse(FEN, { limit: { depth: 6 } });

    expect(worker.sent.at(-1)).toBe('stop');
    expect(await second).toBeNull();

    worker.reply('bestmove e2e4');
    expect(await first).toBeNull();
    expect(worker.sent.at(-1)).toBe('go depth 6');

    worker.reply('info depth 6 score mate 3 pv d1h5', 'bestmove d1h5');
    expect((await third)?.bestMove).toBe('d1h5');
  });

  it('sets a search’s own options before the position', async () => {
    const worker = new FakeWorker();
    const engine = new BrowserEngine(worker);
    void engine.analyse(FEN, { limit: { movetimeMs: 300 } }, undefined, {
      UCI_LimitStrength: true,
      UCI_Elo: 1500,
    });
    await flush();
    expect(worker.sent.slice(2)).toEqual([
      'setoption name UCI_LimitStrength value true',
      'setoption name UCI_Elo value 1500',
      'setoption name MultiPV value 1',
      `position fen ${FEN}`,
      'go movetime 300',
    ]);
  });

  it('ends every search when the worker fails', async () => {
    const worker = new FakeWorker();
    const engine = new BrowserEngine(worker);
    const running = engine.analyse(FEN, { limit: { depth: 20 } });
    await flush();
    worker.onerror?.({} as ErrorEvent);
    expect(await running).toBeNull();
    expect(await engine.analyse(FEN, { limit: { depth: 5 } })).toBeNull();
  });

  it('terminates the worker', () => {
    const worker = new FakeWorker();
    new BrowserEngine(worker).terminate();
    expect(worker.terminated).toBe(true);
  });
});
