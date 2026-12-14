import { randomUUID } from 'node:crypto';
import { Coach, CoachBudget, MemoryStore, type CoachModel } from '@sparring/coach';
import type {
  BotGameRecord,
  ChancePuzzleRow,
  GameDetailRow,
  GameListRow,
  GameRepo,
  LichessAttemptRow,
  LichessAttemptUpdate,
  LichessTrainingRepo,
  LichessTrainingRow,
  MistakeRow,
  NewGame,
  PuzzleRow,
  PuzzleUpdate,
  SummaryRow,
  ThreeRow,
  MoveReasonRow,
  WeaknessFilter,
} from '@sparring/db';
import type {
  ChancesResponse,
  GameDetail,
  GameListItem,
  GameSummaryResponse,
  MoveCommentsResponse,
  ThreeThingsResponse,
  ProfileResponse,
  PuzzleSessionView,
  PuzzleView,
  UploadGamesResponse,
  WeaknessResponse,
} from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { gamesRoutes, type GamesDeps } from './routes.js';

const NOW = new Date('2026-12-01T12:00:00Z');
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 3 3';

function memoryGameRepo() {
  const rows: (GameDetailRow & { externalId: string })[] = [];
  const attempts: { playerId: string; mistakeId: string; update: PuzzleUpdate; at: Date }[] = [];
  const profiles = new Map<string, unknown>();
  const summaries: (SummaryRow & { playerId: string; gameId: string; lang: string })[] = [];
  const threes: (ThreeRow & { gameId: string; lang: string })[] = [];
  const reasons: (MoveReasonRow & { gameId: string })[] = [];
  const comments: {
    playerId: string;
    gameId: string;
    ply: number;
    lang: string;
    style: string;
    text: string;
  }[] = [];
  const listRow = (row: (typeof rows)[0]): GameListRow => ({
    ...row,
    mistakeCount: row.mistakes.length,
  });
  const puzzles = (
    playerId: string,
  ): (PuzzleRow & { nextDueAt?: Date; myColor: 'white' | 'black' })[] =>
    rows
      .filter((g) => g.playerId === playerId)
      .flatMap((g) =>
        (g.mistakes as MemoryMistake[]).map((m) => ({
          puzzle: null,
          card: null,
          explanation: null,
          ...m,
          playedAt: g.playedAt,
          white: g.white,
          black: g.black,
          myColor: g.myColor,
        })),
      );
  const matches = (weakness: WeaknessFilter | undefined) => (p: MistakeRow) =>
    !weakness ||
    (weakness.kind === 'idea' &&
      (p.missedMotifs.includes(weakness.key) || p.allowedMotifs.includes(weakness.key)));

  const repo: GameRepo = {
    async list(playerId, { limit, before, source }) {
      return rows
        .filter(
          (g) =>
            g.playerId === playerId &&
            (!before || g.playedAt < before) &&
            (!source || g.source === source),
        )
        .sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime())
        .slice(0, limit)
        .map(listRow);
    },
    async detail(gameId) {
      return rows.find((g) => g.id === gameId) ?? null;
    },
    async insertGames(newRows: NewGame[]) {
      let added = 0;
      for (const row of newRows) {
        if (rows.some((g) => g.playerId === row.playerId && g.externalId === row.externalId)) {
          continue;
        }
        rows.push({
          id: randomUUID(),
          playerId: row.playerId,
          source: row.source,
          externalId: row.externalId,
          pgn: row.pgn,
          white: row.white,
          black: row.black,
          whiteRating: row.whiteRating ?? null,
          blackRating: row.blackRating ?? null,
          result: row.result,
          myColor: row.myColor,
          timeControl: row.timeControl ?? null,
          timeClass: row.timeClass ?? null,
          playedAt: row.playedAt,
          openingEco: row.openingEco ?? null,
          openingName: row.openingName ?? null,
          analysisStatus: 'pending',
          whiteAccuracy: null,
          blackAccuracy: null,
          firstOnline: false,
          analyses: [],
          mistakes: [],
        });
        added++;
      }
      return added;
    },
    async retryFailed(playerId, gameId) {
      const failed = rows.filter(
        (g) =>
          g.playerId === playerId && g.analysisStatus === 'failed' && (!gameId || g.id === gameId),
      );
      for (const g of failed) g.analysisStatus = 'pending';
      return failed.length;
    },
    async replaceGame(row) {
      const index = rows.findIndex(
        (g) => g.playerId === row.playerId && g.externalId === row.externalId && g.pgn !== row.pgn,
      );
      if (index >= 0) rows.splice(index, 1);
      return (await repo.insertGames([row])) > 0;
    },
    async profile(playerId) {
      return profiles.get(playerId) ?? null;
    },
    playerRating: async () => null,
    async nextPuzzle(playerId, now, weakness) {
      return (
        puzzles(playerId)
          .filter(matches(weakness))
          .find((p) => !p.nextDueAt || p.nextDueAt <= now) ?? null
      );
    },
    async puzzle(playerId, mistakeId) {
      return puzzles(playerId).find((p) => p.id === mistakeId) ?? null;
    },
    async recordAttempt(playerId, mistakeId, update) {
      attempts.push({ playerId, mistakeId, update, at: NOW });
      const mistake = rows.flatMap((g) => g.mistakes).find((m) => m.id === mistakeId)!;
      Object.assign(mistake, {
        status: update.status,
        timesFixed: update.timesFixed,
        card: update.card,
        nextDueAt: update.nextDueAt,
      });
    },
    async attemptsSince(playerId, since) {
      return attempts
        .filter((a) => a.playerId === playerId && a.at >= since)
        .map((a) => {
          const p = puzzles(playerId).find((m) => m.id === a.mistakeId)!;
          return {
            puzzleId: p.id,
            gameId: p.gameId,
            ply: p.ply,
            fen: p.fen,
            white: p.white,
            black: p.black,
            playedAt: p.playedAt,
            missedMotifs: p.missedMotifs,
            success: a.update.success,
            hints: a.update.hints,
            timeMs: a.update.timeMs,
            at: a.at,
            status: p.status,
            nextDueAt: p.nextDueAt ?? null,
          };
        });
    },
    async puzzlesWaiting(playerId, now, weakness) {
      const all = puzzles(playerId).filter(matches(weakness));
      return {
        review: all.filter((p) => p.nextDueAt && p.nextDueAt <= now).length,
        unseen: all.filter((p) => !p.nextDueAt).length,
      };
    },
    async weaknessPositions(playerId, weakness) {
      return puzzles(playerId)
        .filter(matches(weakness))
        .map((p) => ({ ...p, nextDueAt: p.nextDueAt ?? null }))
        .sort((a, b) => b.drop - a.drop);
    },
    async summary(gameId, lang) {
      return summaries.find((s) => s.gameId === gameId && s.lang === lang) ?? null;
    },
    async saveSummary(playerId, gameId, lang, lessons) {
      const row = { playerId, gameId, lang, lessons, createdAt: NOW };
      summaries.push(row);
      return row;
    },
    async summariesSince(playerId, since) {
      return summaries.filter((s) => s.playerId === playerId && s.createdAt >= since).length;
    },
    async comments(gameId, lang, style) {
      return comments
        .filter((c) => c.gameId === gameId && c.lang === lang && c.style === style)
        .map(({ ply, text }) => ({ ply, text }));
    },
    async saveComment(playerId, gameId, ply, { lang, style }, text) {
      comments.push({ playerId, gameId, ply, lang, style, text });
    },
    async appGame(playerId, sessionId) {
      const row = rows.find(
        (g) => g.playerId === playerId && g.source === 'app' && g.externalId === sessionId,
      );
      return row?.id ?? null;
    },
    async three(gameId, lang) {
      return threes.find((t) => t.gameId === gameId && t.lang === lang) ?? null;
    },
    async saveThree(gameId, lang, lessons, source = 'llm') {
      const row = { gameId, lang, lessons, createdAt: NOW, source };
      const at = threes.findIndex((t) => t.gameId === gameId && t.lang === lang);
      if (at >= 0) threes.splice(at, 1);
      threes.push(row);
      return row;
    },
    async threesSince(playerId, since) {
      return threes.filter(
        (t) => rows.find((g) => g.id === t.gameId)?.playerId === playerId && t.createdAt >= since,
      ).length;
    },
    async saveReasons(gameId, list) {
      reasons.push(...list.map((r) => ({ gameId, ...r })));
    },
    async reasons(gameId) {
      return reasons.filter((r) => r.gameId === gameId).map(({ gameId: _, ...r }) => r);
    },
  };
  return { repo, rows, attempts, profiles, summaries, threes, reasons, comments };
}

