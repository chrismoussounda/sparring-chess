import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { games } from '../schema/games.js';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { gameRepo } from './games.js';

describe.skipIf(!testDatabaseUrl)('gameRepo.replaceGame', () => {
  const game = (playerId: string, pgn: string) => ({
    playerId,
    source: 'app' as const,
    externalId: '6d1f4b8e-2a3c-4e5f-8a9b-0c1d2e3f4a5c',
    pgn,
    white: 'rollback-bob',
    black: 'Sparring',
    result: '0-1' as const,
    playedAt: new Date(Date.UTC(2026, 11, 6, 9)),
    myColor: 'white' as const,
  });

  it('replaces a different game with the same id and keeps an identical one', () =>
    withRollback(async (db) => {
      const [bob] = await db
        .insert(players)
        .values({
          handle: 'rollback-bob',
          chesscomUsername: 'rollback-bob',
          displayName: 'rollback-bob',
        })
        .returning({ id: players.id });
      const repo = gameRepo(db);
      const stored = async () =>
        (await db.select().from(games).where(eq(games.playerId, bob!.id))).map((g) => g.pgn);

      expect(await repo.insertGames([game(bob!.id, '1. e4 e5 0-1')])).toBe(1);
      expect(await repo.replaceGame(game(bob!.id, '1. e4 e5 2. Nf3 Nc6 0-1'))).toBe(true);
      expect(await stored()).toEqual(['1. e4 e5 2. Nf3 Nc6 0-1']);
      expect(await repo.replaceGame(game(bob!.id, '1. e4 e5 2. Nf3 Nc6 0-1'))).toBe(false);
      expect(await stored()).toEqual(['1. e4 e5 2. Nf3 Nc6 0-1']);
    }));
});

describe.skipIf(!testDatabaseUrl)('gameRepo three things', () => {
  it('finds an app game by its session and caches the sentences per language', () =>
    withRollback(async (db) => {
      const [ann] = await db
        .insert(players)
        .values({ handle: 'three.t1', displayName: 'Three', origin: 'sparring' })
        .returning({ id: players.id });
      const repo = gameRepo(db);
      const session = '0b7e2a4c-1d3f-4a5b-8c6d-7e8f9a0b1c2d';
      await repo.insertGames([
        {
          playerId: ann!.id,
          source: 'app',
          externalId: session,
          pgn: '1. e4 e5 0-1',
          white: 'Three',
          black: 'Sparring',
          result: '0-1',
          playedAt: new Date(Date.UTC(2026, 11, 8, 9)),
          myColor: 'white',
        },
      ]);
      const id = await repo.appGame(ann!.id, session);
      expect(id).not.toBeNull();
      expect(await repo.appGame(ann!.id, '0b7e2a4c-1d3f-4a5b-8c6d-000000000000')).toBeNull();

      const since = new Date(Date.now() - 60_000);
      expect(await repo.three(id!, 'en')).toBeNull();
      expect(await repo.threesSince(ann!.id, since)).toBe(0);
      await repo.saveThree(id!, 'en', ['One.', 'Two.']);
      await repo.saveThree(id!, 'fr', ['Un.']);
      expect((await repo.three(id!, 'en'))?.lessons).toEqual(['One.', 'Two.']);
      expect((await repo.three(id!, 'fr'))?.lessons).toEqual(['Un.']);
      expect(await repo.threesSince(ann!.id, since)).toBe(2);
      await repo.saveThree(id!, 'fr', [], 'facts');
      expect(await repo.three(id!, 'fr')).toMatchObject({ lessons: [], source: 'facts' });
      expect((await repo.three(id!, 'en'))?.source).toBe('llm');
      expect(await repo.threesSince(ann!.id, since)).toBe(2);
      expect(await repo.threesSince(ann!.id, new Date(Date.now() + 60_000))).toBe(0);
    }));
});

describe.skipIf(!testDatabaseUrl)('gameRepo move reasons', () => {
  it('saves the reasons of an app game once, in move order', () =>
    withRollback(async (db) => {
      const [ann] = await db
        .insert(players)
        .values({ handle: 'reason.t1', displayName: 'Reason', origin: 'sparring' })
        .returning({ id: players.id });
      const repo = gameRepo(db);
      await repo.insertGames([
        {
          playerId: ann!.id,
          source: 'app',
          externalId: '1c8f3b5d-2e4a-4b6c-9d7e-8f9a0b1c2d3e',
          pgn: '1. e4 e5 2. Qh5 0-1',
          white: 'Reason',
          black: 'Sparring',
          result: '0-1',
          playedAt: new Date(Date.UTC(2026, 11, 8, 10)),
          myColor: 'white',
        },
      ]);
      const id = (await repo.appGame(ann!.id, '1c8f3b5d-2e4a-4b6c-9d7e-8f9a0b1c2d3e'))!;
      const queen = {
        ply: 3,
        text: 'I attack f7',
        comment: 'Qh5 aims at f7.',
        verdict: { class: 'inaccuracy', best: 'Nf3' },
      };
      const centre = { ...queen, ply: 1, text: 'Centre', verdict: { class: 'best', best: null } };
      await repo.saveReasons(id, [queen, centre]);
      await repo.saveReasons(id, [{ ...queen, text: 'Again' }]);
      await repo.saveReasons(id, []);
      expect(await repo.reasons(id)).toEqual([centre, queen]);
    }));
});

describe.skipIf(!testDatabaseUrl)('gameRepo move comments', () => {
  it('keeps the coach comments of a game per language, in move order', () =>
    withRollback(async (db) => {
      const [ann] = await db
        .insert(players)
        .values({ handle: 'comments.t1', displayName: 'Comments', origin: 'sparring' })
        .returning({ id: players.id });
      const [game] = await db
        .insert(games)
        .values({
          playerId: ann!.id,
          source: 'lichess',
          externalId: 'comments-1',
          pgn: '1. e4 e5 0-1',
          white: 'Comments',
          black: 'Other',
          result: '0-1',
          playedAt: new Date(Date.UTC(2026, 11, 8, 9)),
          myColor: 'white',
        })
        .returning({ id: games.id });
      const repo = gameRepo(db);
      const en = { lang: 'en', style: 'neutral' };
      expect(await repo.comments(game!.id, 'en', 'neutral')).toEqual([]);
      await repo.saveComment(ann!.id, game!.id, 7, en, 'Later.');
      await repo.saveComment(ann!.id, game!.id, 3, en, 'Sooner.');
      await repo.saveComment(ann!.id, game!.id, 3, { lang: 'fr', style: 'neutral' }, 'Plus tôt.');
      await repo.saveComment(ann!.id, game!.id, 3, { lang: 'en', style: 'strict' }, 'Strictly.');
      await repo.saveComment(ann!.id, game!.id, 3, en, 'Written twice.');
      expect(await repo.comments(game!.id, 'en', 'neutral')).toEqual([
        { ply: 3, text: 'Sooner.' },
        { ply: 7, text: 'Later.' },
      ]);
      expect(await repo.comments(game!.id, 'en', 'strict')).toEqual([
        { ply: 3, text: 'Strictly.' },
      ]);
      expect(await repo.comments(game!.id, 'fr', 'neutral')).toEqual([
        { ply: 3, text: 'Plus tôt.' },
      ]);
    }));
});
