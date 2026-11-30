import type { GameOver, PlayedMove } from '@sparring/shared';
import { useEffect, useRef } from 'react';
import { playSound } from '../sound.js';

/** Plays a sound for each new move and at the start and end of a game, not for a restored game. */
export function useGameSounds(
  gameId: string | undefined,
  moves: readonly PlayedMove[],
  over: GameOver | null,
) {
  const seen = useRef<{ gameId?: string; plies: number; over: boolean }>({ plies: 0, over: false });

  useEffect(() => {
    const previous = seen.current;
    seen.current = { gameId, plies: moves.length, over: !!over };
    if (!gameId) return;
    if (previous.gameId !== gameId) {
      if (moves.length === 0 || previous.gameId) playSound('notify');
      return;
    }
    if (moves.length > previous.plies) {
      playSound(moves.at(-1)?.san.includes('x') ? 'capture' : 'move');
    }
    if (over && !previous.over) playSound('notify');
  }, [gameId, moves, over]);
}
