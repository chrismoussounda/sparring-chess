import { and, asc, eq, or } from 'drizzle-orm';
import type { Db } from '../client.js';
import { repertoireMoves } from '../schema/games.js';

type Color = 'white' | 'black';

export interface RepertoireMoveRow {
  position: string;
  uci: string;
  san: string;
  own: boolean;
}

export interface RepertoireChange {
  remove: { position: string; uci: string }[];
  add: RepertoireMoveRow[];
}

export interface RepertoireRepo {
  moves(playerId: string, color: Color): Promise<RepertoireMoveRow[]>;
  /** Removes, then adds, in one transaction; returns how many moves were new. */
  change(playerId: string, color: Color, change: RepertoireChange): Promise<number>;
}

export function repertoireRepo(db: Db): RepertoireRepo {
  return {
    moves: (playerId, color) =>
      db
        .select({
          position: repertoireMoves.position,
          uci: repertoireMoves.uci,
          san: repertoireMoves.san,
          own: repertoireMoves.own,
        })
        .from(repertoireMoves)
        .where(and(eq(repertoireMoves.playerId, playerId), eq(repertoireMoves.color, color)))
        .orderBy(asc(repertoireMoves.createdAt), asc(repertoireMoves.uci)),

    change: (playerId, color, { remove, add }) =>
      db.transaction(async (tx) => {
        const mine = and(eq(repertoireMoves.playerId, playerId), eq(repertoireMoves.color, color));
        for (let i = 0; i < remove.length; i += 500) {
          const keys = remove
            .slice(i, i + 500)
            .map((key) =>
              and(eq(repertoireMoves.position, key.position), eq(repertoireMoves.uci, key.uci)),
            );
          await tx.delete(repertoireMoves).where(and(mine, or(...keys)));
        }
        let added = 0;
        for (let i = 0; i < add.length; i += 500) {
          const inserted = await tx
            .insert(repertoireMoves)
            .values(add.slice(i, i + 500).map((move) => ({ ...move, playerId, color })))
            .onConflictDoNothing()
            .returning({ uci: repertoireMoves.uci });
          added += inserted.length;
        }
        return added;
      }),
  };
}