type MemoryMistake = MistakeRow & { nextDueAt?: Date };

function mistake(gameId: string, overrides: Partial<MemoryMistake> = {}): MemoryMistake {
  return {
    id: randomUUID(),
    gameId,
    ply: 6,
    fen: FEN,
    played: 'g8f6',
    best: 'd8e7',
    bestLine: ['d8e7', 'f3f7', 'e7f7', 'c4f7'],
    classification: 'blunder',
    drop: 0.8,
    phase: 'opening',
    timeTrouble: false,
    missedMotifs: ['defensiveMove'],
    allowedMotifs: ['mateIn1'],
    familyId: 'mateIn1|opening|abcdefgh',
    status: 'new',
    timesSeen: 1,
    timesFixed: 0,
    ...overrides,
  };
}

const SCHOLAR = `[Event "Live Chess"]
[White "Bob"]
[Black "Alice"]
[Result "1-0"]
[UTCDate "2026.11.30"]
[UTCTime "10:00:00"]
[TimeControl "600"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`;

const OTB = `[Event "Club"]
[White "Carol"]
[Black "Dave"]
[Result "0-1"]
[Date "2026.11.29"]

1. f3 e5 2. g4 Qh4# 0-1`;

interface MemoryLichessPuzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
}

function memoryLichessRepo(sources: string[]) {
  const puzzles: MemoryLichessPuzzle[] = [];
  const reviews = new Map<string, Omit<LichessAttemptUpdate, 'success' | 'hints' | 'timeMs'>>();
  const seen = new Map<string, number>();
  const attempts: (LichessAttemptRow & { playerId: string })[] = [];
  const ratings = new Map<string, LichessAttemptUpdate['rating']>();
  const key = (playerId: string, id: string) => `${playerId}|${id}`;
  const row = (playerId: string, p: MemoryLichessPuzzle): LichessTrainingRow => {
    const review = reviews.get(key(playerId, p.id));
    return {
      ...p,
      ratingDeviation: 80,
      plays: 1000,
      status: review?.status ?? 'new',
      timesSeen: seen.get(key(playerId, p.id)) ?? 0,
      timesFixed: review?.timesFixed ?? 0,
      card: review?.card ?? null,
    };
  };
  const dueRows = (playerId: string, now: Date, theme?: string) =>
    puzzles
      .filter((p) => !theme || p.themes.includes(theme))
      .filter((p) => {
        const due = reviews.get(key(playerId, p.id))?.nextDueAt;
        return due && due <= now;
      });
  const pick = vi.fn<LichessTrainingRepo['pick']>(async (playerId, { min, max, start, theme }) => {
    const open = puzzles
      .filter((p) => p.rating >= min && p.rating <= max && !seen.has(key(playerId, p.id)))
      .filter((p) => !theme || p.themes.includes(theme));
    const found = open.find((p) => p.rating >= start) ?? open[0];
    return found ? row(playerId, found) : null;
  });
  const repo: LichessTrainingRepo = {
    rating: async (playerId) => ratings.get(playerId) ?? null,
    due: async (playerId, now, theme) => {
      const [first] = dueRows(playerId, now, theme);
      return first ? row(playerId, first) : null;
    },
    pick,
    puzzle: async (playerId, id) => {
      const found = puzzles.find((p) => p.id === id);
      return found ? row(playerId, found) : null;
    },
    async recordAttempt(playerId, id, update) {
      const { success, hints, timeMs, ...review } = update;
      reviews.set(key(playerId, id), review);
      seen.set(key(playerId, id), (seen.get(key(playerId, id)) ?? 0) + 1);
      ratings.set(playerId, update.rating);
      sources.push('lichess');
      attempts.push({
        playerId,
        puzzleId: id,
        themes: puzzles.find((p) => p.id === id)!.themes,
        success,
        hints,
        timeMs,
        at: NOW,
        status: update.status,
        nextDueAt: update.nextDueAt,
      });
    },
    attemptsSince: async (playerId, since) =>
      attempts.filter((a) => a.playerId === playerId && a.at >= since),
    dueCount: async (playerId, now, theme) => dueRows(playerId, now, theme).length,
    lastSource: async () => sources.at(-1) ?? null,
  };
  return { repo, puzzles, reviews, ratings, pick };
}

