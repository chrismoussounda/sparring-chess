import type { PlacementRepo, PlacementRow, PuzzleRatingSeed } from '@sparring/db';
import {
  gradeAnswer,
  PLACEMENT_VERSION,
  placementQuestions,
  type PlacementAnswer,
  type PlacementView,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { memoryAdaptive } from '../adaptive/memory.js';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { placementRoutes } from './routes.js';

const auth = { authorization: 'Bearer ana-token' };

function memoryPlacements() {
  const rows: (PlacementRow & { playerId: string; seed: PuzzleRatingSeed })[] = [];
  const repo: PlacementRepo = {
    last: async (playerId) => rows.filter((r) => r.playerId === playerId).at(-1) ?? null,
    async save(playerId, placement, seed) {
      const row = { playerId, ...placement, seed, finishedAt: new Date('2026-12-06T12:00:00Z') };
      rows.push(row);
      return row;
    },
  };
  return { repo, rows };
}

async function setup() {
  const players = memoryPlayerRepo();
  const ana = await players.createSparring('Ana', 'ana.k7');
  await players.addToken(ana!.id, hashToken('ana-token'));
  const placements = memoryPlacements();
  const adaptive = memoryAdaptive();
  const app = Fastify();
  await app.register(placementRoutes, { repo: placements.repo, players, adaptive: adaptive.deps });
  const post = (payload: object, headers: Record<string, string> = auth) =>
    app.inject({ method: 'POST', url: '/placement', headers, payload });
  return { app, post, ana: ana!, levels: adaptive.levels, ...placements };
}

const right = (fen: string, grade: (uci: string) => boolean) =>
  new Chess(fen)
    .moves({ verbose: true })
    .map((m) => m.from + m.to)
    .find(grade)!;

describe('placement routes', () => {
  it('needs a player', async () => {
    const { app, post } = await setup();
    expect((await app.inject({ url: '/placement' })).statusCode).toBe(401);
    expect(
      (await post({ version: PLACEMENT_VERSION, knowsMoves: true, answers: [] }, {})).statusCode,
    ).toBe(401);
  });

  it('serves the questions and the last result', async () => {
    const { app, post } = await setup();
    const first = (await app.inject({ url: '/placement', headers: auth })).json<PlacementView>();
    expect(first.version).toBe(PLACEMENT_VERSION);
    expect(first.questions.length).toBeGreaterThan(0);
    expect(first.last).toBeNull();
    await post({ version: PLACEMENT_VERSION, knowsMoves: true, answers: [] });
    const after = (await app.inject({ url: '/placement', headers: auth })).json<PlacementView>();
    expect(after.last?.result.passed).toBe(2);
  });

  it('grades the answers again, stores the result and seeds the puzzle rating', async () => {
    const { post, rows, ana } = await setup();
    const asked = placementQuestions(false);
    const answers: PlacementAnswer[] = asked.slice(0, 4).map((q) => ({
      id: q.id,
      uci: right(q.fen, (uci) => gradeAnswer(q, uci)),
      ms: 3000,
    }));
    answers.push({ id: asked[4]!.id, uci: null, ms: 9000 });
    const res = await post({ version: PLACEMENT_VERSION, knowsMoves: false, answers });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      result: { passed: 2, engineRating: 500, puzzleRating: 700, startUnit: 'checkmate' },
    });
    expect(rows[0]).toMatchObject({ playerId: ana.id, seed: { rating: 700, deviation: 250 } });
  });

  it('moves the "Grows with me" level to the new engine rating', async () => {
    const { post, levels, ana } = await setup();
    levels.set(ana.id, { rating: 900, wins: 4, losses: 2, streak: -1 });
    await post({ version: PLACEMENT_VERSION, knowsMoves: true, answers: [] });
    expect(levels.get(ana.id)).toEqual({ rating: 500, wins: 4, losses: 2, streak: 0 });
  });

  it('refuses answers that do not follow the questions or claim a wrong move', async () => {
    const { post, rows } = await setup();
    const asked = placementQuestions(false);
    const bad = [
      { version: 99, knowsMoves: false, answers: [] },
      { version: PLACEMENT_VERSION, knowsMoves: false, answers: [{ id: 'x', uci: 'a1a2', ms: 1 }] },
      {
        version: PLACEMENT_VERSION,
        knowsMoves: false,
        answers: [
          { id: asked[0]!.id, uci: 'a1a2', ms: 1 },
          { id: asked[1]!.id, uci: 'b1d2', ms: 1 },
        ],
      },
      { version: PLACEMENT_VERSION, knowsMoves: false, answers: [{ id: asked[0]!.id, uci: 'zz' }] },
    ];
    for (const payload of bad) expect((await post(payload)).statusCode).toBe(400);
    expect(rows).toHaveLength(0);
  });
});
