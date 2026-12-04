import { START_FEN, replay, type ClientMessage, type ServerMessage } from '@sparring/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { engineGameReducer, initialEngineGame, type EngineGameState } from './engineGame.js';
import { GAME_KEY, GameLink, HANDOVER_MS } from './gameLink.js';
import { LOCAL_GAME_KEY, type LocalEngine } from './localGame.js';
import type { ConnectionStatus } from './socket.js';

let engines: LocalEngine[] = [];
const engine = (): LocalEngine => {
  const created: LocalEngine = {
    analyse: vi.fn((fen: string) => {
      const move = replay(fen, []).chess.moves({ verbose: true })[0]!.lan;
      return Promise.resolve({ bestMove: move, lines: [] });
    }),
    stop: vi.fn(),
    terminate: vi.fn(),
  };
  engines.push(created);
  return created;
};

let links: GameLink[] = [];

function setup() {
  let state: EngineGameState = initialEngineGame;
  const sent: ClientMessage[] = [];
  let handlers!: {
    onMessage: (message: ServerMessage) => void;
    onStatus: (status: ConnectionStatus) => void;
  };
  const socket = {
    connect: vi.fn(),
    send: (m: ClientMessage) => sent.push(m),
    clearQueue: vi.fn(),
    close: vi.fn(),
  };
  const link = new GameLink({
    dispatch: (action) => {
      state = engineGameReducer(state, action);
    },
    state: () => state,
    socket: (h) => {
      handlers = h;
      return socket;
    },
    engine,
  });
  link.connect();
  links.push(link);
  return { link, sent, socket, handlers, state: () => state };
}

const start = {
  type: 'game.start' as const,
  color: 'white' as const,
  rating: 1500,
  timeControl: null,
};

const serverGame = (moves: string[]): ServerMessage => ({
  type: 'game.started',
  game: {
    gameId: 'b1f3c3d0-6a8e-4d55-9c39-6a7a3f4f1b20',
    color: 'white',
    rating: 1500,
    personality: 'limited',
    opportunity: 'off',
    opportunities: [],
    timeControl: null,
    startFen: START_FEN,
    setupPlies: 0,
    moves,
    clocks: null,
    over: null,
    coach: { level: 'off', tone: 'encouraging', lang: 'en' },
    reviews: [],
    comments: [],
    revenge: null,
  },
});

