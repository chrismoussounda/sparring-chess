import type { CoachSettings, GameStart } from '@sparring/shared';
import { useEffect, useMemo, useReducer, useRef } from 'react';
import { deriveGame } from '../game/derive.js';
import { getDevice } from '../players/device.js';
import { readStorage, removeStorage, writeStorage } from '../storage.js';
import { clockTime, engineGameReducer, initialEngineGame } from './engineGame.js';
import { toGameStart, type NewGameSettings } from './settings.js';
import { PlaySocket, playSocketUrl } from './socket.js';

const GAME_KEY = 'sparring.currentGame';

export function useEngineGame() {
  const [state, dispatch] = useReducer(engineGameReducer, initialEngineGame);
  const socket = useRef<PlaySocket | null>(null);
  const stateRef = useRef(state);
  /** Off once another tab took the game, so a reconnect does not take it back. */
  const resumeOnOpen = useRef(true);
  useEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    const ws = new PlaySocket(playSocketUrl(), {
      onMessage: (message) => {
        if (message.type === 'game.started') writeStorage(GAME_KEY, message.game.gameId);
        if (message.type === 'game.over') removeStorage(GAME_KEY);
        if (message.type === 'error') {
          if (message.code === 'game-not-found') {
            removeStorage(GAME_KEY);
            dispatch({ type: 'forget' });
          }
          if (message.code === 'game-taken') {
            resumeOnOpen.current = false;
            dispatch({ type: 'forget' });
          }
          const gameId = stateRef.current.game?.gameId;
          // The server is the authority: after a refused move, reload its view of the game.
          const refused = ['invalid-move', 'not-your-turn', 'game-over'].includes(message.code);
          if (refused && gameId) {
            ws.send({ type: 'game.resume', gameId });
          }
        }
        dispatch({ type: 'server', message, at: performance.now() });
      },
      onStatus: (status) => {
        dispatch({ type: 'connection', status });
        const gameId = readStorage(GAME_KEY);
        if (status === 'open' && gameId && resumeOnOpen.current) {
          // Messages queued offline were meant for the old position; the server's copy wins.
          ws.clearQueue();
          ws.send({ type: 'game.resume', gameId });
        }
      },
    });
    socket.current = ws;
    ws.connect();
    return () => {
      ws.close();
      socket.current = null;
    };
  }, []);

  const derived = useMemo(
    () => (state.game ? deriveGame(state.game.startFen, state.moves, state.viewPly) : null),
    [state.game, state.moves, state.viewPly],
  );

  const actions = useMemo(() => {
    const send = (message: Parameters<PlaySocket['send']>[0]) => socket.current?.send(message);
    return {
      start(settings: NewGameSettings | GameStart, coach?: CoachSettings): boolean {
        const start = 'type' in settings ? settings : toGameStart(settings, coach);
        if (!start) return false;
        const token = getDevice()?.token;
        const message = token ? { ...start, token } : start;
        removeStorage(GAME_KEY);
        resumeOnOpen.current = true;
        socket.current?.clearQueue();
        dispatch({ type: 'starting' });
        send(message);
        return true;
      },
      move(uci: string) {
        const { game, clocks, clocksAt } = stateRef.current;
        if (!game) return;
        const at = performance.now();
        const clockMs = clocks
          ? Math.round(clockTime(clocks, clocksAt, game.color, at))
          : undefined;
        dispatch({ type: 'move', uci, at });
        send({ type: 'move', uci, clockMs });
      },
      takeback() {
        dispatch({ type: 'takeback' });
        send({ type: 'takeback' });
      },
      resign() {
        send({ type: 'resign' });
      },
      revengeHelp() {
        send({ type: 'revenge.help' });
      },
      offerDraw() {
        dispatch({ type: 'draw.offer' });
        send({ type: 'draw.offer' });
      },
      view(ply: number | null) {
        dispatch({ type: 'view', ply });
      },
      setCoach(coach: CoachSettings) {
        send({ type: 'coach.settings', coach });
      },
      ask(question: string) {
        const id = `q-${Date.now().toString(36)}`;
        dispatch({ type: 'ask', id, question });
        send({ type: 'coach.ask', id, question });
      },
      forget() {
        removeStorage(GAME_KEY);
        dispatch({ type: 'forget' });
      },
    };
  }, []);

  return { state, derived, actions };
}

export type EngineGame = ReturnType<typeof useEngineGame>;