async function setup(
  coach: GamesDeps['coach'] = null,
  withLichess = false,
  ownCoach: GamesDeps['ownCoach'] = null,
) {
  const players = memoryPlayerRepo();
  const games = memoryGameRepo();
  const sources: string[] = [];
  const recordMistake = games.repo.recordAttempt;
  games.repo.recordAttempt = async (...args) => {
    sources.push('mistake');
    await recordMistake(...args);
  };
  const lichess = memoryLichessRepo(sources);
  const analysed: string[] = [];
  const rebuilt: string[] = [];
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const eve = await players.createChesscom('eve');
  await players.addToken(eve.id, hashToken('eve-token'));
  const ana = (await players.createSparring('Ana', 'ana.k7'))!;
  await players.addToken(ana.id, hashToken('ana-token'));
  const conversion = vi.fn<GamesDeps['chances']['conversion']>(async () => []);
  const chanceRows: ChancePuzzleRow[] = [];
  const chanceAttempts: { id: string; update: PuzzleUpdate }[] = [];
  const chances: GamesDeps['chances'] = {
    conversion,
    nextPuzzle: async () => chanceRows[0] ?? null,
    puzzle: async (_player, id) => chanceRows.find((r) => r.id === id) ?? null,
    recordAttempt: async (_player, id, update) => void chanceAttempts.push({ id, update }),
    attemptsSince: async () => [],
    waiting: async () => ({ review: 0, unseen: chanceRows.length }),
  };
  const botGames: { playerId: string; game: BotGameRecord; options?: { replace?: boolean } }[] = [];
  const awarded: string[] = [];
  const badges: GamesDeps['badges'] = {
    addBadges: async (playerId, keys) => {
      const earned = keys.filter((key) => !awarded.includes(`${playerId}|${key}`));
      awarded.push(...earned.map((key) => `${playerId}|${key}`));
      return earned.map((key) => ({ key, earnedAt: NOW }));
    },
  };
  const app = Fastify();
  // Stands in for the sessions plugin: the header names the signed-in account.
  app.decorateRequest('account', null);
  app.addHook('onRequest', async (request) => {
    const id = request.headers['x-test-account'];
    if (typeof id === 'string') {
      request.account = { id, owns: async () => false, players: async () => [] };
    }
  });
  await app.register(gamesRoutes, {
    games: games.repo,
    players,
    chances,
    training: {
      recordBotGame: async (playerId, game, options) =>
        void botGames.push({ playerId, game, ...(options && { options }) }),
    },
    lichess: withLichess ? lichess.repo : null,
    badges,
    jobs: {
      analyse: async (id) => void analysed.push(id),
      skills: async (id) => void rebuilt.push(id),
    },
    coach,
    ownCoach,
    now: () => NOW,
  });
  return {
    app,
    games,
    analysed,
    rebuilt,
    bob,
    eve,
    ana,
    conversion,
    chanceRows,
    chanceAttempts,
    lichess,
    botGames,
    awarded,
  };
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

describe('POST /games', () => {
  it('adds the uploaded games of the device player and queues their analysis', async () => {
    const { app, analysed, bob } = await setup();
    const upload = (headers: Record<string, string>, payload: object) =>
      app.inject({ method: 'POST', url: '/games', headers, payload });

    expect((await upload({}, { pgn: SCHOLAR })).statusCode).toBe(401);
    expect((await upload(auth('bob-token'), { pgn: '' })).statusCode).toBe(400);

    const first = await upload(auth('bob-token'), { pgn: `${SCHOLAR}\n\n${OTB}` });
    expect(first.json<UploadGamesResponse>()).toEqual({ found: 2, added: 1, skipped: 1 });
    expect(analysed).toEqual([bob.id]);

    const again = await upload(auth('bob-token'), { pgn: SCHOLAR });
    expect(again.json<UploadGamesResponse>()).toEqual({ found: 1, added: 0, skipped: 0 });
    expect(analysed).toHaveLength(1);

    const otb = await upload(auth('bob-token'), { pgn: OTB, color: 'black' });
    expect(otb.json<UploadGamesResponse>()).toEqual({ found: 1, added: 1, skipped: 0 });

    const many = Array.from({ length: 501 }, () => OTB).join('\n\n');
    expect((await upload(auth('bob-token'), { pgn: many })).statusCode).toBe(413);
  });
});

describe('retrying failed analyses', () => {
  it('puts failed games back in the queue for their owner only', async () => {
    const { app, games, analysed, bob } = await setup();
    const upload = (pgn: string) =>
      app.inject({
        method: 'POST',
        url: '/games',
        headers: auth('bob-token'),
        payload: { pgn, color: 'black' },
      });
    await upload(`${SCHOLAR}\n\n${OTB}`);
    for (const g of games.rows) g.analysisStatus = 'failed';
    analysed.length = 0;
    const [one, other] = games.rows;

    const retry = (url: string, token?: string) =>
      app.inject({ method: 'POST', url, ...(token && { headers: auth(token) }) });
    expect((await retry(`/games/${one!.id}/analyse`)).statusCode).toBe(403);
    expect((await retry(`/games/${one!.id}/analyse`, 'eve-token')).statusCode).toBe(403);
    expect((await retry('/players/bob/analyse', 'eve-token')).statusCode).toBe(403);
    expect((await retry(`/games/${randomUUID()}/analyse`, 'bob-token')).statusCode).toBe(404);

    const single = await retry(`/games/${one!.id}/analyse`, 'bob-token');
    expect(single.json()).toEqual({ queued: 1 });
    expect(one!.analysisStatus).toBe('pending');
    expect(other!.analysisStatus).toBe('failed');
    expect(analysed).toEqual([bob.id]);

    expect((await retry('/players/bob/analyse', 'bob-token')).json()).toEqual({ queued: 1 });
    expect((await retry('/players/bob/analyse', 'bob-token')).json()).toEqual({ queued: 0 });
    expect(other!.analysisStatus).toBe('pending');
    expect(analysed).toEqual([bob.id, bob.id]);
  });
});

describe('POST /games/offline', () => {
  const offline = {
    id: '0b6c2f0e-4f7d-4f0e-9d0c-3f0f3b1f2a10',
    color: 'white',
    rating: 1200,
    timeControl: { initialMs: 300_000, incrementMs: 0 },
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    setupPlies: 0,
    moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'],
    over: { result: '1-0', reason: 'checkmate' },
    startedAt: '2026-12-01T09:00:00.000Z',
    endedAt: '2026-12-01T09:04:00.000Z',
  };
  const send = (
    app: Awaited<ReturnType<typeof setup>>['app'],
    payload: object,
    token = 'bob-token',
  ) => app.inject({ method: 'POST', url: '/games/offline', headers: auth(token), payload });

  it('records the bot game when it ended and stores the game for review, once', async () => {
    const { app, games, analysed, botGames, bob, awarded } = await setup();
    const first = await send(app, offline);
    expect(first.json()).toEqual({
      added: true,
      badges: [{ key: 'first-mate', earnedAt: NOW.toISOString() }],
    });
    expect(awarded).toEqual([`${bob.id}|first-mate`]);
    expect(botGames).toEqual([
      {
        playerId: bob.id,
        game: {
          sessionId: offline.id,
          result: 'win',
          reason: 'checkmate',
          plies: 7,
          revenge: false,
          opportunity: false,
          imitate: false,
          endedAt: new Date(offline.endedAt),
        },
        options: { replace: true },
      },
    ]);
    expect(analysed).toEqual([bob.id]);
    const stored = await games.repo.list(bob.id, { limit: 10 });
    expect(stored[0]).toMatchObject({ white: 'bob', black: 'Sparring', result: '1-0' });

    expect((await send(app, offline)).json()).toEqual({ added: false, badges: [] });
    expect(analysed).toHaveLength(1);
  });

  it('replaces the same game the server stored when the device lost it partway', async () => {
    const { app, games, analysed, bob } = await setup();
    const cut = {
      ...offline,
      moves: offline.moves.slice(0, 4),
      over: { result: '0-1', reason: 'timeout' },
    };
    expect((await send(app, cut)).json()).toMatchObject({ added: true });
    expect((await send(app, offline)).json()).toMatchObject({ added: true });
    const stored = await games.repo.list(bob.id, { limit: 10 });
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ result: '1-0' });
    expect(analysed).toEqual([bob.id, bob.id]);
  });

  it("stores a Sparring player's game under their name and links the review to their handle", async () => {
    const { app, games, ana } = await setup();
    expect((await send(app, offline, 'ana-token')).json()).toMatchObject({ added: true });
    const [stored] = await games.repo.list(ana.id, { limit: 10 });
    expect(stored).toMatchObject({ white: 'Ana', black: 'Sparring', myColor: 'white' });

    const detail = await app.inject({ url: `/games/${stored!.id}`, headers: auth('ana-token') });
    expect(detail.json()).toMatchObject({ player: 'ana.k7', playerName: 'Ana', canEdit: true });
    const list = await app.inject({ url: '/games?player=Ana.K7&source=app' });
    expect(list.json()).toHaveLength(1);
  });

  it('counts a game resigned at once without storing it', async () => {
    const { app, botGames, analysed } = await setup();
    const resigned = { ...offline, moves: ['e2e4'], over: { result: '0-1', reason: 'resign' } };
    expect((await send(app, resigned)).json()).toMatchObject({ added: false });
    expect(botGames).toHaveLength(1);
    expect(analysed).toEqual([]);
  });

  it('stores a handed-over game resigned before any offline move', async () => {
    const { app, analysed } = await setup();
    const handedOver = {
      ...offline,
      moves: ['e2e4', 'e7e5'],
      over: { result: '0-1', reason: 'resign' },
    };
    expect((await send(app, handedOver)).json()).toMatchObject({ added: true });
    expect(analysed).toHaveLength(1);
  });

  it('moves a game from a device clock ahead of the server back to now', async () => {
    const { app, botGames, games, bob } = await setup();
    const ahead = {
      ...offline,
      startedAt: '2026-12-02T11:56:00.000Z',
      endedAt: '2026-12-02T12:00:00.000Z',
    };
    expect((await send(app, ahead)).json()).toMatchObject({ added: true });
    expect(botGames[0]!.game.endedAt).toEqual(NOW);
    const [stored] = await games.repo.list(bob.id, { limit: 10 });
    expect(stored!.playedAt).toEqual(new Date('2026-12-01T11:56:00.000Z'));
  });

  it('refuses unknown devices, impossible games and games out of the time window', async () => {
    const { app, botGames } = await setup();
    expect((await send(app, offline, 'nobody')).statusCode).toBe(401);
    expect((await send(app, { ...offline, moves: ['e2e5'] })).statusCode).toBe(400);
    expect(
      (await send(app, { ...offline, over: { result: '0-1', reason: 'checkmate' } })).statusCode,
    ).toBe(400);
    expect((await send(app, { ...offline, endedAt: '2026-10-01T12:00:00.000Z' })).statusCode).toBe(
      400,
    );
    expect(botGames).toEqual([]);
  });
});

