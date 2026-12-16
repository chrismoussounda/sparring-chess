import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { analyses, games, mistakeContexts, mistakes, revengeEncounters } from '../schema/games.js';

export interface RevengeTargetRow {
  mistakeId: string;
  gameId: string;
  ply: number;
  fen: string;
  played: string;
  best: string;
  bestLine: string[];
  drop: number;
  missedMotifs: string[];
  allowedMotifs: string[];
  phase: string;
  openingMoves: string[];
  motifTags: string[];
  familyId: string;
  status: 'new' | 'repeated' | 'improving' | 'fixed';
  timesSeen: number;
  timesFixed: number;
  card: unknown;
  nextDueAt: Date | null;
  myColor: 'white' | 'black';
  white: string;
  black: string;
  playedAt: Date;
  pgn: string;
  timeControl: string | null;
  /** The player's win chance before the mistake, 0-100; null when the game has no analysis there. */
  winBefore: number | null;
}

export interface RevengeEncounter {
  playerId: string;
  mistakeId: string;
  sessionId: string;
  ply: number;
  fen: string;
  outcome: 'fixed' | 'repeated';
  played: string;
  helped: boolean;
}

export interface RevengeUpdate {
  status: RevengeTargetRow['status'];
  timesFixed: number;
  card: unknown;
  nextDueAt: Date;
}

export interface RevengeRepo {
  /** Mistakes a revenge game can aim at, due and often repeated ones first. */
  candidates(playerId: string, limit: number): Promise<RevengeTargetRow[]>;
  target(playerId: string, mistakeId: string): Promise<RevengeTargetRow | null>;
  statusCounts(playerId: string): Promise<Record<RevengeTargetRow['status'], number>>;
  /** Saves the encounter and moves the mistake on; false when this game already counted it. */
  recordEncounter(encounter: RevengeEncounter, update: RevengeUpdate): Promise<boolean>;
  /** Newest first. */
  encounters(
    playerId: string,
    mistakeId: string,
  ): Promise<{ outcome: 'fixed' | 'repeated'; played: string; at: Date }[]>;
}

const targetColumns = {
  mistakeId: mistakes.id,
  gameId: mistakes.gameId,
  ply: mistakes.ply,
  fen: mistakes.fen,
  played: mistakes.played,
  best: mistakes.best,
  bestLine: mistakes.bestLine,
  drop: mistakes.drop,
  missedMotifs: mistakes.missedMotifs,
  allowedMotifs: mistakes.allowedMotifs,
  phase: mistakes.phase,
  openingMoves: mistakeContexts.openingMoves,
  motifTags: mistakeContexts.motifTags,
  familyId: mistakeContexts.familyId,
  status: mistakeContexts.status,
  timesSeen: mistakeContexts.timesSeen,
  timesFixed: mistakeContexts.timesFixed,
  card: mistakeContexts.card,
  nextDueAt: mistakeContexts.nextDueAt,
  myColor: games.myColor,
  white: games.white,
  black: games.black,
  playedAt: games.playedAt,
  pgn: games.pgn,
  timeControl: games.timeControl,
  winBefore: analyses.winBefore,
};

export function revengeRepo(db: Db): RevengeRepo {
  const targets = () =>
    db
      .select(targetColumns)
      .from(mistakes)
      .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
      .innerJoin(games, eq(games.id, mistakes.gameId))
      .leftJoin(
        analyses,
        and(eq(analyses.gameId, mistakes.gameId), eq(analyses.ply, mistakes.ply)),
      );
  // A puzzle marked skip means the game move was as good as the best: nothing to take revenge on.
  const worthIt = sql`coalesce((${mistakes.puzzle} ->> 'skip')::boolean, false) = false`;

  const open = (playerId: string) =>
    and(eq(mistakes.playerId, playerId), ne(mistakeContexts.status, 'fixed'), worthIt);
  const dueFirst = [sql`${mistakeContexts.nextDueAt} asc nulls first`, desc(games.playedAt)];

  return {
    // One mistake per kind: mistakes of a kind share their count, so a list of them repeats it.
    candidates: (playerId, limit) => {
      const firstOfKind = db
        .selectDistinctOn([mistakeContexts.familyId], { id: mistakes.id })
        .from(mistakes)
        .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
        .innerJoin(games, eq(games.id, mistakes.gameId))
        .where(open(playerId))
        .orderBy(mistakeContexts.familyId, ...dueFirst);
      return targets()
        .where(inArray(mistakes.id, firstOfKind))
        .orderBy(dueFirst[0]!, desc(mistakeContexts.timesSeen), dueFirst[1]!)
        .limit(limit);
    },
    target: async (playerId, mistakeId) => {
      const [row] = await targets().where(
        and(eq(mistakes.playerId, playerId), eq(mistakes.id, mistakeId)),
      );
      return row ?? null;
    },
    statusCounts: async (playerId) => {
      const rows = await db
        .select({ status: mistakeContexts.status, count: sql<number>`count(*)::int` })
        .from(mistakes)
        .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
        .where(and(eq(mistakes.playerId, playerId), worthIt))
        .groupBy(mistakeContexts.status);
      const counts = { new: 0, repeated: 0, improving: 0, fixed: 0 };
      for (const row of rows) counts[row.status] = row.count;
      return counts;
    },
    recordEncounter: (encounter, update) =>
      db.transaction(async (tx) => {
        const inserted = await tx
          .insert(revengeEncounters)
          .values(encounter)
          .onConflictDoNothing()
          .returning({ id: revengeEncounters.id });
        if (inserted.length === 0) return false;
        await tx
          .update(mistakeContexts)
          .set(update)
          .where(eq(mistakeContexts.mistakeId, encounter.mistakeId));
        return true;
      }),
    encounters: (playerId, mistakeId) =>
      db
        .select({
          outcome: revengeEncounters.outcome,
          played: revengeEncounters.played,
          at: revengeEncounters.at,
        })
        .from(revengeEncounters)
        .where(
          and(eq(revengeEncounters.playerId, playerId), eq(revengeEncounters.mistakeId, mistakeId)),
        )
        .orderBy(desc(revengeEncounters.at)),
  };
}
