import { Chess } from 'chess.js';
import { useEffect, useRef } from 'react';
import { playSound, soundForSan } from '../sound.js';

/** The one legal move from `before` to `after`, or null (a jump, a takeback, a new position). */
export function moveBetween(before: string, after: string): string | null {
  const target = after.split(' ')[0];
  try {
    const chess = new Chess(before);
    for (const move of chess.moves({ verbose: true }))
      if (move.after.split(' ')[0] === target) return move.san;
  } catch {
    // Not a position chess.js accepts: no sound.
  }
  return null;
}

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
