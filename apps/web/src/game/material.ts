import type { Side } from '@sparring/shared';

export type MaterialPiece = 'q' | 'r' | 'b' | 'n' | 'p';

const ORDER: readonly MaterialPiece[] = ['q', 'r', 'b', 'n', 'p'];
const VALUE: Record<MaterialPiece, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };

export interface SideMaterial {
  /** Pieces this side has more of than the other, strongest first. */
  extra: MaterialPiece[];
  /** Points ahead (0 for the side that is behind or level). */
  lead: number;
}

/** What each side is up, piece by piece and in points, as chess apps show beside the names. */
export function materialDiff(fen: string): Record<Side, SideMaterial> {
  const count = {
    white: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    black: { q: 0, r: 0, b: 0, n: 0, p: 0 },
  };
  for (const ch of fen.split(' ')[0] ?? '') {
    const piece = ch.toLowerCase() as MaterialPiece;
    if (!(piece in VALUE)) continue;
    count[ch === piece ? 'black' : 'white'][piece]++;
  }
  const extra = (side: Side, other: Side) =>
    ORDER.flatMap((p) =>
      Array<MaterialPiece>(Math.max(0, count[side][p] - count[other][p])).fill(p),
    );
  const points = (side: Side) => ORDER.reduce((sum, p) => sum + count[side][p] * VALUE[p], 0);
  const diff = points('white') - points('black');
  return {
    white: { extra: extra('white', 'black'), lead: Math.max(0, diff) },
    black: { extra: extra('black', 'white'), lead: Math.max(0, -diff) },
  };
}
