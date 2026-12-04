import type { GameOver, PlayedMove, RepertoireColor } from '@sparring/shared';
import { useEffect, useRef } from 'react';
import { gameEndSound, playSound, preloadSounds, soundForSan } from '../sound.js';

/** Lets the last move's sound be heard before the result's. */
const END_DELAY_MS = 350;

/** Plays a sound for each new move and at the start and end of a game, not for a restored game. */
export function useGameSounds(
  gameId: string | undefined,
  moves: readonly PlayedMove[],
  over: GameOver | null,
  color: RepertoireColor | undefined,
) {
  const seen = useRef<{ gameId?: string; plies: number; over: boolean }>({ plies: 0, over: false });

  useEffect(preloadSounds, []);

  useEffect(() => {
    const previous = seen.current;
    seen.current = { gameId, plies: moves.length, over: !!over };
    if (!gameId) return;
    if (previous.gameId !== gameId) {
      if (moves.length === 0 || previous.gameId) playSound('notify');
      return;
    }
    const last = moves.at(-1);
    if (moves.length > previous.plies && last) playSound(soundForSan(last.san));
    if (over && !previous.over && color) {
      const end = gameEndSound(over.result, color);
      setTimeout(() => playSound(end), END_DELAY_MS);
    }
  }, [gameId, moves, over, color]);
}
