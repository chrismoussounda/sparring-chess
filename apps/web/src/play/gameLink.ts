import {
  localGameSaveSchema,
  type ClientMessage,
  type GameStart,
  type LocalGameSave,
  type OfflineGame,
  type ServerMessage,
} from '@sparring/shared';
import { readStorage, removeStorage, writeStorage } from '../storage.js';
import type { EngineGameAction, EngineGameState } from './engineGame.js';
import { GAME_KEY, LOCAL_GAME_KEY } from './gameKeys.js';
import { LocalGame, handoverSave, type LocalEngine } from './localGame.js';
import { flushOutbox, queueOfflineGame } from './outbox.js';
import type { ConnectionStatus, PlaySocket } from './socket.js';

export { GAME_KEY };
/** How long a game waits for the server to come back before the browser takes it over. */
const TABS_CHANNEL = 'sparring.localGame';
export const HANDOVER_MS = 3000;

type SocketLike = Pick<PlaySocket, 'connect' | 'send' | 'clearQueue' | 'close'>;

export interface GameLinkDeps {
  dispatch: (action: EngineGameAction) => void;
  state: () => EngineGameState;
  socket: (handlers: {
    onMessage: (message: ServerMessage) => void;
    onStatus: (status: ConnectionStatus) => void;
  }) => SocketLike;
  engine: () => LocalEngine;
  online?: () => boolean;
  /** Finished offline games reached the server. */
  onSent?: () => void;
}

