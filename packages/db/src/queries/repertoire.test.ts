import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Db } from '../client.js';
import { puzzleAttempts } from '../schema/games.js';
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
  it("keeps a position's fix, dropped or not, until its habit changes and reads only the player's colour", () =>
    withRollback(async (db) => {
      const repo = repertoireRepo(db);
      const id = await player(db, 'fixes-test-a');
      const other = await player(db, 'fixes-test-b');

      expect(
        await repo.addFixes(id, 'white', [fix('p1', 'a', 'b'), fix('p2', 'c', 'd')]),
      ).toHaveLength(2);
      expect(await repo.addFixes(id, 'white', [fix('p1', 'a', 'y'), fix('p3', 'e', 'f')])).toEqual([
        'p3',
      ]);
      await repo.addFixes(id, 'black', [fix('p1', 'g', 'h')]);
      await repo.addFixes(other, 'white', [fix('p9', 'i', 'j')]);
      expect(await repo.addFixes(id, 'white', [])).toEqual([]);

      const rows = await repo.fixes(id, 'white');
      expect(rows.map((r) => r.position).sort()).toEqual(['p1', 'p2', 'p3']);
      expect(rows.find((r) => r.position === 'p1')).toMatchObject({
        line: ['e2e4'],
        habit: { uci: 'a', san: 'a' },
        fix: { uci: 'b', san: 'b' },
        card: null,
      });
      expect(rows[0]!.createdAt).toBeInstanceOf(Date);

      const answer = { uci: 'd', card: { due: 'x' }, success: true, hints: 0, timeMs: 900 };
      expect(await repo.reviewFix(id, 'white', { ...answer, position: 'p2' })).toBe(true);
      expect(await repo.reviewFix(id, 'white', { ...answer, position: 'nowhere' })).toBe(false);
      const attempts = await db
        .select({ source: puzzleAttempts.source, puzzleId: puzzleAttempts.puzzleId })
        .from(puzzleAttempts)
        .where(eq(puzzleAttempts.playerId, id));
      expect(attempts).toEqual([{ source: 'opening', puzzleId: 'white|p2|d' }]);
      expect((await repo.fixes(id, 'white')).find((r) => r.position === 'p2')!.card).toEqual({
        due: 'x',
      });
      expect((await repo.fixes(id, 'black'))[0]!.card).toBeNull();

      expect(await repo.addFixes(id, 'white', [fix('p2', 'z', 'w')])).toEqual(['p2']);
      expect((await repo.fixes(id, 'white')).find((r) => r.position === 'p2')).toMatchObject({
        habit: { uci: 'z', san: 'z' },
        fix: { uci: 'w', san: 'w' },
        card: null,
      });

      expect(await repo.removeFix(id, 'white', 'p2')).toBe(true);
      expect(await repo.removeFix(id, 'white', 'p2')).toBe(false);
      expect((await repo.fixes(id, 'white')).map((r) => r.position).sort()).toEqual(['p1', 'p3']);
      expect(await repo.fixes(id, 'black')).toHaveLength(1);
      expect(await repo.reviewFix(id, 'white', { ...answer, position: 'p2' })).toBe(false);

      expect(await repo.addFixes(id, 'white', [fix('p2', 'z', 'w')])).toEqual([]);
      expect((await repo.fixes(id, 'white')).map((r) => r.position).sort()).toEqual(['p1', 'p3']);
      expect(await repo.addFixes(id, 'white', [fix('p2', 'q', 'r')])).toEqual(['p2']);
      expect((await repo.fixes(id, 'white')).find((r) => r.position === 'p2')).toMatchObject({
        habit: { uci: 'q', san: 'q' },
        card: null,
      });
    }));
});

describe.skipIf(!testDatabaseUrl)('repertoireRepo removed moves', () => {
  it('remembers a deleted move per colour, which a fill leaves out and an add forgets', () =>
    withRollback(async (db) => {
      const repo = repertoireRepo(db);
      const id = await player(db, 'removed-test-a');
      const e4 = { position: 'p1', uci: 'e2e4', san: 'e4', own: true };
      const d4 = { position: 'p2', uci: 'd2d4', san: 'd4', own: true };

      await repo.change(id, 'white', { remove: [], add: [e4, d4] });
      await repo.change(id, 'white', { remove: [e4, d4], add: [], deleted: [e4, d4] });
      await repo.change(id, 'white', { remove: [e4], add: [], deleted: [e4] });
      await repo.change(id, 'black', { remove: [], add: [], deleted: [e4] });
      expect(await repo.removedMoves(id, 'white')).toHaveLength(2);

      expect(await repo.change(id, 'white', { remove: [], add: [e4], fill: true })).toBe(0);
      expect(await repo.moves(id, 'white')).toEqual([]);
      expect(await repo.removedMoves(id, 'white')).toHaveLength(2);

      expect(await repo.change(id, 'white', { remove: [], add: [e4] })).toBe(1);
      expect(await repo.removedMoves(id, 'white')).toEqual([{ position: 'p2', uci: 'd2d4' }]);
      expect(await repo.removedMoves(id, 'black')).toEqual([{ position: 'p1', uci: 'e2e4' }]);
    }));
});
