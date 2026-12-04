import { z } from 'zod';
import { isValidFen } from './chess/game.js';
import { pieceCount, TABLEBASE_MAX_PIECES } from './tablebase.js';

export const tablebaseQuerySchema = z.object({
  fen: z
    .string()
    .refine(isValidFen, 'invalid FEN')
    .refine((fen) => pieceCount(fen) <= TABLEBASE_MAX_PIECES, 'too many pieces'),
});
