import { describe, expect, it } from 'vitest';
import type { Db } from '../client.js';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { repertoireRepo } from './repertoire.js';

async function player(db: Db, handle: string) {
  const [row] = await db
    .insert(players)
    .values({ handle, displayName: handle, origin: 'sparring' })
    .returning({ id: players.id });
  return row!.id;
}

const fix = (position: string, habit: string, fixMove: string) => ({
  position,
  line: ['e2e4'],
  habit: { uci: habit, san: habit },
  fix: { uci: fixMove, san: fixMove },
});

describe.skipIf(!testDatabaseUrl)('repertoireRepo fixes', () => {
  it("keeps a position's first fix and reads only the player's colour", () =>
    withRollback(async (db) => {
      const repo = repertoireRepo(db);
      const id = await player(db, 'fixes-test-a');
      const other = await player(db, 'fixes-test-b');

      expect(await repo.addFixes(id, 'white', [fix('p1', 'a', 'b'), fix('p2', 'c', 'd')])).toBe(2);
      expect(await repo.addFixes(id, 'white', [fix('p1', 'x', 'y'), fix('p3', 'e', 'f')])).toBe(1);
      await repo.addFixes(id, 'black', [fix('p1', 'g', 'h')]);
      await repo.addFixes(other, 'white', [fix('p9', 'i', 'j')]);
      expect(await repo.addFixes(id, 'white', [])).toBe(0);

      const rows = await repo.fixes(id, 'white');
      expect(rows.map((r) => r.position).sort()).toEqual(['p1', 'p2', 'p3']);
      expect(rows.find((r) => r.position === 'p1')).toMatchObject({
        line: ['e2e4'],
        habit: { uci: 'a', san: 'a' },
        fix: { uci: 'b', san: 'b' },
        card: null,
      });
      expect(rows[0]!.createdAt).toBeInstanceOf(Date);

      expect(await repo.reviewFix(id, 'white', 'p2', { due: 'x' })).toBe(true);
      expect(await repo.reviewFix(id, 'white', 'nowhere', { due: 'x' })).toBe(false);
      expect((await repo.fixes(id, 'white')).find((r) => r.position === 'p2')!.card).toEqual({
        due: 'x',
      });
      expect((await repo.fixes(id, 'black'))[0]!.card).toBeNull();
    }));
});
