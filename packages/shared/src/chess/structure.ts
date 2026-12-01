export const PHASES = ['opening', 'middlegame', 'endgame'] as const;
export type Phase = (typeof PHASES)[number];

function board(fen: string): string[] {
  const rows = fen.split(' ')[0]!.split('/');
  return rows.map((row) => row.replace(/\d/g, (n) => '.'.repeat(Number(n))));
}

/** Square index a1 = 0 … h8 = 63, as in python-chess. */
function squares(fen: string, piece: string): number[] {
  const found: number[] = [];
  board(fen).forEach((row, r) => {
    [...row].forEach((p, file) => {
      if (p === piece) found.push((7 - r) * 8 + file);
    });
  });
  return found;
}

export function pawnBitboards(fen: string): { white: bigint; black: bigint } {
  const bits = (piece: string) =>
    squares(fen, piece).reduce((acc, sq) => acc | (1n << BigInt(sq)), 0n);
  return { white: bits('P'), black: bits('p') };
}

/** Pieces of each side, strongest first, e.g. "QRRBNPPPPP-QRBBNPPPPPP". */
export function materialSignature(fen: string): string {
  const placement = fen.split(' ')[0]!;
  const side = (pieces: string) =>
    [...pieces].map((p) => p.repeat([...placement].filter((c) => c === p).length)).join('');
  return `${side('QRBNP')}-${side('qrbnp').toUpperCase()}`;
}

/** Simplified Lichess divider: material and back-rank development decide the phase. */
export function phaseOf(fen: string, ply: number): Phase {
  const placement = fen.split(' ')[0]!;
  const majorsAndMinors = [...placement].filter((c) => 'QRBNqrbn'.includes(c)).length;
  if (majorsAndMinors <= 6) return 'endgame';
  const rows = board(fen);
  const backRank = (row: string, pieces: string) =>
    [...row].filter((c) => pieces.includes(c)).length;
  const sparse = backRank(rows[7]!, 'QRBNK') < 4 || backRank(rows[0]!, 'qrbnk') < 4;
  return ply <= 20 && majorsAndMinors > 10 && !sparse ? 'opening' : 'middlegame';
}

/** Files that still hold a pawn, per side: a coarse pawn skeleton for grouping positions. */
export function pawnFiles(fen: string): string {
  const files = (piece: string) =>
    [...new Set(squares(fen, piece).map((sq) => 'abcdefgh'[sq % 8]))].sort().join('');
  return `${files('P') || '-'}/${files('p') || '-'}`;
}
