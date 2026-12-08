import { MOVE_REASON_MAX, type CoachSettings, type GameStart } from '@sparring/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useReducer, useRef } from 'react';
import { createLocalEngine } from '../engine/worker.js';
import { deriveGame } from '../game/derive.js';
import { getDevice } from '../players/device.js';
import { clockTime, engineGameReducer, initialEngineGame } from './engineGame.js';
import { GameLink } from './gameLink.js';
import { toGameStart, type NewGameSettings } from './settings.js';
import { PlaySocket, playSocketUrl } from './socket.js';

export function useEngineGame() {
  const [state, dispatch] = useReducer(engineGameReducer, initialEngineGame);
  const queryClient = useQueryClient();
  const link = useRef<GameLink | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    const current = new GameLink({
      dispatch,
      state: () => stateRef.current,
      socket: (handlers) => new PlaySocket(playSocketUrl(), handlers),
      engine: createLocalEngine,
      online: () => navigator.onLine,
      // Games finished offline change the game list, the streak and the dashboard.
      onSent: () => void queryClient.invalidateQueries(),
    });
    link.current = current;
    current.connect();
    return () => {
      current.close();
      link.current = null;
    };
  }, [queryClient]);

  const derived = useMemo(
    () => (state.game ? deriveGame(state.game.startFen, state.moves, state.viewPly) : null),
    [state.game, state.moves, state.viewPly],
  );

  const actions = useMemo(() => {
    const send = (message: Parameters<GameLink['send']>[0]) => link.current?.send(message);
    return {
      start(settings: NewGameSettings | GameStart, coach?: CoachSettings): boolean {
        const start = 'type' in settings ? settings : toGameStart(settings, coach);
        if (!start) return false;
        const device = getDevice();
        link.current?.start({
          ...start,
          ...(device?.token && { token: device.token }),
          ...(device && { player: device.username }),
        });
        return true;
      },
      /** With `ask`, the server may hold the move back with a beginner coach warning. */
      move(uci: string, ask = false) {
        const { game, clocks, clocksAt, reason } = stateRef.current;
        if (!game) return;
        const at = performance.now();
        const clockMs = clocks
          ? Math.round(clockTime(clocks, clocksAt, game.color, at))
          : undefined;
        dispatch({ type: 'move', uci, at, ask });
        const said = link.current?.isLocal ? '' : reason.trim().slice(0, MOVE_REASON_MAX);
        send({ type: 'move', uci, clockMs, ...(ask && { ask }), ...(said && { reason: said }) });
      },
      setReason(text: string) {
        dispatch({ type: 'reason', text });
      },
      dismissWarning() {
        dispatch({ type: 'warning.dismiss' });
      },
      answerGuide(correct: boolean) {
        const { guide } = stateRef.current;
        if (!guide || guide.answered !== null) return;
        dispatch({ type: 'guide.answer', correct });
        send({ type: 'guide.answer', ply: guide.ply, kind: guide.question.kind, correct });
      },
      skipGuide() {
        dispatch({ type: 'guide.skip' });
      },
      endExplain() {
        dispatch({ type: 'explain.done' });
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
        if (link.current?.isLocal) return;
        const id = `q-${Date.now().toString(36)}`;
        dispatch({ type: 'ask', id, question });
        send({ type: 'coach.ask', id, question });
      },
      forget() {
        link.current?.forget();
      },
    };
  }, []);

  return { state, derived, actions };
}

export type EngineGame = ReturnType<typeof useEngineGame>;
