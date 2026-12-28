import type { Opportunity } from '@sparring/coach';
import type { OfferedOpportunity, PlayRatingRow, RevengeTargetRow, ScoutRow } from '@sparring/db';
import { parsePgn, toLichess, type PlayerProfile, type ServerMessage } from '@sparring/shared';
import { Chess } from 'chess.js';
import type { GameRepo } from '@sparring/db';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { buildApp, type AppDeps } from '../app.js';
import { memoryAdaptive } from '../adaptive/memory.js';
import { memoryAccountRepo, memoryAppConnectionRepo, ownedTokens } from '../auth/memory.js';
import { SESSION_COOKIE } from '../auth/sessions.js';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import type { PitfallAim, PlayerPitfalls } from '../revenge/pitfalls.js';
import type { EstimateRepo } from '../skills/estimate.js';
import type { PlayEngine, PlayRequest } from './engine.js';
import { SessionStore } from './store.js';

type ChancesRepo = NonNullable<AppDeps['chances']>['repo'];
type RevengeDeps = NonNullable<AppDeps['revenge']>;

const up = () => Promise.resolve();
const WEB = 'http://localhost:5173';
const engine: PlayEngine = {
  play: async () => ({ uci: 'e7e5' }),
  offer: async () => null,
  evaluate: async () => 0,
};

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  await close?.();
});

async function connect(
  playEngine: PlayEngine | null = engine,
  sessions = new SessionStore(),
  chances: AppDeps['chances'] = null,
  revenge: AppDeps['revenge'] = null,
  pitfalls: AppDeps['pitfalls'] = null,
  scouts: AppDeps['scouts'] = null,
  training: AppDeps['training'] = null,
  auth: AppDeps['auth'] = null,
  games: AppDeps['games'] = null,
  more: Partial<AppDeps> = {},
) {
  const app = await buildApp({
    webOrigin: WEB,
    version: 'test',
    checks: { database: up, engine: up },
    engine: playEngine,
    sessions,
    chances,
    revenge,
    pitfalls,
    scouts,
    training,
    auth,
    games,
    ...more,
  });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  close = () => app.close();
  const open = async (headers: Record<string, string> = {}) => {
    const ws = new WebSocket(`${address.replace('http', 'ws')}/ws/play`, { headers });
    await new Promise((resolve, reject) => ws.once('open', resolve).once('error', reject));
    const inbox: ServerMessage[] = [];
    const waiters: (() => void)[] = [];
    ws.on('message', (data) => {
      inbox.push(JSON.parse(String(data)) as ServerMessage);
      waiters.splice(0).forEach((w) => w());
    });
    const next = async (): Promise<ServerMessage> => {
      while (inbox.length === 0) await new Promise<void>((resolve) => waiters.push(resolve));
      return inbox.shift() as ServerMessage;
    };
    const send = (message: unknown) => ws.send(JSON.stringify(message));
    return { ws, next, send };
  };
  return { open, sessions, app };
}

const gift: Opportunity = {
  uci: 'd7d5',
  san: 'd5',
  reply: 'e4d5',
  replySan: 'exd5',
  line: ['exd5'],
  theme: 'hangingPiece',
  motifs: ['hangingPiece'],
  gain: 15,
  win: 65,
};

const start = { type: 'game.start', color: 'white', rating: 1500, timeControl: null };

