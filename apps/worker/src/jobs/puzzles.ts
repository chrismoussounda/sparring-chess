import { buildPuzzle } from '@sparring/coach';
import type { MistakeDraft } from '@sparring/db';
import type { GameAnalysis, LinesProvider } from './analyse.js';

export async function withPuzzles(
  drafts: MistakeDraft[],
  analysis: GameAnalysis,
  provider: LinesProvider,
): Promise<MistakeDraft[]> {
  const plies = new Map(analysis.plies.map((p) => [p.ply, p]));
  return Promise.all(
    drafts.map(async (draft) => {
      const ply = plies.get(draft.ply);
      if (!ply) return draft;
      const puzzle = await buildPuzzle(draft.fen, draft.played, ply.linesBefore, (fen) =>
        provider.lines(fen),
      );
      return puzzle ? { ...draft, puzzle } : draft;
    }),
  );
}
