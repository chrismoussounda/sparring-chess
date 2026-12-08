import { sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { guidedQuestions } from '../schema/guide.js';

export type GuidedKind = (typeof guidedQuestions.kind.enumValues)[number];

export interface GuideRepo {
  record(playerId: string, kind: GuidedKind, correct: boolean): Promise<void>;
  /** Kinds whose last `streak` answers were all right. */
  mastered(playerId: string, streak: number): Promise<GuidedKind[]>;
}

export function guideRepo(db: Db): GuideRepo {
  return {
    async record(playerId, kind, correct) {
      // clock_timestamp, not now(): answers recorded in one transaction must keep their order.
      await db
        .insert(guidedQuestions)
        .values({ playerId, kind, correct, at: sql`clock_timestamp()` });
    },
    async mastered(playerId, streak) {
      const rows = await db.execute<{ kind: GuidedKind }>(sql`
        select kind from (
          select kind, correct,
            row_number() over (partition by kind order by at desc) as n
          from guided_questions where player_id = ${playerId}
        ) last
        where n <= ${streak}
        group by kind
        having count(*) = ${streak} and bool_and(correct)`);
      return rows.map((r) => r.kind);
    },
  };
}
