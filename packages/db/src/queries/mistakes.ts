import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { analyses, games, mistakeContexts, mistakes } from '../schema/games.js';
import { playerProfiles } from '../schema/players.js';

export interface MistakeDraft {
  ply: number;
  fen: string;
  played: string;
  best: string;
  bestLine: string[];
  classification: string;
  drop: number;
  missedMotifs: string[];
  allowedMotifs: string[];
  phase: 'opening' | 'middlegame' | 'endgame';
  timeTrouble: boolean;
  puzzle?: unknown;
  context: {
    openingMoves: string[];
    whitePawns: string;
    blackPawns: string;
    materialSig: string;
    phase: string;
    motifTags: string[];
    familyId: string;
  };
}

export interface ProfileGame {
  id: string;
  result: string;
  myColor: 'white' | 'black';
  timeClass: string | null;
  openingEco: string | null;
  openingName: string | null;
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
  playedAt: Date;
}

export interface ProfileMistake {
  gameId: string;
  status: string;
  classification: string;
  drop: number;
  phase: string;
  timeTrouble: boolean;
  missedMotifs: string[];
  allowedMotifs: string[];
  familyId: string;
}

export interface ProfileNote {
  gameId: string;
  position: string;
}

export interface MistakeStore {
  saveMistakes(playerId: string, gameId: string, drafts: MistakeDraft[]): Promise<void>;
  profileInputs(
    playerId: string,
  ): Promise<{ games: ProfileGame[]; mistakes: ProfileMistake[]; notes: ProfileNote[] }>;
  saveProfile(playerId: string, data: unknown): Promise<void>;
}

export function mistakeStore(db: Db): MistakeStore {
  return {
    async saveMistakes(playerId, gameId, drafts) {
      await db.transaction(async (tx) => {
        await tx.delete(mistakes).where(eq(mistakes.gameId, gameId));
        if (drafts.length === 0) return;
        const families = [...new Set(drafts.map((d) => d.context.familyId))];
        const seenRows = await tx
          .select({ familyId: mistakeContexts.familyId, n: sql<number>`count(*)::int` })
          .from(mistakeContexts)
          .innerJoin(mistakes, eq(mistakes.id, mistakeContexts.mistakeId))
          .where(and(eq(mistakes.playerId, playerId), inArray(mistakeContexts.familyId, families)))
          .groupBy(mistakeContexts.familyId);
        const seen = new Map(seenRows.map((r) => [r.familyId, r.n]));

        for (const { context, ...draft } of drafts) {
          const [row] = await tx
            .insert(mistakes)
            .values({ ...draft, playerId, gameId })
            .returning({ id: mistakes.id });
          const before = seen.get(context.familyId) ?? 0;
          seen.set(context.familyId, before + 1);
          await tx.insert(mistakeContexts).values({
            ...context,
            mistakeId: row!.id,
            status: before > 0 ? 'repeated' : 'new',
            timesSeen: before + 1,
          });
        }
      });
    },
    async profileInputs(playerId) {
      const gameRows = await db
        .select({
          id: games.id,
          result: games.result,
          myColor: games.myColor,
          timeClass: games.timeClass,
          openingEco: games.openingEco,
          openingName: games.openingName,
          whiteAccuracy: games.whiteAccuracy,
          blackAccuracy: games.blackAccuracy,
          playedAt: games.playedAt,
        })
        .from(games)
        .where(and(eq(games.playerId, playerId), eq(games.analysisStatus, 'done')))
        .orderBy(desc(games.playedAt));
      const mistakeRows = await db
        .select({
          gameId: mistakes.gameId,
          classification: mistakes.classification,
          drop: mistakes.drop,
          phase: mistakes.phase,
          timeTrouble: mistakes.timeTrouble,
          missedMotifs: mistakes.missedMotifs,
          allowedMotifs: mistakes.allowedMotifs,
          familyId: mistakeContexts.familyId,
          status: mistakeContexts.status,
        })
        .from(mistakes)
        .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
        .where(eq(mistakes.playerId, playerId));
      const notes = await db
        .select({ gameId: analyses.gameId, position: sql<string>`${analyses.note}->>'position'` })
        .from(analyses)
        .innerJoin(games, eq(games.id, analyses.gameId))
        .where(
          and(
            eq(games.playerId, playerId),
            eq(games.analysisStatus, 'done'),
            isNotNull(analyses.note),
            sql`(split_part(${analyses.fen}, ' ', 2) = 'w') = (${games.myColor} = 'white')`,
          ),
        );
      return { games: gameRows, mistakes: mistakeRows, notes };
    },
    async saveProfile(playerId, data) {
      await db
        .insert(playerProfiles)
        .values({ playerId, data })
        .onConflictDoUpdate({
          target: playerProfiles.playerId,
          set: { data, updatedAt: sql`now()` },
        });
    },
  };
}