function savedLocalGame() {
  try {
    const parsed = localGameSaveSchema.safeParse(JSON.parse(readStorage(LOCAL_GAME_KEY) ?? 'null'));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Plays through the server's socket, or through a game in the browser when the server is out of
 * reach: a new game starts there, and a server game cut off for a few seconds moves there.
 */
export class GameLink {
  private readonly ws: SocketLike;
  private local: LocalGame | null = null;
  /** Off once another tab took the game, so a reconnect does not take it back. */
  private resumeOnOpen = true;
  private connection: ConnectionStatus = 'connecting';
  /** The socket failed to open since it was last open. */
  private failedSinceOpen = false;
  private lastStart: GameStart | null = null;
  private handoverTimer: ReturnType<typeof setTimeout> | undefined;
  private tabs: BroadcastChannel | null = null;

  constructor(private readonly deps: GameLinkDeps) {
    this.ws = deps.socket({
      onMessage: (message) => this.serverMessage(message),
      onStatus: (status) => this.status(status),
    });
  }

  get isLocal() {
    return this.local !== null;
  }

  connect() {
    if (typeof BroadcastChannel !== 'undefined') {
      this.tabs = new BroadcastChannel(TABS_CHANNEL);
      this.tabs.onmessage = (event: MessageEvent<unknown>) => this.takenElsewhere(event.data);
    }
    if (readStorage(LOCAL_GAME_KEY)) this.resumeLocal();
    this.ws.connect();
  }

  close() {
    this.tabs?.close();
    this.tabs = null;
    this.ws.close();
    this.disarmHandover();
    this.local?.dispose();
    this.local = null;
  }

  start(start: GameStart) {
    removeStorage(GAME_KEY);
    removeStorage(LOCAL_GAME_KEY);
    this.resumeOnOpen = true;
    this.ws.clearQueue();
    this.stopLocal();
    this.deps.dispatch({ type: 'starting' });
    this.lastStart = start;
    const online = this.deps.online?.() ?? true;
    if (this.connection !== 'open' && (this.failedSinceOpen || !online))
      return this.startLocal(start);
    this.ws.send(start);
    if (this.connection !== 'open') this.armHandover();
  }

  send(message: ClientMessage) {
    if (this.local) this.local.handle(message);
    else this.ws.send(message);
  }

  forget() {
    removeStorage(GAME_KEY);
    removeStorage(LOCAL_GAME_KEY);
    this.stopLocal();
    this.deps.dispatch({ type: 'forget' });
  }

  private receive = (message: ServerMessage) =>
    this.deps.dispatch({ type: 'server', message, at: performance.now() });

  private flush() {
    void flushOutbox().then((sent) => {
      if (sent > 0) this.deps.onSent?.();
    });
  }

  private serverMessage(message: ServerMessage) {
    if (this.local) return;
    if (message.type === 'game.started') writeStorage(GAME_KEY, message.game.gameId);
    if (message.type === 'game.over') removeStorage(GAME_KEY);
    if (message.type === 'error') {
      if (message.code === 'game-not-found') {
        const playing = !!this.deps.state().game;
        removeStorage(GAME_KEY);
        this.deps.dispatch({ type: 'forget' });
        // An old game that ended while the player was away is nothing to report.
        if (!playing) return;
      }
      if (message.code === 'game-taken') {
        this.resumeOnOpen = false;
        this.deps.dispatch({ type: 'forget' });
      }
      const gameId = this.deps.state().game?.gameId;
      // The server is the authority: after a refused move, reload its view of the game.
      const refused = ['invalid-move', 'not-your-turn', 'game-over'].includes(message.code);
      if (refused && gameId) this.ws.send({ type: 'game.resume', gameId });
    }
    this.receive(message);
  }

  private status(status: ConnectionStatus) {
    this.connection = status;
    this.deps.dispatch({ type: 'connection', status });
    if (status !== 'open') {
      if (status === 'closed') this.failedSinceOpen = true;
      this.armHandover();
      return;
    }
    this.failedSinceOpen = false;
    this.disarmHandover();
    this.flush();
    const gameId = readStorage(GAME_KEY);
    if (gameId && this.resumeOnOpen && !this.local) {
      // Messages queued offline were meant for the old position; the server's copy wins.
      this.ws.clearQueue();
      this.ws.send({ type: 'game.resume', gameId });
    }
  }

  private localDeps(engine: LocalEngine) {
    return {
      engine,
      send: this.receive,
      save: (save: LocalGameSave | null) => {
        if (save) writeStorage(LOCAL_GAME_KEY, JSON.stringify(save));
        else removeStorage(LOCAL_GAME_KEY);
      },
      ended: (game: OfflineGame) => {
        if (queueOfflineGame(game)) this.flush();
      },
    };
  }

  private stopLocal() {
    this.local?.dispose();
    this.local = null;
    this.deps.dispatch({ type: 'local', local: false });
  }

  private runLocal(game: LocalGame) {
    this.local?.dispose();
    this.local = game;
    this.deps.dispatch({ type: 'local', local: true });
    game.attach();
    this.tabs?.postMessage({ taken: game.id });
  }

  /** Like the server, the tab that opened a browser game last is the one that plays it. */
  private takenElsewhere(data: unknown) {
    if (!this.local || (data as { taken?: unknown } | null)?.taken !== this.local.id) return;
    this.stopLocal();
    this.deps.dispatch({ type: 'forget' });
    this.receive({ type: 'error', code: 'game-taken' });
  }

  private startLocal(start: GameStart) {
    const engine = this.deps.engine();
    const game = LocalGame.start(start, this.localDeps(engine));
    if (typeof game === 'string') {
      engine.terminate();
      this.receive({ type: 'error', code: game });
    } else {
      this.runLocal(game);
    }
  }

  private resumeSave(save: LocalGameSave) {
    const engine = this.deps.engine();
    const game = LocalGame.resume(save, this.localDeps(engine));
    if (!game) engine.terminate();
    return game;
  }

  private resumeLocal() {
    const save = savedLocalGame();
    const game = save && this.resumeSave(save);
    if (game) this.runLocal(game);
    else removeStorage(LOCAL_GAME_KEY);
  }

  /** The server game, or the start it never answered, carries on in the browser. */
  private handover() {
    if (this.local || this.connection === 'open') return;
    const current = this.deps.state();
    const save = current.game && handoverSave(current, performance.now(), Date.now());
    const start = !current.game && current.starting ? this.lastStart : null;
    const game = save && this.resumeSave(save);
    if (!game && !start) return;
    removeStorage(GAME_KEY);
    this.resumeOnOpen = false;
    this.ws.clearQueue();
    if (game) this.runLocal(game);
    else if (start) this.startLocal(start);
  }

  private armHandover() {
    if (this.handoverTimer !== undefined) return;
    this.handoverTimer = setTimeout(() => {
      this.handoverTimer = undefined;
      this.handover();
    }, HANDOVER_MS);
  }

  private disarmHandover() {
    clearTimeout(this.handoverTimer);
    this.handoverTimer = undefined;
  }
}
