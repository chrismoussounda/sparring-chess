import { pawnBitboards, phaseOf } from './structure.js';

export interface SimilarityInput {
  fen: string;
  ply: number;
  motifs?: readonly string[];
}

/** Weights of each difference; the pawn skeleton counts most, as it outlives piece moves. */
export const SIMILARITY_WEIGHTS = {
  pawnSquare: 1,
  pieceSquare: 0.5,
  materialPoint: 1,
  motifs: 2,
  phase: 3,
} as const;

const VALUES: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };

function popcount(bits: bigint): number {
  let count = 0;
  for (let b = bits; b > 0n; b &= b - 1n) count++;
  return count;
}

function pieces(fen: string): Set<string> {
  const found = new Set<string>();
  fen
    .split(' ')[0]!
    .split('/')
    .forEach((row, rank) => {
      let file = 0;
      for (const c of row) {
        if (/\d/.test(c)) file += Number(c);
        else {
          if (c.toLowerCase() !== 'p') found.add(`${c}${file}${rank}`);
          file++;
        }
      }
    });
  return found;
}

function material(fen: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of fen.split(' ')[0]!) if (/[qrbnpQRBNP]/.test(c)) counts[c] = (counts[c] ?? 0) + 1;
  return counts;
}

/**
 * How far apart two positions are by structure, not move order: pawn squares, piece squares,
 * material, phase and tactical motifs. 0 means the same position; transpositions score 0 too.
 */
export function positionDistance(a: SimilarityInput, b: SimilarityInput): number {
  const w = SIMILARITY_WEIGHTS;
  const pawnsA = pawnBitboards(a.fen);
  const pawnsB = pawnBitboards(b.fen);
  const pawnDiff = popcount(pawnsA.white ^ pawnsB.white) + popcount(pawnsA.black ^ pawnsB.black);

  const piecesA = pieces(a.fen);
  const piecesB = pieces(b.fen);
  const moved = [...piecesA].filter((p) => !piecesB.has(p)).length;
  const pieceDiff = Math.max(moved, [...piecesB].filter((p) => !piecesA.has(p)).length);

  const countA = material(a.fen);
  const countB = material(b.fen);
  let materialDiff = 0;
  for (const piece of 'qrbnpQRBNP') {
    materialDiff +=
      Math.abs((countA[piece] ?? 0) - (countB[piece] ?? 0)) * VALUES[piece.toLowerCase()]!;
  }

  const phaseDiff = phaseOf(a.fen, a.ply) === phaseOf(b.fen, b.ply) ? 0 : 1;

  let motifDiff = 0;
  if (a.motifs && b.motifs && (a.motifs.length > 0 || b.motifs.length > 0)) {
    const shared = a.motifs.filter((m) => b.motifs!.includes(m)).length;
    const union = new Set([...a.motifs, ...b.motifs]).size;
    motifDiff = 1 - shared / union;
  }

  return (
    w.pawnSquare * pawnDiff +
    w.pieceSquare * pieceDiff +
    w.materialPoint * materialDiff +
    w.motifs * motifDiff +
    w.phase * phaseDiff
  );
}