beforeEach(() => {
  engines = [];
  vi.useFakeTimers();
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
});
afterEach(() => {
  for (const link of links) link.close();
  links = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('GameLink', () => {
  it('starts on the server while it is reachable', () => {
    const { link, sent, handlers, state } = setup();
    handlers.onStatus('open');
    link.start(start);
    expect(sent).toEqual([start]);
    expect(state()).toMatchObject({ starting: true, local: false });
  });

  it('starts in the browser once the server failed to answer', () => {
    const { link, sent, handlers, state } = setup();
    handlers.onStatus('closed');
    link.start(start);
    expect(sent).toEqual([]);
    expect(state()).toMatchObject({ starting: false, local: true, unreachable: true });
    expect(state().game?.color).toBe('white');
    expect(localStorage.getItem(LOCAL_GAME_KEY)).not.toBeNull();
  });

  it('moves a cut-off server game to the browser with its id, unless the server is back in time', async () => {
    const { link, handlers, socket, state } = setup();
    handlers.onStatus('open');
    handlers.onMessage(serverGame(['e2e4', 'e7e5']));
    expect(localStorage.getItem(GAME_KEY)).toBe('b1f3c3d0-6a8e-4d55-9c39-6a7a3f4f1b20');

    handlers.onStatus('closed');
    handlers.onStatus('connecting');
    vi.advanceTimersByTime(HANDOVER_MS - 100);
    handlers.onStatus('open');
    vi.advanceTimersByTime(HANDOVER_MS);
    expect(state().local).toBe(false);

    handlers.onStatus('closed');
    vi.advanceTimersByTime(HANDOVER_MS);
    expect(state()).toMatchObject({ local: true, moves: ['e2e4', 'e7e5'] });
    expect(state().game?.gameId).toBe('b1f3c3d0-6a8e-4d55-9c39-6a7a3f4f1b20');
    expect(localStorage.getItem(GAME_KEY)).toBeNull();
    expect(socket.clearQueue).toHaveBeenCalled();

    link.send({ type: 'move', uci: 'g1f3' });
    await vi.advanceTimersByTimeAsync(3000);
    const saved = JSON.parse(localStorage.getItem(LOCAL_GAME_KEY)!) as {
      game: { moves: string[] };
    };
    expect(saved.game.moves).toHaveLength(4);
    handlers.onMessage({ type: 'error', code: 'game-not-found' });
    expect(state().game).not.toBeNull();
  });

  it('starts in the browser when the server never answered the start', () => {
    const { link, handlers, state } = setup();
    handlers.onStatus('open');
    link.start(start);
    handlers.onStatus('closed');
    vi.advanceTimersByTime(HANDOVER_MS);
    expect(state()).toMatchObject({ local: true, starting: false });
  });

  it('starts in the browser when the socket is still connecting after the handover delay', () => {
    const { link, handlers, sent, state } = setup();
    handlers.onStatus('connecting');
    vi.advanceTimersByTime(HANDOVER_MS);
    link.start(start);
    expect(sent).toEqual([start]);
    vi.advanceTimersByTime(HANDOVER_MS);
    expect(state()).toMatchObject({ local: true, starting: false });
  });

  it('lets the tab that opened a browser game last play it', async () => {
    const first = setup();
    first.handlers.onStatus('closed');
    first.link.start(start);
    const second = setup();
    expect(second.state()).toMatchObject({ local: true });
    await vi.waitFor(() => expect(first.state()).toMatchObject({ local: false, game: null }));
    expect(first.state().error).toBe('game-taken');
    expect(second.state()).toMatchObject({ local: true });
    expect(localStorage.getItem(LOCAL_GAME_KEY)).not.toBeNull();
  });

  it('carries on a browser game after a reload', () => {
    const first = setup();
    first.handlers.onStatus('closed');
    first.link.start(start);
    first.link.send({ type: 'move', uci: 'e2e4' });
    first.link.close();

    const second = setup();
    expect(second.state()).toMatchObject({ local: true, moves: ['e2e4'] });
    second.link.forget();
    expect(second.state()).toMatchObject({ local: false, game: null });
    expect(localStorage.getItem(LOCAL_GAME_KEY)).toBeNull();
  });

  it('drops a browser game that cannot be resumed and stops its engine', () => {
    const first = setup();
    first.handlers.onStatus('closed');
    first.link.start(start);
    first.link.close();
    const save = JSON.parse(localStorage.getItem(LOCAL_GAME_KEY)!) as { game: { moves: string[] } };
    save.game.moves = ['e2e5'];
    localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify(save));
    engines = [];

    const { state } = setup();
    expect(state()).toMatchObject({ local: false, game: null });
    expect(localStorage.getItem(LOCAL_GAME_KEY)).toBeNull();
    expect(engines).toHaveLength(1);
    expect(engines[0]!.terminate).toHaveBeenCalled();
  });

  it('keeps the server game when it cannot carry on in the browser', () => {
    const { handlers, state } = setup();
    handlers.onStatus('open');
    handlers.onMessage(serverGame(['e2e4', 'e7e5']));
    state().game!.startFen = 'not a fen';
    handlers.onStatus('closed');
    vi.advanceTimersByTime(HANDOVER_MS);
    expect(state().local).toBe(false);
    expect(localStorage.getItem(GAME_KEY)).toBe('b1f3c3d0-6a8e-4d55-9c39-6a7a3f4f1b20');
    expect(engines).toHaveLength(1);
    expect(engines[0]!.terminate).toHaveBeenCalled();
  });
});