describe('WS /ws/play', () => {
  it('plays a move against the engine', async () => {
    const { open } = await connect();
    const client = await open();
    client.send(start);
    const started = await client.next();
    expect(started).toMatchObject({ type: 'game.started', game: { color: 'white', moves: [] } });
    client.send({ type: 'move', uci: 'e2e4' });
    expect(await client.next()).toMatchObject({ type: 'move.ack', uci: 'e2e4' });
    expect(await client.next()).toMatchObject({ type: 'engine.move', uci: 'e7e5' });
    client.ws.terminate();
  });

  it('rejects malformed messages and moves without a game', async () => {
    const { open } = await connect();
    const client = await open();
    client.ws.send('not json');
    expect(await client.next()).toEqual({ type: 'error', code: 'bad-message' });
    client.send({ type: 'move', uci: 'e2e4' });
    expect(await client.next()).toEqual({ type: 'error', code: 'no-game' });
    client.ws.terminate();
  });

  it('reports a missing engine', async () => {
    const { open } = await connect(null);
    const client = await open();
    client.send(start);
    expect(await client.next()).toEqual({ type: 'error', code: 'engine-unavailable' });
    client.ws.terminate();
  });

  it('resumes a game after a reconnect', async () => {
    const { open, sessions } = await connect();
    const first = await open();
    first.send({ ...start, moves: ['d2d4', 'd7d5'] });
    const started = await first.next();
    if (started.type !== 'game.started') throw new Error(started.type);
    first.ws.close();
    await new Promise((resolve) => first.ws.once('close', resolve));

    const second = await open();
    second.send({ type: 'game.resume', gameId: started.game.gameId });
    expect(await second.next()).toMatchObject({
      type: 'game.started',
      game: { gameId: started.game.gameId, moves: ['d2d4', 'd7d5'] },
    });
    second.send({ type: 'game.resume', gameId: 'missing' });
    expect(await second.next()).toEqual({ type: 'error', code: 'game-not-found' });
    expect(sessions.size).toBe(1);
    second.ws.terminate();
  });

  it('moves a game to the newest connection and keeps it there', async () => {
    const { open } = await connect();
    const first = await open();
    first.send(start);
    const started = await first.next();
    if (started.type !== 'game.started') throw new Error(started.type);

    const second = await open();
    second.send({ type: 'game.resume', gameId: started.game.gameId });
    expect(await second.next()).toMatchObject({ type: 'game.started' });
    expect(await first.next()).toEqual({ type: 'error', code: 'game-taken' });

    first.ws.close();
    await new Promise((resolve) => first.ws.once('close', resolve));
    second.send({ type: 'move', uci: 'e2e4' });
    expect(await second.next()).toMatchObject({ type: 'move.ack', uci: 'e2e4' });
    expect(await second.next()).toMatchObject({ type: 'engine.move', uci: 'e7e5' });
    second.ws.terminate();
  });

  it('saves the chances of a player who sends a device token', async () => {
    const players = memoryPlayerRepo();
    await players.addToken('p1', hashToken('secret'));
    const saved: OfferedOpportunity[] = [];
    const repo: ChancesRepo = {
      offered: async (chance) => void saved.push(chance),
      answered: async () => {},
      truncate: async () => {},
      setPuzzle: async () => {},
      history: async () => [],
    };
    // The session offers a chance on most moves, not all.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const gifting: PlayEngine = {
      ...engine,
      play: async () => ({ uci: 'd7d5' }),
      offer: async () => gift,
    };
    const { open } = await connect(gifting, new SessionStore(), {
      players,
      repo,
      profile: async () => null,
    });
    const client = await open();
    client.send({ ...start, opportunity: 'on', token: 'secret' });
    await client.next();
    client.send({ type: 'move', uci: 'e2e4' });
    let message = await client.next();
    while (message.type !== 'opportunity.offered') message = await client.next();
    expect(saved).toMatchObject([
      { playerId: 'p1', ply: 2, offeredMove: 'd7d5', expectedReply: 'e4d5', level: 'normal' },
    ]);
    client.ws.terminate();
  });

  it("fits a known player's chances to their record", async () => {
    const players = memoryPlayerRepo();
    await players.addToken('p1', hashToken('secret'));
    const history = vi.fn(async () =>
      Array.from({ length: 3 }, () => ({ theme: 'fork', taken: false })),
    );
    const repo: ChancesRepo = {
      offered: async () => {},
      answered: async () => {},
      truncate: async () => {},
      setPuzzle: async () => {},
      history,
    };
    const profile = async () => ({ missedMotifs: [{ motif: 'pin', count: 4 }] }) as PlayerProfile;
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const offer = vi.fn<PlayEngine['offer']>(async () => null);
    const { open } = await connect({ ...engine, offer }, new SessionStore(), {
      players,
      repo,
      profile,
    });
    const client = await open();
    client.send({ ...start, opportunity: 'on', token: 'secret' });
    await client.next();
    client.send({ type: 'move', uci: 'e2e4' });
    while ((await client.next()).type !== 'engine.move');
    expect(history).toHaveBeenCalledWith('p1', 50);
    expect(offer.mock.calls[0]?.[1].choice).toEqual({
      themeWeights: { pin: 3, fork: 1.5 },
      findTarget: 0.6,
    });
    client.ws.terminate();
  });

  it("gives the engine a known player's own rating on the Lichess scale", async () => {
    const players = memoryPlayerRepo();
    await players.addToken('p1', hashToken('secret'));
    const repo: ChancesRepo = {
      offered: async () => {},
      answered: async () => {},
      truncate: async () => {},
      setPuzzle: async () => {},
      history: async () => [],
    };
    const rating = vi.fn(async () => ({
      rating: 900,
      source: 'chesscom' as const,
      timeClass: 'blitz',
    }));
    const play = vi.fn<PlayEngine['play']>(async () => ({ uci: 'e7e5' }));
    const { open } = await connect({ ...engine, play }, new SessionStore(), {
      players,
      repo,
      profile: async () => null,
      rating,
    });
    const client = await open();
    client.send({ ...start, token: 'secret' });
    await client.next();
    client.send({ type: 'move', uci: 'e2e4' });
    while ((await client.next()).type !== 'engine.move');
    expect(rating).toHaveBeenCalledWith('p1', null);
    expect(play.mock.calls[0]?.[1].playerRating).toBe(toLichess(900, 'blitz'));
    client.ws.terminate();
  });

  it("plays for the signed-in account's player without a device token", async () => {
    const players = memoryPlayerRepo();
    const bob = await players.createChesscom('bob');
    const accounts = memoryAccountRepo(players);
    const repo: ChancesRepo = {
      offered: async () => {},
      answered: async () => {},
      truncate: async () => {},
      setPuzzle: async () => {},
      history: async () => [],
    };
    const rating = vi.fn(async () => null);
    const { open, app } = await connect(
      engine,
      new SessionStore(),
      {
        players: { ...players, ...ownedTokens(players, accounts.owners) },
        repo,
        profile: async () => null,
        rating,
      },
      null,
      null,
      null,
      null,
      {
        sessions: { secret: 'x'.repeat(32), secure: false, webOrigin: WEB, accounts },
        account: {
          accounts,
          passwords: { hash: async (p) => p, verify: async (h, p) => h === p },
          mail: async () => {},
          webOrigin: WEB,
          coachKeys: false,
          naturalVoice: false,
        },
        chesscom: { accounts, players, location: async () => undefined },
        oauth: { accounts, providers: [], apiUrl: WEB, webOrigin: WEB },
        coachKey: { accounts, secret: null, check: async () => 'ok' },
        apps: { apps: memoryAppConnectionRepo(), accounts },
      },
    );
    const signedUp = await app.inject({
      method: 'POST',
      url: '/account/signup',
      payload: { email: 'bob@example.com', password: 'correct horse' },
    });
    accounts.owners.set(bob.id, accounts.accounts[0]!.id);
    const cookie = signedUp.cookies.find((c) => c.name === SESSION_COOKIE)!;

    const foreign = await open({
      cookie: `${cookie.name}=${cookie.value}`,
      origin: 'https://evil.example',
    });
    foreign.send(start);
    await foreign.next();
    expect(rating).not.toHaveBeenCalled();
    foreign.ws.terminate();

    const client = await open({ cookie: `${cookie.name}=${cookie.value}`, origin: WEB });
    client.send(start);
    await client.next();
    expect(rating).toHaveBeenCalledWith(bob.id, null);
    client.ws.terminate();

    const carl = await players.createChesscom('carl');
    accounts.owners.set(carl.id, accounts.accounts[0]!.id);
    rating.mockClear();
    const named = await open({ cookie: `${cookie.name}=${cookie.value}`, origin: WEB });
    named.send({ ...start, player: 'Carl' });
    await named.next();
    expect(rating).toHaveBeenCalledWith(carl.id, null);
    named.ws.terminate();
  });

  it("records a known player's finished game for their daily plan", async () => {
    const players = memoryPlayerRepo();
    await players.addToken('p1', hashToken('secret'));
    const recordBotGame = vi.fn(async () => {});
    const repo: ChancesRepo = {
      offered: async () => {},
      answered: async () => {},
      truncate: async () => {},
      setPuzzle: async () => {},
      history: async () => [],
    };
    const { open } = await connect(
      engine,
      new SessionStore(),
      { players, repo, profile: async () => null },
      null,
      null,
      null,
      { recordBotGame },
    );
    const client = await open();
    client.send({ ...start, moves: ['d2d4', 'd7d5'], token: 'secret' });
    await client.next();
    client.send({ type: 'move', uci: 'e2e4' });
    while ((await client.next()).type !== 'engine.move');
    client.send({ type: 'resign' });
    while ((await client.next()).type !== 'game.over');
    await vi.waitFor(() => expect(recordBotGame).toHaveBeenCalledOnce());
    expect(recordBotGame).toHaveBeenCalledWith('p1', {
      sessionId: expect.any(String),
      result: 'loss',
      reason: 'resign',
      plies: 2,
      revenge: false,
      opportunity: false,
      imitate: false,
      warnings: 0,
    });

    const guest = await open();
    guest.send(start);
    await guest.next();
    guest.send({ type: 'resign' });
    while ((await guest.next()).type !== 'game.over');
    expect(recordBotGame).toHaveBeenCalledOnce();
    client.ws.terminate();
    guest.ws.terminate();
  });

  it("warns a beginner before a losing move and eases the coach's support after calm games", async () => {
    const players = memoryPlayerRepo();
    const player = (await players.createSparring('Léa', 'lea.aa'))!;
    await players.addToken(player.id, hashToken('secret'));
    const recordBotGame = vi.fn(async () => {});
    const recentWarnings = vi.fn(async () => [1, 0, 0]);
    const repo: ChancesRepo = {
      offered: async () => {},
      answered: async () => {},
      truncate: async () => {},
      setPuzzle: async () => {},
      history: async () => [],
    };
    const { open } = await connect(
      { ...engine, evaluate: async (fen) => (fen.split(' ')[1] === 'b' ? 900 : 0) },
      new SessionStore(),
      { players, repo, profile: async () => null },
      null,
      null,
      null,
      { recordBotGame },
      null,
      null,
      { support: { players, warnings: { recentWarnings } } },
    );
    const client = await open();
    client.send({ ...start, moves: ['e2e4', 'd7d5'], token: 'secret' });
    await client.next();
    client.send({ type: 'move', uci: 'd1g4', ask: true });
    expect(await client.next()).toEqual({
      type: 'move.warning',
      warning: { uci: 'd1g4', mate: null, hanging: [{ square: 'g4', piece: 'q' }], loss: 9 },
    });
    client.send({ type: 'move', uci: 'd1g4' });
    expect(await client.next()).toMatchObject({ type: 'move.ack', uci: 'd1g4' });
    client.send({ type: 'resign' });
    while ((await client.next()).type !== 'game.over');
    await vi.waitFor(() => expect(player.coachSupport).toBe(2));
    expect(recordBotGame).toHaveBeenCalledWith(player.id, expect.objectContaining({ warnings: 1 }));
    expect(recentWarnings).toHaveBeenCalledWith(player.id, null, 3);
    expect(player.levelUp).toBe(false);
    client.ws.terminate();
  });

  it('offers the full coach once calm games fade the support to off', async () => {
    const players = memoryPlayerRepo();
    const player = (await players.createSparring('Léa', 'lea.ac'))!;
    await players.addToken(player.id, hashToken('secret'));
    await players.setCoachSupport(player.id, 1);
    const { open } = await connect(
      engine,
      new SessionStore(),
      {
        players,
        repo: {
          offered: async () => {},
          answered: async () => {},
          truncate: async () => {},
          setPuzzle: async () => {},
          history: async () => [],
        },
        profile: async () => null,
      },
      null,
      null,
      null,
      { recordBotGame: async () => {} },
      null,
      null,
      { support: { players, warnings: { recentWarnings: async () => [0, 0, 1] } } },
    );
    const client = await open();
    client.send({ ...start, token: 'secret' });
    await client.next();
    client.send({ type: 'resign' });
    while ((await client.next()).type !== 'game.over');
    await vi.waitFor(() => expect(player.coachSupport).toBe(0));
    expect(player.levelUp).toBe(true);
    client.ws.terminate();
  });

  it('asks a guided question and stores the answer', async () => {
    const noChances: ChancesRepo = {
      offered: async () => {},
      answered: async () => {},
      truncate: async () => {},
      setPuzzle: async () => {},
      history: async () => [],
    };
    const players = memoryPlayerRepo();
    const player = (await players.createSparring('Léa', 'lea.ab'))!;
    await players.addToken(player.id, hashToken('secret'));
    await players.setCoachSupport(player.id, 3);
    const record = vi.fn(async () => {});
    const mastered = vi.fn(async () => []);
    const { open } = await connect(
      { ...engine, play: async () => ({ uci: 'd8g5' }) },
      new SessionStore(),
      { players, repo: noChances, profile: async () => null },
      null,
      null,
      null,
      null,
      null,
      null,
      {
        support: {
          players,
          warnings: { recentWarnings: async () => [] },
          guide: { record, mastered },
        },
      },
    );
    // Below the question rate, and then a control question.
    vi.spyOn(Math, 'random').mockReturnValue(0.2);
    const client = await open();
    client.send({
      ...start,
      moves: ['e2e4', 'e7e5'],
      token: 'secret',
      coach: { level: 'off', tone: 'encouraging', lang: 'en', guide: true },
    });
    await client.next();
    client.send({ type: 'move', uci: 'g1f3' });
    let message = await client.next();
    while (message.type !== 'guide.question') message = await client.next();
    expect(message).toEqual({
      type: 'guide.question',
      ply: 4,
      question: { kind: 'attacked', answer: [] },
    });
    client.send({ type: 'guide.answer', ply: 4, kind: 'attacked', correct: true });
    await vi.waitFor(() => expect(record).toHaveBeenCalledWith(player.id, 'attacked', true));
    expect(mastered).toHaveBeenCalledWith(player.id, 3);
    client.ws.terminate();
  });

  it("stores a known player's finished game under their name and queues its analysis", async () => {
    const players = memoryPlayerRepo();
    const alice = (await players.createSparring('Alice', 'alice.k7'))!;
    await players.addToken(alice.id, hashToken('secret'));
    const insertGames = vi.fn<GameRepo['insertGames']>(async (rows) => rows.length);
    const analyse = vi.fn(async () => {});
    const repo: ChancesRepo = {
      offered: async () => {},
      answered: async () => {},
      truncate: async () => {},
      setPuzzle: async () => {},
      history: async () => [],
    };
    const games = {
      games: { insertGames } as unknown as GameRepo,
      players,
      chances: {} as NonNullable<AppDeps['games']>['chances'],
      jobs: { analyse },
    };
    const { open } = await connect(
      engine,
      new SessionStore(),
      { players, repo, profile: async () => null },
      null,
      null,
      null,
      null,
      null,
      games,
    );
    const client = await open();
    client.send({ ...start, moves: ['d2d4', 'd7d5'], token: 'secret' });
    await client.next();
    client.send({ type: 'move', uci: 'e2e4' });
    while ((await client.next()).type !== 'engine.move');
    client.send({ type: 'resign' });
    while ((await client.next()).type !== 'game.over');
    await vi.waitFor(() => expect(analyse).toHaveBeenCalledWith(alice.id));
    const [row] = insertGames.mock.calls[0]![0];
    expect(row).toMatchObject({
      playerId: alice.id,
      source: 'app',
      white: 'Alice',
      black: 'Sparring',
      blackRating: 1500,
      result: '0-1',
      myColor: 'white',
    });
    const pgn = parsePgn(row!.pgn);
    expect(pgn?.headers.Event).toBe('Sparring game');
    expect(pgn?.moves).toEqual(['e2e4', 'e7e5']);
    expect(pgn?.startFen).toBe('rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2');

    const short = await open();
    short.send({ ...start, token: 'secret' });
    await short.next();
    short.send({ type: 'resign' });
    while ((await short.next()).type !== 'game.over');
    expect(insertGames).toHaveBeenCalledOnce();
    client.ws.terminate();
    short.ws.terminate();
  });

  it('keeps only the latest game when starts overlap or the socket closes first', async () => {
    const players = memoryPlayerRepo();
    await players.addToken('p1', hashToken('secret'));
    const owner = players.tokenOwner.bind(players);
    let hold: (() => void) | null = null;
    vi.spyOn(players, 'tokenOwner').mockImplementation(async (hash) => {
      await new Promise<void>((resolve) => (hold = resolve));
      return owner(hash);
    });
    const repo: ChancesRepo = {
      offered: async () => {},
      answered: async () => {},
      truncate: async () => {},
      history: async () => [],
      setPuzzle: async () => {},
    };
    const { open, sessions } = await connect(engine, new SessionStore(), {
      players,
      repo,
      profile: async () => null,
    });
    const twice = await open();
    twice.send({ ...start, token: 'secret' });
    await vi.waitFor(() => expect(hold).not.toBeNull());
    const first = hold!;
    hold = null;
    twice.send({ ...start, token: 'secret' });
    await vi.waitFor(() => expect(hold).not.toBeNull());
    first();
    hold!();
    expect((await twice.next()).type).toBe('game.started');
    expect(sessions.size).toBe(1);

    hold = null;
    const gone = await open();
    gone.send({ ...start, token: 'secret' });
    await vi.waitFor(() => expect(hold).not.toBeNull());
    gone.ws.terminate();
    await new Promise((resolve) => gone.ws.once('close', resolve));
    await new Promise((resolve) => setTimeout(resolve, 50));
    hold!();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sessions.size).toBe(1);
    twice.ws.terminate();
  });

  it('saves an answer only after its chance', async () => {
    const players = memoryPlayerRepo();
    await players.addToken('p1', hashToken('secret'));
    const writes: string[] = [];
    const repo: ChancesRepo = {
      offered: async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        writes.push('offered');
      },
      answered: async () => void writes.push('answered'),
      truncate: async () => void writes.push('truncate'),
      history: async () => [],
      setPuzzle: async () => {},
    };
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const gifting: PlayEngine = { ...engine, offer: async () => gift };
    const { open } = await connect(gifting, new SessionStore(), {
      players,
      repo,
      profile: async () => null,
    });
    const client = await open();
    client.send({ ...start, opportunity: 'on', token: 'secret' });
    await client.next();
    client.send({ type: 'move', uci: 'e2e4' });
    while ((await client.next()).type !== 'opportunity.offered');
    client.send({ type: 'move', uci: 'e4d5' });
    while ((await client.next()).type !== 'opportunity.result');
    await vi.waitFor(() => expect(writes).toEqual(['offered', 'answered']));
    client.ws.terminate();
  });

  it('turns a missed chance into a puzzle', async () => {
    const players = memoryPlayerRepo();
    await players.addToken('p1', hashToken('secret'));
    const setPuzzle = vi.fn<ChancesRepo['setPuzzle']>(async () => {});
    const answered = vi.fn<ChancesRepo['answered']>(async () => {});
    const repo: ChancesRepo = {
      offered: async () => {},
      answered,
      truncate: async () => {},
      history: async () => [],
      setPuzzle,
    };
    const lines = {
      lines: async (fen: string) => {
        const legal = new Chess(fen).moves({ verbose: true }).map((m) => m.lan);
        return [{ moves: [legal.includes('e4d5') ? 'e4d5' : legal[0]!], score: { cp: 300 } }];
      },
    };
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const gifting: PlayEngine = {
      ...engine,
      play: async () => ({ uci: 'd7d5' }),
      offer: async () => gift,
    };
    const { open } = await connect(gifting, new SessionStore(), {
      players,
      repo,
      profile: async () => null,
      lines,
    });
    const client = await open();
    client.send({ ...start, opportunity: 'on', token: 'secret' });
    await client.next();
    client.send({ type: 'move', uci: 'e2e4' });
    while ((await client.next()).type !== 'opportunity.offered');
    client.send({ type: 'move', uci: 'g1f3' });
    while ((await client.next()).type !== 'opportunity.result');
    await vi.waitFor(() => expect(setPuzzle).toHaveBeenCalled());
    expect(answered).toHaveBeenCalledWith(expect.any(String), 2, false, 'g1f3');
    expect(setPuzzle.mock.calls[0]?.[1]).toBe(2);
    expect(setPuzzle.mock.calls[0]?.[2]).toMatchObject({ line: ['e4d5'] });
    client.ws.terminate();
  });

  describe('"Grows with me" games', () => {
    const repo: ChancesRepo = {
      offered: async () => {},
      answered: async () => {},
      truncate: async () => {},
      setPuzzle: async () => {},
      history: async () => [],
    };

    async function adaptiveSetup(placed: number, reply = 'e7e5') {
      const players = memoryPlayerRepo();
      await players.addToken('p1', hashToken('secret'));
      const adaptive = memoryAdaptive({ p1: placed });
      const play = vi.fn<PlayEngine['play']>(async () => ({ uci: reply }));
      const { open } = await connect(
        { ...engine, play },
        new SessionStore(),
        { players, repo, profile: async () => null },
        null,
        null,
        null,
        null,
        null,
        null,
        { adaptive: { ...adaptive.deps, players } },
      );
      return { open, play, ...adaptive };
    }

    it('reports the mode as unavailable without a player', async () => {
      const { open } = await adaptiveSetup(600);
      const client = await open();
      client.send({ ...start, mode: 'adaptive' });
      expect(await client.next()).toEqual({ type: 'error', code: 'adaptive-unavailable' });
      client.ws.terminate();
    });

    it("plays at the player's level and moves it after the game", async () => {
      const { open, play, levels } = await adaptiveSetup(600);
      levels.set('p1', { rating: 600, wins: 0, losses: 0, streak: 1 });
      const client = await open();
      client.send({ ...start, mode: 'adaptive', token: 'secret' });
      const first = await client.next();
      expect(first).toMatchObject({ type: 'game.started', game: { rating: 600, adaptive: true } });
      client.send({ type: 'move', uci: 'e2e4' });
      while ((await client.next()).type !== 'engine.move');
      expect(play.mock.calls[0]?.[1].elo).toBe(600);
      client.send({ type: 'resign' });
      let message = await client.next();
      while (message.type !== 'adaptive.level') message = await client.next();
      expect(message).toEqual({
        type: 'adaptive.level',
        previous: 600,
        level: { rating: 600, wins: 0, losses: 1, streak: -1 },
      });
      client.ws.terminate();
    });

    it('sends the new level to the connection that resumed the game', async () => {
      const { open, levels } = await adaptiveSetup(600);
      levels.set('p1', { rating: 600, wins: 0, losses: 0, streak: 1 });
      const first = await open();
      first.send({ ...start, mode: 'adaptive', token: 'secret' });
      const started = await first.next();
      if (started.type !== 'game.started') throw new Error(started.type);
      first.send({ type: 'move', uci: 'e2e4' });
      while ((await first.next()).type !== 'engine.move');
      first.ws.close();
      await new Promise((resolve) => first.ws.once('close', resolve));

      const second = await open();
      second.send({ type: 'game.resume', gameId: started.game.gameId });
      expect(await second.next()).toMatchObject({ type: 'game.started' });
      second.send({ type: 'resign' });
      let message = await second.next();
      while (message.type !== 'adaptive.level') message = await second.next();
      expect(message).toMatchObject({ level: { rating: 600, losses: 1 } });
      second.ws.terminate();
    });

    it('starts from the placement and steps up after two wins in a row', async () => {
      const { open, levels } = await adaptiveSetup(550, 'g2g4');
      const client = await open();
      client.send({ ...start, mode: 'adaptive', token: 'secret' });
      expect(await client.next()).toMatchObject({ game: { rating: 550 } });
      client.ws.terminate();
      levels.set('p1', { rating: 550, wins: 1, losses: 0, streak: 1 });
      const again = await open();
      // Fool's mate with the player as Black.
      again.send({ ...start, color: 'black', mode: 'adaptive', token: 'secret', moves: ['f2f3'] });
      await again.next();
      again.send({ type: 'move', uci: 'e7e5' });
      while ((await again.next()).type !== 'engine.move');
      again.send({ type: 'move', uci: 'd8h4' });
      let message = await again.next();
      while (message.type !== 'adaptive.level') message = await again.next();
      expect(message).toMatchObject({
        previous: 550,
        level: { rating: 600, wins: 2, streak: 0 },
      });
      again.ws.terminate();
    });
  });

  it('awards milestone badges once after a win and moves the estimated rating', async () => {
    const players = memoryPlayerRepo();
    await players.addToken('p1', hashToken('secret'));
    const owned = new Set<string>();
    const addBadges = vi.fn(async (_playerId: string, keys: readonly string[]) => {
      const earned = keys.filter((key) => !owned.has(key));
      earned.forEach((key) => owned.add(key));
      return earned.map((key) => ({ key, earnedAt: new Date('2026-12-09T10:00:00Z') }));
    });
    let play: PlayRatingRow | null = null;
    const estimate = {
      updatePlayRating: vi.fn(
        async (_playerId: string, change: Parameters<EstimateRepo['updatePlayRating']>[1]) =>
          (play = change({
            play,
            puzzle: { rating: 900, deviation: 80, volatility: 0.06, games: 30 },
          })),
      ),
    };
    let engineMoves = 0;
    const { open } = await connect(
      { ...engine, play: async () => ({ uci: engineMoves++ % 2 ? 'g2g4' : 'f2f3' }) },
      new SessionStore(),
      {
        players,
        repo: {
          offered: async () => {},
          answered: async () => {},
          truncate: async () => {},
          setPuzzle: async () => {},
          history: async () => [],
        },
        profile: async () => null,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      { badges: { addBadges }, estimate },
    );
    const mate = async () => {
      const client = await open();
      // Fool's mate with the player as Black.
      client.send({ ...start, color: 'black', rating: 1450, token: 'secret' });
      while ((await client.next()).type !== 'engine.move');
      client.send({ type: 'move', uci: 'e7e5' });
      while ((await client.next()).type !== 'engine.move');
      client.send({ type: 'move', uci: 'd8h4' });
      return client;
    };

    const client = await mate();
    let message = await client.next();
    while (message.type !== 'badges') message = await client.next();
    expect(message).toEqual({
      type: 'badges',
      badges: [
        { key: 'first-mate', earnedAt: '2026-12-09T10:00:00.000Z' },
        { key: 'win:1400', earnedAt: '2026-12-09T10:00:00.000Z' },
      ],
    });
    client.ws.terminate();

    const again = await mate();
    await vi.waitFor(() => expect(addBadges).toHaveBeenCalledTimes(2));
    expect(addBadges).toHaveBeenLastCalledWith('p1', ['first-mate', 'win:1400']);
    await vi.waitFor(() => expect(estimate.updatePlayRating).toHaveBeenCalledTimes(2));
    // Seeded from the puzzle rating, then up after two wins against 1450.
    expect(play).toMatchObject({ games: 2 });
    expect(play!.rating).toBeGreaterThan(900);
    expect(play!.deviation).toBeLessThan(250);
    again.ws.terminate();
  });

  describe('revenge games', () => {
    const mistakeId = '00000000-0000-4000-8000-000000000001';
    const past = new Chess();
    for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']) past.move(san);
    const target: RevengeTargetRow = {
      mistakeId,
      gameId: 'g1',
      ply: 6,
      fen: past.fen(),
      played: 'c6d4',
      best: 'g8f6',
      bestLine: ['g8f6'],
      drop: 12,
      missedMotifs: [],
      allowedMotifs: ['fork'],
      phase: 'opening',
      openingMoves: [],
      motifTags: [],
      familyId: 'f1',
      status: 'new',
      timesSeen: 1,
      timesFixed: 0,
      card: null,
      nextDueAt: null,
      myColor: 'black',
      white: 'rival',
      black: 'me',
      playedAt: new Date('2026-11-01T10:00:00Z'),
      pgn: '[White "rival"]\n[Black "me"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 *',
      timeControl: '600',
      winBefore: 70,
    };
    const repo = (rows: RevengeTargetRow[]): RevengeDeps => ({
      candidates: vi.fn(async () => rows),
      target: vi.fn(async (_player, id) => rows.find((r) => r.mistakeId === id) ?? null),
      recordEncounter: vi.fn(async () => true),
    });
    const chances = async () => {
      const players = memoryPlayerRepo();
      await players.addToken('p1', hashToken('secret'));
      const repo: ChancesRepo = {
        offered: async () => {},
        answered: async () => {},
        truncate: async () => {},
        history: async () => [],
        setPuzzle: async () => {},
      };
      return { players, repo, profile: async () => null };
    };

    it('reports revenge as unavailable without a device token', async () => {
      const revenge = repo([target]);
      const { open, sessions } = await connect(
        engine,
        new SessionStore(),
        await chances(),
        revenge,
      );
      const client = await open();
      client.send({ ...start, revenge: {} });
      expect(await client.next()).toEqual({ type: 'error', code: 'revenge-unavailable' });
      expect(revenge.candidates).not.toHaveBeenCalled();
      expect(sessions.size).toBe(0);
      client.ws.terminate();
    });

    it('reports revenge as unavailable when the player has no mistake to meet', async () => {
      const { open } = await connect(engine, new SessionStore(), await chances(), repo([]));
      const client = await open();
      client.send({ ...start, revenge: {}, token: 'secret' });
      expect(await client.next()).toEqual({ type: 'error', code: 'revenge-unavailable' });
      client.send({ ...start, revenge: { mistakeId }, token: 'secret' });
      expect(await client.next()).toEqual({ type: 'error', code: 'revenge-unavailable' });
      client.ws.terminate();
    });

    it('starts a game in the past colour with the revenge target', async () => {
      const revenge = repo([target]);
      const { open } = await connect(engine, new SessionStore(), await chances(), revenge);
      const client = await open();
      client.send({ ...start, revenge: { mistakeId }, token: 'secret' });
      const started = await client.next();
      expect(started).toMatchObject({
        type: 'game.started',
        game: {
          color: 'black',
          revenge: {
            target: {
              mistakeId,
              playedAt: '2026-11-01T10:00:00.000Z',
              opponent: 'rival',
              color: 'black',
              ply: 6,
              move: 'Nd4',
              fen: target.fen,
              best: 'Nf6',
              allowed: ['fork'],
              missed: [],
            },
            pause: null,
            result: null,
          },
        },
      });
      expect(revenge.target).toHaveBeenCalledWith('p1', mistakeId);
      client.ws.terminate();
    });

    it("jumps straight to the mistake with the past game's clocks, paused", async () => {
      const revenge = repo([
        {
          ...target,
          pgn: '1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:55]} 2. Nf3 {[%clk 0:09:50]} Nc6 {[%clk 0:09:40]} 3. Bc4 {[%clk 0:09:30]} Nd4 {[%clk 0:09:20]} *',
        },
      ]);
      const { open } = await connect(engine, new SessionStore(), await chances(), revenge);
      const client = await open();
      client.send({ ...start, revenge: { mistakeId, jump: true }, token: 'secret' });
      expect(await client.next()).toMatchObject({
        type: 'game.started',
        game: {
          color: 'black',
          moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'],
          timeControl: { initialMs: 600_000, incrementMs: 0 },
          clocks: { white: 570_000, black: 580_000, running: null },
          revenge: { pause: { ply: 5, distance: 0 }, target: { goal: 'win' } },
        },
      });
      client.ws.terminate();
    });

    it('picks a target itself when the player names none', async () => {
      const revenge = repo([target]);
      const { open } = await connect(engine, new SessionStore(), await chances(), revenge);
      const client = await open();
      client.send({ ...start, revenge: {}, token: 'secret' });
      expect(await client.next()).toMatchObject({
        type: 'game.started',
        game: { revenge: { target: { mistakeId } } },
      });
      expect(revenge.candidates).toHaveBeenCalledWith('p1', 20);
      client.ws.terminate();
    });

    describe('pitfalls', () => {
      const pitfallId = '00000000-0000-4000-8000-000000000002';
      const before = new Chess();
      for (const san of ['e4', 'e5', 'Nf3']) before.move(san);
      const aim: PitfallAim = {
        target: {
          kind: 'pitfall',
          pitfallId,
          share: 0.2,
          rating: 1200,
          color: 'black',
          ply: 4,
          move: 'f6',
          fen: before.fen(),
          best: 'Nc6',
          allowed: [],
          missed: [],
        },
        played: 'f7f6',
        drop: 20,
        line: ['e2e4', 'e7e5', 'g1f3'],
      };
      const found: PlayerPitfalls = {
        options: [{ ...aim.target, status: 'new', met: 0 }],
        counts: { new: 1, repeated: 0, improving: 0, fixed: 0 },
        scanning: false,
        aims: new Map([[pitfallId, aim]]),
      };
      // The same pitfall scanned at the rating group the player had when they picked it.
      const otherBucket = '00000000-0000-4000-8000-000000000003';
      const deps = () => ({
        finder: {
          forPlayer: vi.fn(async () => found),
          aimFor: vi.fn(async (_player: string, id: string) => (id === otherBucket ? aim : null)),
        },
        record: vi.fn(async () => true),
        rating: vi.fn(async () => 1250),
      });

      it('jumps to a pitfall named by the player and saves the encounter', async () => {
        const pitfalls = deps();
        const { open } = await connect(
          engine,
          new SessionStore(),
          await chances(),
          repo([target]),
          pitfalls,
        );
        const client = await open();
        client.send({ ...start, revenge: { pitfallId, jump: true }, token: 'secret' });
        expect(await client.next()).toMatchObject({
          type: 'game.started',
          game: {
            color: 'black',
            moves: aim.line,
            revenge: { target: { kind: 'pitfall', pitfallId }, pause: { ply: 3, distance: 0 } },
          },
        });
        expect(pitfalls.finder.forPlayer).toHaveBeenCalledWith('p1', 1250);
        client.send({ type: 'move', uci: 'f7f6' });
        let message = await client.next();
        while (message.type !== 'revenge.result') message = await client.next();
        expect(message.result).toMatchObject({ outcome: 'repeated', played: 'f6' });
        expect(pitfalls.record).toHaveBeenCalledWith(
          expect.objectContaining({ playerId: 'p1', pitfallId, outcome: 'repeated' }),
        );
        client.ws.terminate();
      });

      it('aims an automatic game at a pitfall when no own mistake is due', async () => {
        const { open } = await connect(
          engine,
          new SessionStore(),
          await chances(),
          repo([{ ...target, nextDueAt: new Date(Date.now() + 86_400_000) }]),
          deps(),
        );
        const client = await open();
        client.send({ ...start, revenge: {}, token: 'secret' });
        expect(await client.next()).toMatchObject({
          game: { revenge: { target: { kind: 'pitfall', pitfallId } } },
        });
        client.ws.terminate();
      });

      it('mixes pitfalls into automatic games when mistakes are due', async () => {
        const { open } = await connect(
          engine,
          new SessionStore(),
          await chances(),
          repo([target]),
          deps(),
        );
        const client = await open();
        const random = vi.spyOn(Math, 'random').mockReturnValue(0.9);
        client.send({ ...start, revenge: {}, token: 'secret' });
        expect(await client.next()).toMatchObject({
          game: { revenge: { target: { kind: 'mistake', mistakeId } } },
        });
        random.mockReturnValue(0.1);
        client.send({ ...start, revenge: {}, token: 'secret' });
        let started = await client.next();
        // The first game's engine, playing White, may still answer before the new game starts.
        while (started.type !== 'game.started') started = await client.next();
        expect(started).toMatchObject({
          game: { revenge: { target: { kind: 'pitfall', pitfallId } } },
        });
        client.ws.terminate();
      });

      it("aims at a pitfall picked at another rating group from the player's own games", async () => {
        const pitfalls = deps();
        const { open } = await connect(
          engine,
          new SessionStore(),
          await chances(),
          repo([target]),
          pitfalls,
        );
        const client = await open();
        client.send({ ...start, revenge: { pitfallId: otherBucket, jump: true }, token: 'secret' });
        expect(await client.next()).toMatchObject({
          type: 'game.started',
          game: { moves: aim.line, revenge: { target: { kind: 'pitfall', pitfallId } } },
        });
        expect(pitfalls.finder.aimFor).toHaveBeenCalledWith('p1', otherBucket);
        client.ws.terminate();
      });

      it('reports an unknown pitfall as unavailable', async () => {
        const { open } = await connect(
          engine,
          new SessionStore(),
          await chances(),
          repo([target]),
          deps(),
        );
        const client = await open();
        client.send({
          ...start,
          revenge: { pitfallId: '00000000-0000-4000-8000-000000000009' },
          token: 'secret',
        });
        expect(await client.next()).toEqual({ type: 'error', code: 'revenge-unavailable' });
        client.ws.terminate();
      });
    });
  });

  describe('imitate games', () => {
    const scoutId = '00000000-0000-4000-8000-0000000000a1';
    const scout = {
      id: scoutId,
      source: 'chesscom',
      username: 'eurickjr',
      displayName: 'Eurickjr',
      depth: 'deep',
      status: 'ready',
      error: null,
      ratings: { blitz: 596, rapid: 948 },
      games: 300,
      style: { version: 1, aggression: 0.4, tradeTendency: -0.2, clock: null },
      report: null,
      requestedAt: new Date(),
      builtAt: new Date(),
    } as ScoutRow;
    const scoutsOf = (row: ScoutRow | null) => ({
      scout: vi.fn(async (id: string) => (row?.id === id ? row : null)),
      moves: vi.fn(async () => []),
    });
    const tenMinutes = { initialMs: 600_000, incrementMs: 0 };

    it('plays like the scouted player with Maia at their rating', async () => {
      const play = vi.fn<PlayEngine['play']>(async () => ({ uci: 'e7e5' }));
      const scouts = scoutsOf(scout);
      const { open } = await connect(
        { ...engine, play },
        new SessionStore(),
        null,
        null,
        null,
        scouts,
      );
      const client = await open();
      client.send({ ...start, timeControl: tenMinutes, imitate: { scoutId } });
      expect(await client.next()).toMatchObject({
        type: 'game.started',
        game: {
          personality: 'human',
          imitate: { source: 'chesscom', username: 'eurickjr', displayName: 'Eurickjr' },
        },
      });
      client.send({ type: 'move', uci: 'e2e4' });
      await client.next();
      expect(await client.next()).toMatchObject({ type: 'engine.move', uci: 'e7e5' });
      const request = play.mock.calls[0]![1] as PlayRequest;
      expect(request.personality).toBe('human');
      expect(request.imitate).toMatchObject({
        style: { aggression: 0.4, tradeTendency: -0.2 },
        rating: toLichess(948, 'rapid'),
      });
      await request.imitate!.tree('key');
      expect(scouts.moves).toHaveBeenCalledWith(scoutId, 'black', 'key');
      client.ws.terminate();
    });

    it('reports an unknown or unfinished scout as unavailable', async () => {
      const analysing = { ...scout, status: 'analysing' } as ScoutRow;
      for (const scouts of [null, scoutsOf(null), scoutsOf(analysing)]) {
        const { open, sessions } = await connect(
          engine,
          new SessionStore(),
          null,
          null,
          null,
          scouts,
        );
        const client = await open();
        client.send({ ...start, imitate: { scoutId } });
        expect(await client.next()).toEqual({ type: 'error', code: 'imitate-unavailable' });
        expect(sessions.size).toBe(0);
        client.ws.terminate();
        await close?.();
      }
    });
  });
});
