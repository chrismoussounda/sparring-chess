import type { OpeningRow } from '@sparring/db';
import { openingOf, parsePgn } from '@sparring/shared';

/** The games whose name or ECO changes once named from their moves. */
export function renamedOpenings(rows: OpeningRow[]): OpeningRow[] {
  return rows.flatMap((row) => {
    const parsed = parsePgn(row.pgn);
    const opening = parsed && openingOf(parsed.startFen, parsed.moves);
    if (!opening || (opening.name === row.openingName && opening.eco === row.openingEco)) return [];
    return [{ ...row, openingEco: opening.eco, openingName: opening.name }];
  });
}