describe('GET /games', () => {
  it('lists a player games newest first, page by page', async () => {
    const { app } = await setup();
    await app.inject({
      method: 'POST',
      url: '/games',
      headers: auth('bob-token'),
      payload: { pgn: `${SCHOLAR}\n\n${OTB}`, color: 'white' },
    });

    const list = (await app.inject({ url: '/games?player=BOB' })).json<GameListItem[]>();
    expect(list.map((g) => g.white)).toEqual(['Bob', 'Carol']);
    expect(list[0]).toMatchObject({
      source: 'pgn',
      myColor: 'white',
      result: '1-0',
      timeClass: 'rapid',
      playedAt: '2026-11-30T10:00:00.000Z',
      analysisStatus: 'pending',
      accuracy: { white: null, black: null },
      mistakes: 0,
    });

    const next = await app.inject({
      url: `/games?player=bob&limit=1&before=${encodeURIComponent(list[0]!.playedAt)}`,
    });
    expect(next.json<GameListItem[]>().map((g) => g.white)).toEqual(['Carol']);

    const own = await app.inject({ url: '/games?player=bob&source=app' });
    expect(own.json<GameListItem[]>()).toEqual([]);
    expect((await app.inject({ url: '/games?player=bob&source=pgn' })).json()).toHaveLength(2);
    expect((await app.inject({ url: '/games?player=bob&source=x' })).statusCode).toBe(400);

    expect((await app.inject({ url: '/games?player=nobody' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/games?player=bob&limit=500' })).statusCode).toBe(400);
  });

  it('returns a game report with its moves and mistakes', async () => {
    const { app, games } = await setup();
    await app.inject({
      method: 'POST',
      url: '/games',
      headers: auth('bob-token'),
      payload: { pgn: SCHOLAR },
    });
    const game = games.rows[0]!;
    game.analyses = [
      {
        gameId: game.id,
        ply: 1,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        moveUci: 'e2e4',
        evalCp: 20,
        mate: null,
        bestMove: 'e2e4',
        pv: ['e2e4', 'e7e5'],
        multipv: [
          { moves: ['e2e4', 'e7e5'], score: { cp: 20 } },
          { moves: ['a2a3', 'e7e5'], score: { cp: 0 } },
        ],
        classification: 'best',
        winBefore: 51.8,
        winAfter: 51.8,
        depth: 18,
        clockMs: 600_000,
        note: null,
        explanation: null,
        human: { e2e4: 0.4, a2a3: 0.001 },
      },
    ];
    game.mistakes = [mistake(game.id)];
    const reason = {
      ply: 1,
      text: 'Centre',
      comment: 'e4 takes the centre.',
      verdict: { class: 'best', best: null },
    };
    await games.repo.saveReasons(game.id, [reason]);

    const detail = (await app.inject({ url: `/games/${game.id}` })).json<GameDetail>();
    expect(detail).toMatchObject({ player: 'bob', canEdit: false, pgn: SCHOLAR });
    expect(detail.reasons).toEqual([]);
    const owned = await app.inject({ url: `/games/${game.id}`, headers: auth('bob-token') });
    expect(owned.json<GameDetail>()).toMatchObject({ canEdit: true, reasons: [reason] });
    const other = await app.inject({ url: `/games/${game.id}`, headers: auth('eve-token') });
    expect(other.json<GameDetail>()).toMatchObject({ canEdit: false, reasons: [] });
    expect(detail.moves).toEqual([
      {
        ply: 1,
        fen: game.analyses[0]!.fen,
        uci: 'e2e4',
        classification: 'best',
        winBefore: 51.8,
        winAfter: 51.8,
        evalCp: 20,
        mate: null,
        bestMove: 'e2e4',
        pv: ['e2e4', 'e7e5'],
        clockMs: 600_000,
        note: null,
        explanation: null,
        suggestions: [
          { uci: 'e2e4', san: 'e4', kind: 'principle', principle: 'centre', difficulty: 'easy' },
          { uci: 'a2a3', san: 'a3', kind: 'engine-only', difficulty: 'advanced' },
        ],
      },
    ]);
    expect(detail.mistakes[0]).toMatchObject({ played: 'g8f6', best: 'd8e7', status: 'new' });
    expect(detail.mistakes[0]).not.toHaveProperty('timesFixed');

    expect((await app.inject({ url: '/games/not-a-uuid' })).statusCode).toBe(404);
    expect((await app.inject({ url: `/games/${randomUUID()}` })).statusCode).toBe(404);
  });
});

describe('GET /players/:username/profile', () => {
  it('returns the profile once the worker has built it', async () => {
    const { app, games, bob } = await setup();
    const get = async () =>
      (await app.inject({ url: '/players/bob/profile' })).json<ProfileResponse>();
    expect(await get()).toEqual({ profile: null });
    games.profiles.set(bob.id, { games: 3 });
    expect(await get()).toEqual({ profile: { games: 3 } });
    expect((await app.inject({ url: '/players/nobody/profile' })).statusCode).toBe(404);
  });
});

describe('GET /players/:username/chances', () => {
  it('splits the taken chances per theme between the last four weeks and before', async () => {
    const { app, bob, conversion } = await setup();
    conversion.mockResolvedValue([
      { theme: 'fork', answered: 5, taken: 3, recentAnswered: 2, recentTaken: 2 },
    ]);
    const response = await app.inject({ url: '/players/bob/chances' });
    expect(response.json<ChancesResponse>()).toEqual({
      themes: [
        {
          theme: 'fork',
          answered: 5,
          taken: 3,
          recent: { answered: 2, taken: 2 },
          before: { answered: 3, taken: 1 },
        },
      ],
    });
    expect(conversion).toHaveBeenCalledWith(bob.id, new Date(NOW.getTime() - 28 * 86_400_000));
    expect((await app.inject({ url: '/players/nobody/chances' })).statusCode).toBe(404);
  });
});

describe('puzzles', () => {
  async function withMistake() {
    const ctx = await setup();
    await ctx.app.inject({
      method: 'POST',
      url: '/games',
      headers: auth('bob-token'),
      payload: { pgn: SCHOLAR, color: 'black' },
    });
    const game = ctx.games.rows[0]!;
    const row = mistake(game.id);
    game.mistakes = [row];
    return { ...ctx, row };
  }

  it('serves a missed chance before a new mistake and schedules it', async () => {
    const { app, chanceRows, chanceAttempts } = await withMistake();
    chanceRows.push({
      id: '6f1f2f9e-58c4-4c8f-9a51-7d4a3b1f0c11',
      ply: 2,
      fen: FEN,
      offeredMove: 'd7d5',
      expectedReply: 'e4d5',
      theme: 'fork',
      played: 'g1f3',
      puzzle: {
        line: ['e4d5'],
        steps: [[{ uci: 'e4d5', win: 70 }]],
        goal: 'material',
        lost: false,
      },
      status: 'new',
      timesSeen: 0,
      timesFixed: 0,
      card: null,
      createdAt: NOW,
    });
    const puzzle = (
      await app.inject({ url: '/puzzles/next', headers: auth('bob-token') })
    ).json<PuzzleView>();
    expect(puzzle).toMatchObject({
      id: chanceRows[0]!.id,
      source: 'chance',
      gameId: null,
      line: ['e4d5'],
      goal: 'material',
      played: 'g1f3',
      motifs: ['fork'],
    });
    const attempt = await app.inject({
      method: 'POST',
      url: `/puzzles/${chanceRows[0]!.id}/attempt`,
      headers: auth('bob-token'),
      payload: { success: true, timeMs: 5000, hints: 0 },
    });
    expect(attempt.statusCode).toBe(200);
    expect(chanceAttempts).toMatchObject([{ id: chanceRows[0]!.id, update: { timesFixed: 1 } }]);

    const focused = await app.inject({
      url: '/puzzles/next?kind=idea&key=defensiveMove',
      headers: auth('bob-token'),
    });
    expect(focused.json<PuzzleView>().source).toBe('mistake');
  });

  it('serves one puzzle by id, a mistake or a missed chance', async () => {
    const { app, row, chanceRows } = await withMistake();
    const get = (id: string, token = 'bob-token') =>
      app.inject({ url: `/puzzles/${id}`, headers: auth(token) });
    expect((await get(row.id)).json<PuzzleView>()).toMatchObject({ id: row.id, source: 'mistake' });
    chanceRows.push({
      id: '6f1f2f9e-58c4-4c8f-9a51-7d4a3b1f0c12',
      ply: 2,
      fen: FEN,
      offeredMove: 'd7d5',
      expectedReply: 'e4d5',
      theme: 'fork',
      played: 'g1f3',
      puzzle: { line: ['e4d5'], steps: [], goal: 'material', lost: false },
      status: 'new',
      timesSeen: 0,
      timesFixed: 0,
      card: null,
      createdAt: NOW,
    });
    expect((await get(chanceRows[0]!.id)).json<PuzzleView>()).toMatchObject({
      source: 'chance',
      line: ['e4d5'],
    });
    expect((await get(row.id, 'eve-token')).statusCode).toBe(404);
    expect((await get('6f1f2f9e-58c4-4c8f-9a51-7d4a3b1f0c13')).statusCode).toBe(404);
    expect((await get('not a puzzle')).statusCode).toBe(404);
    expect((await app.inject({ url: `/puzzles/${row.id}` })).statusCode).toBe(401);
  });

  it('serves the next mistake of the device player as a puzzle', async () => {
    const { app, row } = await withMistake();
    expect((await app.inject({ url: '/puzzles/next' })).statusCode).toBe(401);

    const puzzle = (
      await app.inject({ url: '/puzzles/next', headers: auth('bob-token') })
    ).json<PuzzleView>();
    expect(puzzle).toEqual({
      id: row.id,
      source: 'mistake',
      gameId: row.gameId,
      ply: 6,
      fen: FEN,
      line: ['d8e7', 'f3f7', 'e7f7'],
      steps: [],
      goal: null,
      lost: false,
      played: 'g8f6',
      motifs: ['defensiveMove'],
      allowed: ['mateIn1'],
      explanation: null,
      status: 'new',
      timesSeen: 1,
      timesFixed: 0,
      opponent: 'Bob',
      playedAt: '2026-11-30T10:00:00.000Z',
    });

    expect(
      (await app.inject({ url: '/puzzles/next', headers: auth('eve-token') })).statusCode,
    ).toBe(204);
  });

  it('lists the positions of a weakness and trains only them', async () => {
    const { app, games, bob, row } = await withMistake();
    const game = games.rows[0]!;
    const pin = mistake(game.id, {
      ply: 8,
      drop: 30,
      missedMotifs: ['pin'],
      allowedMotifs: ['pin', 'fork'],
    });
    game.mistakes = [row, pin];
    const weakness = {
      kind: 'idea',
      key: 'pin',
      count: 1,
      missed: 1,
      allowed: 1,
      fixed: 0,
      cost: 3,
      trend: null,
    };
    games.profiles.set(bob.id, { weaknesses: [weakness] });

    const res = await app.inject({ url: '/players/bob/weaknesses/idea?key=pin' });
    expect(res.json<WeaknessResponse>()).toEqual({
      weakness,
      positions: [
        {
          mistakeId: pin.id,
          gameId: game.id,
          ply: 8,
          fen: FEN,
          played: 'g8f6',
          best: 'd8e7',
          classification: 'blunder',
          drop: 30,
          idea: 'both',
          opponent: 'Bob',
          playedAt: '2026-11-30T10:00:00.000Z',
          status: 'new',
          timesSeen: 1,
          nextDueAt: null,
        },
      ],
    });
    expect(
      (await app.inject({ url: '/players/bob/weaknesses/idea?key=fork' })).json<WeaknessResponse>(),
    ).toMatchObject({ weakness: null, positions: [{ mistakeId: pin.id, idea: 'allowed' }] });
    expect((await app.inject({ url: '/players/bob/weaknesses/nope' })).statusCode).toBe(400);
    expect((await app.inject({ url: '/players/nobody/weaknesses/idea?key=pin' })).statusCode).toBe(
      404,
    );

    const next = await app.inject({
      url: '/puzzles/next?kind=idea&key=pin',
      headers: auth('bob-token'),
    });
    expect(next.json<PuzzleView>().id).toBe(pin.id);
    const none = await app.inject({
      url: '/puzzles/next?kind=idea&key=skewer',
      headers: auth('bob-token'),
    });
    expect(none.statusCode).toBe(204);
    const session = await app.inject({
      url: '/puzzles/session?since=2026-12-01T00:00:00Z&kind=idea&key=pin',
      headers: auth('bob-token'),
    });
    expect(session.json<PuzzleSessionView>().waiting).toEqual({ review: 0, unseen: 1 });
  });

  it("serves the stored puzzle line, steps, goal and the game move's explanation", async () => {
    const { app, games } = await withMistake();
    const stored = {
      line: ['d8e7'],
      steps: [[{ uci: 'd8e7', win: 40 }]],
      goal: 'defend',
      lost: false,
      skip: false,
    };
    const explanation = { kind: 'eval', line: ['Ke7'], motif: null, pawns: 0, piece: null };
    Object.assign(games.rows[0]!.mistakes[0]!, { puzzle: stored, explanation });
    const puzzle = (
      await app.inject({ url: '/puzzles/next', headers: auth('bob-token') })
    ).json<PuzzleView>();
    expect(puzzle).toMatchObject({
      line: ['d8e7'],
      steps: stored.steps,
      goal: 'defend',
      lost: false,
      explanation,
    });
  });

  it('schedules the puzzle again from the attempt', async () => {
    const { app, games, row } = await withMistake();
    const attempt = (id: string, token: string, payload: object) =>
      app.inject({ method: 'POST', url: `/puzzles/${id}/attempt`, headers: auth(token), payload });

    const solved = await attempt(row.id, 'bob-token', { success: true, timeMs: 4200 });
    expect(solved.json()).toEqual({
      status: 'improving',
      timesFixed: 1,
      nextDueAt: '2026-12-01T16:00:00.000Z',
    });
    expect(games.attempts[0]).toMatchObject({
      mistakeId: row.id,
      update: { timeMs: 4200, hints: 0, card: { reps: 1 } },
    });
    const helped = await attempt(row.id, 'bob-token', { success: true, timeMs: 1, hints: 2 });
    expect(helped.json()).toMatchObject({ timesFixed: 1 });
    expect(games.attempts[1]).toMatchObject({ update: { hints: 2, card: { reps: 2 } } });
    expect(
      (await app.inject({ url: '/puzzles/next', headers: auth('bob-token') })).statusCode,
    ).toBe(204);

    expect((await attempt(row.id, 'eve-token', { success: true, timeMs: 1 })).statusCode).toBe(404);
    expect((await attempt('nope', 'bob-token', { success: true, timeMs: 1 })).statusCode).toBe(404);
    expect((await attempt(row.id, 'bob-token', { success: 'yes' })).statusCode).toBe(400);
  });

  it('lists the attempts of a puzzle session', async () => {
    const { app, row } = await withMistake();
    const session = (since: string, token = 'bob-token') =>
      app.inject({ url: `/puzzles/session?since=${since}`, headers: auth(token) });

    expect((await session('2026-12-01T00:00:00Z')).json()).toEqual({
      attempts: [],
      waiting: { review: 0, unseen: 1 },
      lichess: false,
    });
    await app.inject({
      method: 'POST',
      url: `/puzzles/${row.id}/attempt`,
      headers: auth('bob-token'),
      payload: { success: false, timeMs: 3000, hints: 1 },
    });
    expect((await session('2026-12-01T00:00:00Z')).json()).toEqual({
      attempts: [
        {
          puzzleId: row.id,
          source: 'mistake',
          gameId: row.gameId,
          ply: row.ply,
          opponent: expect.any(String),
          playedAt: expect.any(String),
          motifs: row.missedMotifs,
          success: false,
          hints: 1,
          timeMs: 3000,
          at: NOW.toISOString(),
          status: row.status,
          nextDueAt: '2026-12-01T12:10:00.000Z',
        },
      ],
      waiting: { review: 0, unseen: 0 },
      lichess: false,
    });
    expect((await session('2026-12-02T00:00:00Z')).json().attempts).toEqual([]);
    expect((await session('2026-12-01T00:00:00Z', 'eve-token')).json().attempts).toEqual([]);
    expect((await session('soon')).statusCode).toBe(400);
    expect((await app.inject({ url: '/puzzles/session?since=2026-12-01' })).statusCode).toBe(401);
  });
});

describe('lichess puzzles', () => {
  const SCHOLAR_MATE = {
    id: 'Mate1',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
    moves: ['g8f6', 'h5f7'],
    rating: 1500,
    themes: ['mate', 'mateIn1', 'opening', 'short'],
  };
  const FORK = { ...SCHOLAR_MATE, id: 'Fork1', rating: 1900, themes: ['fork', 'middlegame'] };

  async function withLichess(...puzzles: (typeof SCHOLAR_MATE)[]) {
    const ctx = await setup(null, true);
    ctx.lichess.puzzles.push(...puzzles);
    await ctx.app.inject({
      method: 'POST',
      url: '/games',
      headers: auth('bob-token'),
      payload: { pgn: SCHOLAR, color: 'black' },
    });
    const game = ctx.games.rows[0]!;
    const row = mistake(game.id, { missedMotifs: ['skewer'], allowedMotifs: [] });
    game.mistakes = [row];
    const next = async (query = '') => {
      const res = await ctx.app.inject({
        url: `/puzzles/next${query}`,
        headers: auth('bob-token'),
      });
      return res.statusCode === 200 ? res.json<PuzzleView>() : res.statusCode;
    };
    const attempt = (id: string, payload: object) =>
      ctx.app.inject({
        method: 'POST',
        url: `/puzzles/${id}/attempt`,
        headers: auth('bob-token'),
        payload,
      });
    return { ...ctx, row, next, attempt };
  }

  it('serves one lichess puzzle by id', async () => {
    const { app } = await withLichess(SCHOLAR_MATE);
    const res = await app.inject({ url: '/puzzles/Mate1', headers: auth('bob-token') });
    expect(res.json<PuzzleView>()).toMatchObject({ id: 'Mate1', source: 'lichess' });
    const gone = await app.inject({ url: '/puzzles/Gone1', headers: auth('bob-token') });
    expect(gone.statusCode).toBe(404);
  });

  it('serves only lichess puzzles of a chosen theme, widening the rating window', async () => {
    const { next, lichess, bob } = await withLichess(SCHOLAR_MATE, FORK);

    expect(await next('?theme=mateIn1')).toEqual({
      id: 'Mate1',
      source: 'lichess',
      gameId: null,
      ply: 0,
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      lastMove: 'g8f6',
      line: ['h5f7'],
      steps: [],
      goal: 'mate',
      mateIn: 1,
      lost: false,
      played: '',
      motifs: SCHOLAR_MATE.themes,
      allowed: [],
      explanation: null,
      status: 'new',
      timesSeen: 0,
      timesFixed: 0,
      opponent: '',
      playedAt: '',
      lichess: { rating: 1500, plays: 1000, playerRating: 1500 },
    });

    lichess.pick.mockClear();
    expect(await next('?theme=fork')).toMatchObject({ id: 'Fork1' });
    expect(lichess.pick.mock.calls.map(([player, o]) => [player, o.min, o.max, o.theme])).toEqual([
      [bob.id, 1350, 1650, 'fork'],
      [bob.id, 1000, 2000, 'fork'],
    ]);

    lichess.pick.mockClear();
    expect(await next('?theme=skewer')).toMatchObject({ id: 'Mate1' });
    expect(lichess.pick.mock.calls.map(([, o]) => o.theme)).toEqual([
      'skewer',
      'skewer',
      undefined,
    ]);
    expect(await next('?theme=nope')).toBe(400);
  });

  it('awards the puzzle rating badges once the rating is settled, showing the highest', async () => {
    const { attempt, lichess, bob, awarded } = await withLichess(SCHOLAR_MATE);
    lichess.ratings.set(bob.id, { rating: 790, deviation: 80, volatility: 0.06, games: 30 });

    const solved = (await attempt('Mate1', { success: true, timeMs: 3000 })).json();
    expect(solved.rating.after).toBeGreaterThanOrEqual(800);
    expect(solved.badges).toEqual([{ key: 'puzzle:800', earnedAt: NOW.toISOString() }]);
    expect(awarded).toEqual([`${bob.id}|puzzle:600`, `${bob.id}|puzzle:800`]);
  });

  it('serves due reviews first, then alternates new lichess puzzles with the own', async () => {
    const { next, attempt, row, lichess, bob } = await withLichess(SCHOLAR_MATE);

    expect(await next()).toMatchObject({ id: 'Mate1' });
    expect((await attempt('Mate1', { success: false, timeMs: 9000 })).statusCode).toBe(200);
    expect(await next()).toMatchObject({ id: row.id, source: 'mistake' });
    await attempt(row.id, { success: true, timeMs: 4000 });
    // The own mistake waits for its review and the failed lichess puzzle is not due yet.
    lichess.puzzles.push({ ...FORK, rating: 1450 });
    expect(await next()).toMatchObject({ id: 'Fork1' });

    lichess.reviews.get(`${bob.id}|Mate1`)!.nextDueAt = new Date(NOW.getTime() - 1000);
    Object.assign(row, { nextDueAt: new Date(NOW.getTime() - 500), card: { reps: 1 } });
    expect(await next()).toMatchObject({ id: row.id });
    row.nextDueAt = new Date(NOW.getTime() + 60_000);
    expect(await next()).toMatchObject({ id: 'Mate1', timesSeen: 1 });
  });

  it('keeps a focus on the own puzzles first, then lichess puzzles of its theme', async () => {
    const { next, attempt, row } = await withLichess(SCHOLAR_MATE, { ...FORK, rating: 1500 });

    expect(await next('?kind=idea&key=skewer')).toMatchObject({ id: row.id });
    await attempt(row.id, { success: true, timeMs: 4000 });
    expect(await next('?kind=idea&key=skewer')).toMatchObject({ id: 'Mate1' });
    expect(await next('?kind=idea&key=fork')).toMatchObject({ id: 'Fork1' });
    expect(await next('?kind=opening&key=Italian')).toBe(204);
  });

  it('rates only the first try and drops a puzzle solved cleanly at once', async () => {
    const { attempt, lichess, bob, rebuilt } = await withLichess(SCHOLAR_MATE, {
      ...FORK,
      rating: 1500,
    });

    const solved = await attempt('Mate1', { success: true, timeMs: 3000 });
    const first = solved.json();
    expect(first).toMatchObject({ status: 'new', timesFixed: 0, nextDueAt: null });
    expect(first.rating.before).toBe(1500);
    expect(first.rating.after).toBeGreaterThan(1500);
    expect(lichess.ratings.get(bob.id)).toMatchObject({ games: 1 });
    // A new rating is provisional: no badge yet.
    expect(first.badges).toEqual([]);

    const again = (await attempt('Mate1', { success: false, timeMs: 3000 })).json();
    expect(again.rating).toEqual({ before: first.rating.after, after: first.rating.after });
    expect(again.nextDueAt).toEqual(expect.any(String));
    expect(again.badges).toEqual([]);

    const helped = (await attempt('Fork1', { success: true, timeMs: 3000, hints: 1 })).json();
    expect(helped.rating.after).toBeLessThan(helped.rating.before);
    expect(helped.nextDueAt).toEqual(expect.any(String));
    expect(rebuilt).toEqual([bob.id, bob.id, bob.id]);

    expect((await attempt('Nope1', { success: true, timeMs: 1 })).statusCode).toBe(404);
    expect((await attempt('x', { success: true, timeMs: 1 })).statusCode).toBe(404);
    const without = await setup();
    const res = await without.app.inject({
      method: 'POST',
      url: '/puzzles/Mate1/attempt',
      headers: auth('bob-token'),
      payload: { success: true, timeMs: 1 },
    });
    expect(res.statusCode).toBe(404);
  });

  it('lists lichess attempts in the session and counts their reviews', async () => {
    const { app, attempt, lichess, bob } = await withLichess(SCHOLAR_MATE);
    const session = async (query = '') =>
      (
        await app.inject({
          url: `/puzzles/session?since=2026-12-01T00:00:00Z${query}`,
          headers: auth('bob-token'),
        })
      ).json<PuzzleSessionView>();

    await attempt('Mate1', { success: false, timeMs: 3000, hints: 1 });
    lichess.reviews.get(`${bob.id}|Mate1`)!.nextDueAt = new Date(NOW.getTime() - 1000);
    expect(await session()).toEqual({
      attempts: [
        {
          puzzleId: 'Mate1',
          source: 'lichess',
          gameId: null,
          ply: 0,
          opponent: '',
          playedAt: NOW.toISOString(),
          motifs: SCHOLAR_MATE.themes,
          success: false,
          hints: 1,
          timeMs: 3000,
          at: NOW.toISOString(),
          status: 'new',
          nextDueAt: '2026-12-01T12:10:00.000Z',
        },
      ],
      waiting: { review: 1, unseen: 1 },
      lichess: true,
    });
    expect(await session('&theme=fork')).toMatchObject({
      waiting: { review: 0, unseen: 0 },
      lichess: true,
    });
    expect(await session('&theme=mateIn1')).toMatchObject({ waiting: { review: 1, unseen: 0 } });
    expect(await session('&kind=opening&key=Italian')).toMatchObject({
      waiting: { review: 0, unseen: 0 },
      lichess: false,
    });
  });
});

function fakeModel(answers: string[], refused = false) {
  const prompts: string[] = [];
  const systems: string[] = [];
  const model: CoachModel = {
    async complete(request, onText) {
      prompts.push(request.prompt);
      systems.push(request.system);
      const text = answers.shift() ?? '';
      onText?.(text);
      return { text, inputTokens: 100, outputTokens: 20, refused };
    },
  };
  return { model, prompts, systems };
}

async function analysedGame(
  model: CoachModel | null,
  withCoach = true,
  ownModel: CoachModel | null = null,
) {
  const store = new MemoryStore();
  const service = new Coach({
    model,
    budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 100_000 }),
    cache: store,
    models: { fast: 'fast', deep: 'deep' },
  });
  const own = ownModel && service.withOwnKey(ownModel, { fast: 'own-fast', deep: 'own-deep' });
  const ctx = await setup(
    withCoach ? { service, summariesPerDay: 1, threesPerDay: 1 } : null,
    false,
    own && (async (accountId) => (accountId === 'a1' ? own : null)),
  );
  await ctx.app.inject({
    method: 'POST',
    url: '/games',
    headers: auth('bob-token'),
    payload: { pgn: SCHOLAR, color: 'black' },
  });
  const game = ctx.games.rows[0]!;
  game.analysisStatus = 'done';
  game.blackAccuracy = 40;
  game.mistakes = [mistake(game.id)];
  const ask = (payload: object, token = 'bob-token', id = game.id, headers = {}) =>
    ctx.app.inject({
      method: 'POST',
      url: `/games/${id}/summary`,
      headers: { ...auth(token), ...headers },
      payload,
    });
  return { ...ctx, game, ask };
}

describe('POST /games/:id/summary', () => {
  const LESSONS = '3... Nf6 left f7 to the queen.\nCheck every capture on f7.\nDevelop with tempo.';

  it('stores the lessons of the model and serves them again', async () => {
    const { model, prompts } = fakeModel([LESSONS]);
    const { ask, games, game } = await analysedGame(model);
    await games.repo.saveReasons(game.id, [
      { ply: 6, text: 'Develop', comment: '', verdict: { class: 'blunder', best: 'd8e7' } },
    ]);

    const first = (await ask({ lang: 'en' })).json<GameSummaryResponse>();
    expect(first).toEqual({
      summary: {
        lang: 'en',
        lessons: LESSONS.split('\n'),
        source: 'llm',
        createdAt: NOW.toISOString(),
      },
      limited: false,
    });
    expect(prompts[0]).toContain('Player color: Black');
    expect(prompts[0]).toContain('Accuracy: player 40%');
    expect(prompts[0]).toContain("player's reason: “Develop”");
    expect(games.summaries).toHaveLength(1);

    expect((await ask({ lang: 'en' })).json<GameSummaryResponse>()).toEqual(first);
    expect(prompts).toHaveLength(1);
  });

  it('writes facts lessons once the daily AI summary is used', async () => {
    const { model, prompts } = fakeModel([LESSONS]);
    const { ask, games } = await analysedGame(model);
    await ask({ lang: 'en' });

    const fr = (await ask({ lang: 'fr', tone: 'strict' })).json<GameSummaryResponse>();
    expect(fr.limited).toBe(true);
    expect(fr.summary.source).toBe('facts');
    expect(fr.summary.lessons[0]).toMatch(/^3\.\.\. Cf6 était une gaffe : 3\.\.\. De7/);
    expect(prompts).toHaveLength(1);
    expect(games.summaries).toHaveLength(1);
  });

  it("lifts the daily limit for an account on its own key, and uses that key's model", async () => {
    const shared = fakeModel([LESSONS]);
    const own = fakeModel([LESSONS]);
    const { ask } = await analysedGame(shared.model, true, own.model);
    await ask({ lang: 'en' });

    const stranger = await ask({ lang: 'fr' }, 'bob-token', undefined, { 'x-test-account': 'a2' });
    expect(stranger.json<GameSummaryResponse>().limited).toBe(true);
    const mine = await ask({ lang: 'fr' }, 'bob-token', undefined, { 'x-test-account': 'a1' });
    expect(mine.json<GameSummaryResponse>()).toMatchObject({
      summary: { source: 'llm' },
      limited: false,
    });
    expect(shared.prompts).toHaveLength(1);
    expect(own.prompts).toHaveLength(1);
  });

  it('does not store facts lessons', async () => {
    const refusing = await analysedGame(fakeModel(['No.'], true).model);
    const refused = (await refusing.ask({ lang: 'en' })).json<GameSummaryResponse>();
    expect(refused).toMatchObject({ summary: { source: 'facts' }, limited: false });
    expect(refusing.games.summaries).toHaveLength(0);

    const noCoach = await analysedGame(null, false);
    expect((await noCoach.ask({ lang: 'en' })).json<GameSummaryResponse>().summary.source).toBe(
      'facts',
    );
  });

  it('answers only the owner of an analysed game', async () => {
    const { ask, game } = await analysedGame(null);
    expect((await ask({ lang: 'en' }, 'nobody')).statusCode).toBe(401);
    expect((await ask({ lang: 'en' }, 'eve-token')).statusCode).toBe(404);
    expect((await ask({ lang: 'en' }, 'bob-token', 'nope')).statusCode).toBe(404);
    expect((await ask({ lang: 'de' })).statusCode).toBe(400);
    game.analysisStatus = 'running';
    expect((await ask({ lang: 'en' })).statusCode).toBe(409);
  });
});

describe('GET /games/:id/three', () => {
  const LINE = '3... Nf6 let the queen take on f7: guard f7 first.';
  const three = (
    ctx: Awaited<ReturnType<typeof analysedGame>>,
    query = 'lang=en',
    id = ctx.game.id,
    token = 'bob-token',
  ) => ctx.app.inject({ method: 'GET', url: `/games/${id}/three?${query}`, headers: auth(token) });

  it('waits for the analysis, then links each thing to its lesson and caches the words', async () => {
    const { model, prompts } = fakeModel([LINE]);
    const ctx = await analysedGame(model);
    await ctx.games.repo.saveReasons(ctx.game.id, [
      { ply: 6, text: 'Develop', comment: '', verdict: { class: 'blunder', best: 'd8e7' } },
    ]);
    ctx.game.analysisStatus = 'running';
    expect((await three(ctx)).json<ThreeThingsResponse>()).toEqual({
      status: 'pending',
      gameId: ctx.game.id,
    });

    ctx.game.analysisStatus = 'done';
    const first = (await three(ctx)).json<ThreeThingsResponse>();
    expect(first).toEqual({
      status: 'ready',
      gameId: ctx.game.id,
      three: {
        lang: 'en',
        things: [{ ply: 6, text: LINE, link: { kind: 'lesson', id: 'checkmate' } }],
        source: 'llm',
        createdAt: NOW.toISOString(),
      },
      limited: false,
    });
    expect(prompts[0]).toContain("player's reason: “Develop”");
    expect((await three(ctx)).json<ThreeThingsResponse>()).toEqual(first);
    expect(prompts).toHaveLength(1);
    expect(ctx.games.threes).toHaveLength(1);
  });

  it('finds a game played on Sparring by its session id', async () => {
    const ctx = await analysedGame(null, false);
    ctx.game.source = 'app';
    ctx.game.externalId = '0b7e2a4c-1d3f-4a5b-8c6d-7e8f9a0b1c2d';
    const res = (await three(ctx, 'lang=fr', ctx.game.externalId)).json<ThreeThingsResponse>();
    expect(res).toMatchObject({ status: 'ready', gameId: ctx.game.id, three: { source: 'facts' } });
    if (res.status === 'ready')
      expect(res.three.things[0]!.text).toMatch(/^3\.\.\. Cf6 était une gaffe/);
  });

  it('writes facts once the daily AI three things are used, and nothing for a clean game', async () => {
    const { model, prompts } = fakeModel([LINE, LINE]);
    const ctx = await analysedGame(model);
    await ctx.app.inject({
      method: 'POST',
      url: `/games/${ctx.game.id}/summary`,
      headers: auth('bob-token'),
      payload: { lang: 'en' },
    });
    expect((await three(ctx)).json<ThreeThingsResponse>()).toMatchObject({
      limited: false,
      three: { source: 'llm' },
    });
    const limited = (await three(ctx, 'lang=fr')).json<ThreeThingsResponse>();
    expect(limited).toMatchObject({ status: 'ready', limited: true, three: { source: 'facts' } });
    expect(ctx.games.threes).toHaveLength(1);

    ctx.game.mistakes = [];
    const clean = (await three(ctx, 'lang=fr')).json<ThreeThingsResponse>();
    expect(clean).toMatchObject({ status: 'ready', limited: false, three: { things: [] } });
    expect(prompts).toHaveLength(2);
  });

  it('asks the deep model once a day when its answer cannot be used, and counts the try', async () => {
    const { model, prompts } = fakeModel(['One line.\nAnd another one.', LINE]);
    const ctx = await analysedGame(model);
    for (let i = 0; i < 2; i++) {
      expect((await three(ctx)).json<ThreeThingsResponse>()).toMatchObject({
        limited: false,
        three: { source: 'facts' },
      });
    }
    expect(prompts).toHaveLength(1);
    expect((await three(ctx, 'lang=fr')).json<ThreeThingsResponse>()).toMatchObject({
      limited: true,
    });

    ctx.games.threes[0]!.createdAt = new Date(NOW.getTime() - 86_400_000);
    expect((await three(ctx)).json<ThreeThingsResponse>()).toMatchObject({
      three: { source: 'llm' },
    });
    expect(prompts).toHaveLength(2);
  });

  it('answers only the owner, and stops on a failed analysis', async () => {
    const ctx = await analysedGame(null);
    expect((await three(ctx, 'lang=en', ctx.game.id, 'nobody')).statusCode).toBe(401);
    expect((await three(ctx, 'lang=en', ctx.game.id, 'eve-token')).statusCode).toBe(404);
    expect((await three(ctx, 'lang=en', 'nope')).statusCode).toBe(404);
    expect((await three(ctx, 'lang=de')).statusCode).toBe(400);
    ctx.game.analysisStatus = 'failed';
    expect((await three(ctx)).statusCode).toBe(409);
  });
});

const NF6 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
const analysisRow = (ply: number, fen: string, moveUci: string, multipv: object[]) => ({
  ply,
  fen,
  moveUci,
  evalCp: 0,
  mate: null,
  bestMove: null,
  pv: [],
  multipv,
  classification: 'best',
  winBefore: 50,
  winAfter: 50,
  depth: 18,
  clockMs: null,
  note: null,
  explanation: null,
  human: null,
});

const scholarAnalyses = (gameId: string) => [
  { gameId, ...analysisRow(6, NF6, 'g8f6', [{ moves: ['d8e7', 'h5e5'], score: { cp: 0 } }]) },
  {
    gameId,
    ...analysisRow(
      7,
      'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      'h5f7',
      [{ moves: ['h5f7'], score: { mate: 1 } }],
    ),
  },
];

describe('POST /games/:id/comments', () => {
  async function firstOnline(model: CoachModel | null, withCoach = true) {
    const ctx = await analysedGame(model, withCoach);
    ctx.game.analyses = scholarAnalyses(ctx.game.id);
    // A quiet reply that keeps White better: no template fits, so the model is asked.
    ctx.game.analyses[1]!.multipv = [{ moves: ['d2d3'], score: { cp: 250 } }];
    ctx.game.firstOnline = true;
    const comments = (payload: object = { lang: 'en' }, token = 'bob-token', id = ctx.game.id) =>
      ctx.app.inject({
        method: 'POST',
        url: `/games/${id}/comments`,
        headers: auth(token),
        payload,
      });
    return { ...ctx, comments };
  }

  it("comments each of the player's mistakes once per setting and serves the stored comment", async () => {
    const { model, prompts, systems } = fakeModel([
      'Nf6 lets the queen take on f7.',
      'Nf6 leaves f7 to the queen.',
    ]);
    const { comments, games } = await firstOnline(model);
    const first = (await comments({ lang: 'en', simple: true })).json<MoveCommentsResponse>();
    expect(first.limited).toBe(false);
    expect(first.comments).toEqual([
      { ply: 6, text: 'Nf6 lets the queen take on f7.', source: 'coach' },
    ]);
    expect(systems[0]).toContain('The player is a beginner');
    expect(games.comments).toHaveLength(1);

    expect((await comments({ lang: 'en', simple: true })).json<MoveCommentsResponse>()).toEqual(
      first,
    );
    expect(prompts).toHaveLength(1);
    expect(games.comments).toHaveLength(1);

    expect((await comments({ lang: 'en' })).json<MoveCommentsResponse>().comments).toEqual([
      { ply: 6, text: 'Nf6 leaves f7 to the queen.', source: 'coach' },
    ]);
    expect(games.comments.map((c) => c.style)).toEqual(['neutral-simple', 'neutral']);
  });

  it('still answers with a comment it could not save', async () => {
    const { comments, games } = await firstOnline(
      fakeModel(['Nf6 lets the queen take on f7.']).model,
    );
    games.repo.saveComment = () => Promise.reject(new Error('db down'));
    const res = await comments();
    expect(res.statusCode).toBe(200);
    expect(res.json<MoveCommentsResponse>().comments[0]).toMatchObject({ ply: 6, source: 'coach' });
  });

  it('gives facts for now, unsaved, when the coach writes nothing', async () => {
    const refusing = await firstOnline(fakeModel(['No.', 'No.'], true).model);
    const refused = (await refusing.comments()).json<MoveCommentsResponse>();
    expect(refused.comments.map((c) => c.ply)).toEqual([6]);
    expect(refused.comments[0]!.source).toBe('facts');
    expect(refused.comments[0]!.text.length).toBeGreaterThan(0);
    expect(refused.limited).toBe(true);
    expect(refusing.games.comments).toHaveLength(0);

    const noCoach = await firstOnline(null, false);
    expect((await noCoach.comments()).json<MoveCommentsResponse>()).toMatchObject({
      comments: [{ ply: 6, source: 'facts' }],
      limited: false,
    });
  });

  it('answers only the owner of an analysed first online game', async () => {
    const { comments, game } = await firstOnline(null);
    expect((await comments({ lang: 'en' }, 'nobody')).statusCode).toBe(401);
    expect((await comments({ lang: 'en' }, 'eve-token')).statusCode).toBe(404);
    expect((await comments({ lang: 'de' })).statusCode).toBe(400);
    game.analysisStatus = 'running';
    expect((await comments()).statusCode).toBe(409);
    game.analysisStatus = 'done';
    game.firstOnline = false;
    expect((await comments()).statusCode).toBe(404);
  });
});

describe('POST /games/:id/moves/:ply/comment', () => {
  async function commented(model: CoachModel | null, withCoach = true) {
    const ctx = await analysedGame(model, withCoach);
    ctx.game.analyses = scholarAnalyses(ctx.game.id);
    const comment = (ply: number, token = 'bob-token', simple?: boolean) =>
      ctx.app.inject({
        method: 'POST',
        url: `/games/${ctx.game.id}/moves/${ply}/comment`,
        headers: auth(token),
        payload: { lang: 'en', ...(simple && { simple }) },
      });
    return { ...ctx, comment };
  }

  const events = (body: string) =>
    body
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as object);

  it('sends the steps of the model on a move of the player', async () => {
    const steps = [
      {
        text: 'Nf6 leaves f7 to the queen.',
        line: 'played',
        plies: 1,
        arrows: [{ from: 'h5', to: 'f7', color: 'danger' }],
        squares: [{ square: 'f7', color: 'danger' }],
      },
      {
        text: 'Qe7 guards f7.',
        line: 'best',
        plies: 1,
        arrows: [{ from: 'e7', to: 'f7', color: 'good' }],
        squares: [],
      },
    ];
    const { model, prompts } = fakeModel([JSON.stringify({ steps })]);
    const { comment } = await commented(model);
    const response = await comment(6);
    expect(response.headers['content-type']).toContain('application/x-ndjson');
    expect(events(response.body)).toEqual([
      { type: 'stage', stage: 'thinking' },
      { type: 'stage', stage: 'checking' },
      {
        type: 'done',
        text: 'Nf6 leaves f7 to the queen. Qe7 guards f7.',
        source: 'llm',
        steps: [
          {
            ...steps[0],
            fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
            lastMove: 'g8f6',
          },
          {
            ...steps[1],
            fen: 'r1b1kbnr/ppppqppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
            lastMove: 'd8e7',
          },
        ],
      },
    ]);
    expect(prompts[0]).toContain('Nf6');
    expect(prompts).toHaveLength(1);
  });

  it('explains in simple words when the player asks for them', async () => {
    const { model, systems } = fakeModel(['']);
    const { comment } = await commented(model);
    await comment(6, 'bob-token', true);
    expect(systems[0]).toContain('The player is a beginner');
  });

  it('streams a plain comment when the steps do not hold', async () => {
    const { model, prompts } = fakeModel(['not json', 'still not json', 'Nf6 leaves f7 to Qxf7#.']);
    const { comment } = await commented(model);
    expect(events((await comment(6)).body)).toEqual([
      { type: 'stage', stage: 'thinking' },
      { type: 'stage', stage: 'checking' },
      { type: 'stage', stage: 'retrying' },
      { type: 'stage', stage: 'checking' },
      { type: 'stage', stage: 'writing' },
      { type: 'delta', text: 'Nf6 leaves f7 to Qxf7#.' },
      { type: 'done', text: 'Nf6 leaves f7 to Qxf7#.', source: 'llm' },
    ]);
    expect(prompts).toHaveLength(3);
  });

  it('answers only the owner, for a stored move, with a coach', async () => {
    const { comment } = await commented(null);
    expect((await comment(6, 'eve-token')).statusCode).toBe(404);
    expect((await comment(40)).statusCode).toBe(404);
    const noCoach = await commented(null, false);
    expect((await noCoach.comment(6)).statusCode).toBe(503);
  });
});
