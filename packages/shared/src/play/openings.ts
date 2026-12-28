export interface Opening {
  id: string;
  eco: string;
  moves: readonly string[];
  /** How many of the moves name the opening, when the others are only its usual course. */
  named?: number;
}

export const OPENINGS: readonly Opening[] = [
  { id: 'italian', eco: 'C50', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'], named: 5 },
  { id: 'ruy-lopez', eco: 'C60', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'] },
  { id: 'scotch', eco: 'C45', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4', 'e5d4', 'f3d4'] },
  { id: 'petrov', eco: 'C42', moves: ['e2e4', 'e7e5', 'g1f3', 'g8f6'] },
  { id: 'vienna', eco: 'C25', moves: ['e2e4', 'e7e5', 'b1c3'] },
  { id: 'kings-gambit', eco: 'C30', moves: ['e2e4', 'e7e5', 'f2f4'] },
  { id: 'sicilian', eco: 'B20', moves: ['e2e4', 'c7c5'] },
  { id: 'french', eco: 'C00', moves: ['e2e4', 'e7e6', 'd2d4', 'd7d5'] },
  { id: 'caro-kann', eco: 'B12', moves: ['e2e4', 'c7c6', 'd2d4', 'd7d5'] },
  { id: 'scandinavian', eco: 'B01', moves: ['e2e4', 'd7d5'] },
  { id: 'pirc', eco: 'B07', moves: ['e2e4', 'd7d6', 'd2d4', 'g8f6'] },
  { id: 'queens-gambit', eco: 'D06', moves: ['d2d4', 'd7d5', 'c2c4'] },
  { id: 'queens-gambit-declined', eco: 'D30', moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6'] },
  { id: 'queens-gambit-accepted', eco: 'D20', moves: ['d2d4', 'd7d5', 'c2c4', 'd5c4'] },
  { id: 'london', eco: 'D02', moves: ['d2d4', 'd7d5', 'g1f3', 'g8f6', 'c1f4'] },
  { id: 'kings-indian', eco: 'E60', moves: ['d2d4', 'g8f6', 'c2c4', 'g7g6'] },
  { id: 'dutch', eco: 'A80', moves: ['d2d4', 'f7f5'] },
  { id: 'english', eco: 'A10', moves: ['c2c4'] },
];

/** The moves a game must have played to be in this opening. */
export const openingRoot = ({ moves, named }: Opening) => moves.slice(0, named);

export const openingById = (id: string) => OPENINGS.find((o) => o.id === id);
