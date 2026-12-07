import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';

export const circle = (square: string, brush: string): DrawShape => ({
  orig: square as Key,
  brush,
});

export const arrow = (uci: string, brush: string): DrawShape => ({
  orig: uci.slice(0, 2) as Key,
  dest: uci.slice(2, 4) as Key,
  brush,
});
