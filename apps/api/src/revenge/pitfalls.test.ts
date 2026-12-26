import type { OpeningPositionRow, PitfallRepo, PitfallRow } from '@sparring/db';
import type { ExplorerMove, ExplorerPosition } from '@sparring/shared';
import { Chess } from 'chess.js';
import type { FastifyBaseLogger } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { PitfallFinder } from './pitfalls.js';

const before = new Chess();
for (const san of ['e4', 'e5', 'Nf3']) before.move(san);
const position = before.fen().split(' ').slice(0, 4).join(' ');

const move = (uci: string, san: string, games: number): ExplorerMove => ({
  uci,
  san,
  white: games,
  draws: 0,
  black: 0,
  averageRating: 1200,
  opening: null,
});

const stats: ExplorerPosition = {
  white: 1000,
  draws: 0,
  black: 0,
  opening: null,
  moves: [move('b8c6', 'Nc6', 600), move('f7f6', 'f6', 250), move('d7d6', 'd6', 50)],
};

function setup(played: string[] = ['b8c6']) {
  const opening: OpeningPositionRow = {
    position,
    color: 'black',
    ply: 4,
    games: 3,
    played,
    line: ['e2e4', 'e7e5', 'g1f3'],
  };
  const rows: PitfallRow[] = [];
  const repo: PitfallRepo = {
    openingPositions: async () => [opening],
    scanned: async (positions, rating) =>
      rows.filter((r) => positions.includes(r.position) && r.rating === rating),
    save: async (row) => {
      rows.push({ ...row, id: `pitfall-${rows.length}`, scannedAt: new Date() });
    },
    pitfall: async (id) => rows.find((r) => r.id === id) ?? null,
    encounters: async () => [],
    recordEncounter: async () => true,
  };
  const explorer = vi.fn(async () => stats);
  const lines = {
    lines: vi.fn(async (fen: string) => {
      if (fen.startsWith(position)) return [{ moves: ['b8c6'], score: { cp: -30 } }];
      // White to move after Black's reply: f6 leaves Black lost, Nc6 keeps the balance.
      return [{ moves: ['f3e5'], score: { cp: fen.includes('5p2') ? 350 : 30 } }];
    }),
  };
  const finder = new PitfallFinder({
    repo,
    explorer,
    lines,
    log: { warn: vi.fn() } as unknown as FastifyBaseLogger,
  });
  return { finder, explorer, lines, rows };
}

describe('PitfallFinder', () => {
  it('scans in the background and then lists common losing moves', async () => {
    const { finder, explorer, rows } = setup();
    const first = await finder.forPlayer('p1', 1240);
    expect(first).toMatchObject({ options: [], scanning: true });
    await finder.settled('p1', 1240);
    expect(explorer).toHaveBeenCalledWith({ fen: `${position} 0 1`, rating: 1200 });
    expect(rows[0]).toMatchObject({ rating: 1200, games: 1000, best: 'b8c6' });
    expect((rows[0]!.moves as { uci: string }[]).map((m) => m.uci)).toEqual(['f7f6']);

    const second = await finder.forPlayer('p1', 1240);
    expect(second.scanning).toBe(false);
    expect(second.counts.new).toBe(1);
    expect(second.options).toEqual([
      expect.objectContaining({
        kind: 'pitfall',
        color: 'black',
        ply: 4,
        move: 'f6',
        best: 'Nc6',
        share: 0.25,
        status: 'new',
        met: 0,
      }),
    ]);
    expect(second.aims.get(rows[0]!.id)).toMatchObject({
      played: 'f7f6',
      line: ['e2e4', 'e7e5', 'g1f3'],
    });
  });

  it('aims at a pitfall by id from another rating group', async () => {
    const { finder, rows } = setup();
    await finder.forPlayer('p1', 1240);
    await finder.settled('p1', 1240);
    expect((await finder.forPlayer('p1', 1700)).aims.has(rows[0]!.id)).toBe(false);
    expect(await finder.aimFor('p1', rows[0]!.id)).toMatchObject({
      played: 'f7f6',
      line: ['e2e4', 'e7e5', 'g1f3'],
      target: { pitfallId: rows[0]!.id, rating: 1200 },
    });
    expect(await finder.aimFor('p1', 'missing')).toBeNull();
  });

  it("leaves out a move the player made there: that one is the player's own mistake", async () => {
    const { finder } = setup(['b8c6', 'f7f6']);
    await finder.forPlayer('p1', 1240);
    await finder.settled('p1', 1240);
    expect((await finder.forPlayer('p1', 1240)).options).toEqual([]);
  });

  it('lists without scanning when asked not to, and says when a scan already runs', async () => {
    const { finder, explorer } = setup();
    expect(await finder.forPlayer('p1', 1240, { scan: false })).toMatchObject({
      scanning: false,
      options: [],
    });
    expect(explorer).not.toHaveBeenCalled();
    await finder.forPlayer('p1', 1240);
    expect((await finder.forPlayer('p1', 1240, { scan: false })).scanning).toBe(true);
    await finder.settled('p1', 1240);
    expect(explorer).toHaveBeenCalledOnce();
  });

  it('is not available while the explorer waits for a Lichess account', () => {
    const { lines } = setup();
    const waiting = (connected: boolean) =>
      new PitfallFinder({
        repo: {} as PitfallRepo,
        explorer: vi.fn(),
        connected: () => connected,
        lines,
        log: { warn: vi.fn() } as unknown as FastifyBaseLogger,
      }).available;
    expect(waiting(false)).toBe(false);
    expect(waiting(true)).toBe(true);
  });

  it('does not scan without the explorer', async () => {
    const { lines } = setup();
    const finder = new PitfallFinder({
      repo: {
        openingPositions: async () => [],
        scanned: async () => [],
        encounters: async () => [],
      } as unknown as PitfallRepo,
      explorer: null,
      lines,
      log: { warn: vi.fn() } as unknown as FastifyBaseLogger,
    });
    expect(await finder.forPlayer('p1', 1500)).toMatchObject({ scanning: false, options: [] });
  });
});
