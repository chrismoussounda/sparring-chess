import { pickLanguage, type Personality, type Side } from '@sparring/shared';
import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../players/api.js';
import { campApi } from './api.js';
import { branchMoves, movesAfter, retry, type CampStep } from './game.js';

export interface CampSetup {
  color: Side;
  opening: string | null;
  elo: number;
  personality: Personality;
}

export function useCamp(setup: CampSetup) {
  const { i18n } = useTranslation();
  const language = pickLanguage([i18n.language]);
  const [steps, setSteps] = useState<CampStep[]>([]);
  const [sent, setSent] = useState<string[] | null>(null);
  const { mutate, isPending, error, reset } = useMutation({ mutationFn: campApi.turn });
  const { color, opening, elo, personality } = setup;

  const send = useCallback(
    (moves: string[]) => {
      setSent(moves);
      mutate(
        { color, opening, elo, personality, moves, language },
        {
          onSuccess: (turn) => {
            setSteps((current) => [...current, { moves: movesAfter(turn, moves), turn }]);
            setSent(null);
          },
        },
      );
    },
    [mutate, color, opening, elo, personality, language],
  );

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    send([]);
  }, [send]);

  const current = steps.at(-1) ?? null;
  return {
    current,
    /** The moves on the board, the one being judged included. */
    moves: sent ?? current?.moves ?? [],
    pending: isPending,
    failed: error !== null,
    unauthorized: error instanceof ApiError && error.status === 401,
    canGoBack: (steps.length > 1 || sent !== null) && !isPending,
    play: (uci: string) => current && send([...current.moves, uci]),
    branch: (uci: string) => current && send(branchMoves(current, uci)),
    back: () => {
      // A turn that failed leaves its move on the board: going back drops it too.
      if (sent) {
        setSent(null);
        reset();
        return;
      }
      setSteps(retry);
    },
    resend: () => sent && send(sent),
  };
}
