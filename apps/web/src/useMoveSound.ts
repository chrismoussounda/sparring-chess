import { useEffect, useRef } from 'react';
import { moveBetween, playSound, soundForSan } from './sound.js';

/** Plays the move's sound when the board goes one legal move forward; silent otherwise. */
export function useMoveSound(fen: string) {
  const previous = useRef(fen);
  useEffect(() => {
    const before = previous.current;
    previous.current = fen;
    if (before === fen) return;
    const san = moveBetween(before, fen);
    if (san) playSound(soundForSan(san));
  }, [fen]);
}
