import { CAMP_MAX_TIME_MS, CAMP_RESIGN_MOVES, type CampGameStage } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDevice } from '../players/device.js';
import { campApi } from './api.js';
import type { CampPlace } from './game.js';
import { dropGamePlace, gamePlace, keepGamePlace } from './gamePlace.js';
import { PROGRAMS_KEY } from './usePrograms.js';

export function useProgramGame(id: string, stage: CampGameStage) {
  const owner = useDevice()?.username ?? '';
  const queryClient = useQueryClient();
  const [round, setRound] = useState(0);
  const [moves, setMoves] = useState<string[]>([]);
  const startedAt = useRef(0);
  const query = useQuery({
    queryKey: ['camp', 'program-game', owner, id, stage],
    queryFn: () => campApi.game(id, stage),
    staleTime: 'static',
    gcTime: 0,
  });
  const game = query.data ?? null;
  const from = useMemo(
    () => (game ? { round, place: gamePlace(owner, id, stage, game.moves) } : null),
    [owner, id, stage, game, round],
  );
  useEffect(() => {
    startedAt.current = Date.now();
  }, [from]);

  const end = useMutation({
    mutationFn: ({ played, resigned }: { played: string[]; resigned: boolean }) =>
      campApi.endGame(id, {
        stage,
        key: game!.key,
        moves: played,
        resigned,
        timeMs: Math.min(Date.now() - startedAt.current, CAMP_MAX_TIME_MS),
      }),
    onSuccess: () => {
      dropGamePlace(owner, id, stage);
      void queryClient.invalidateQueries({ queryKey: PROGRAMS_KEY });
    },
  });
  const { mutate: send, reset } = end;
  /** A turn still under way when the player gives up must not bring the game back. */
  const ended = useRef(false);
  const onTurn = useCallback(
    (place: CampPlace, over: boolean) => {
      if (ended.current) return;
      setMoves(place.moves);
      keepGamePlace(owner, id, stage, place);
      if (!over) return;
      ended.current = true;
      send({ played: place.moves, resigned: false });
    },
    [owner, id, stage, send],
  );

  const restart = () => {
    dropGamePlace(owner, id, stage);
    ended.current = false;
    reset();
    setMoves([]);
    setRound((n) => n + 1);
  };
  const own = game ? Math.floor((moves.length - game.moves.length) / 2) : 0;
  return {
    game,
    from,
    loading: query.isPending || query.isRefetching,
    loadFailed: query.isError,
    reload: () => void query.refetch(),
    onTurn,
    idle: end.isIdle,
    canResign: end.isIdle && own >= (stage === 'play' ? CAMP_RESIGN_MOVES : 1),
    resign: () => {
      ended.current = true;
      send({ played: moves, resigned: true });
    },
    saving: end.isPending,
    saveFailed: end.isError,
    saveAgain: () => end.variables && send(end.variables),
    result: end.data ?? null,
    again: restart,
    next: () => void query.refetch().then(restart),
  };
}
