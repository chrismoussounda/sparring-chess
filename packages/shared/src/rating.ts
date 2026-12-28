import type { TimeClass } from './games/record.js';

// ChessGoals rating comparison, July 2026 (chessgoals.com/rating-comparison): active players with
// accounts on both sites, keyed on the chess.com blitz rating.
// Columns: chess.com blitz, chess.com bullet, chess.com rapid, Lichess blitz, bullet, rapid.
const TABLE: readonly (readonly [number, number, number, number, number, number])[] = [
  [500, 550, 815, 1090, 1060, 1290],
  [600, 615, 905, 1160, 1120, 1360],
  [700, 685, 995, 1225, 1180, 1425],
  [800, 760, 1085, 1290, 1240, 1490],
  [900, 840, 1170, 1360, 1305, 1555],
  [1000, 920, 1255, 1425, 1375, 1615],
  [1100, 1010, 1340, 1490, 1445, 1680],
  [1200, 1100, 1420, 1555, 1515, 1740],
  [1300, 1195, 1500, 1620, 1585, 1795],
  [1400, 1290, 1580, 1685, 1660, 1850],
  [1500, 1385, 1655, 1755, 1735, 1905],
  [1600, 1485, 1730, 1820, 1815, 1960],
  [1700, 1590, 1800, 1885, 1890, 2015],
  [1800, 1690, 1870, 1950, 1970, 2065],
  [1900, 1795, 1935, 2015, 2050, 2115],
  [2000, 1900, 1995, 2080, 2135, 2165],
  [2100, 2005, 2055, 2145, 2215, 2215],
  [2200, 2110, 2110, 2210, 2300, 2260],
  [2300, 2215, 2165, 2275, 2380, 2310],
  [2400, 2320, 2215, 2340, 2465, 2355],
  [2500, 2425, 2260, 2410, 2550, 2400],
  [2600, 2530, 2300, 2475, 2635, 2445],
  [2700, 2630, 2340, 2540, 2715, 2490],
  [2800, 2725, 2375, 2610, 2800, 2530],
  [2900, 2825, 2405, 2675, 2885, 2575],
  [3000, 2915, 2430, 2745, 2970, 2615],
];

/** Piecewise-linear lookup from column `from` to column `to`, extended past both ends. */
function lookup(value: number, from: number, to: number): number {
  let i = 0;
  while (i < TABLE.length - 2 && value > TABLE[i + 1]![from]!) i++;
  const a = TABLE[i]!;
  const b = TABLE[i + 1]!;
  return a[to]! + ((value - a[from]!) * (b[to]! - a[to]!)) / (b[from]! - a[from]!);
}

/**
 * The Lichess rating of a chess.com player, in the matching Lichess time class (Maia is trained
 * on Lichess ratings). Daily, classical and unknown time classes are read as rapid.
 */
export function toLichess(rating: number, timeClass: TimeClass | null): number {
  const [from, to] = timeClass === 'blitz' ? [0, 3] : timeClass === 'bullet' ? [1, 4] : [2, 5];
  return Math.round(lookup(rating, from, to));
}

export const toChesscomRapid = (rating: number) => Math.round(lookup(rating, 5, 2));
