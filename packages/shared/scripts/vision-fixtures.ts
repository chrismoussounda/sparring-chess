// Builds src/vision/fixtures.json, the answers the vision tests compare against, from
// Lichess puzzle positions (CC0) and Stockfish's own move generator:
// node scripts/vision-fixtures.ts <lichess_db_puzzle.csv sample> <stockfish binary> <date fetched>
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const [csv, engine, fetched] = process.argv.slice(2);
if (!csv || !engine || !fetched)
  throw new Error('usage: node scripts/vision-fixtures.ts <puzzle csv> <stockfish> <date fetched>');

const POSITIONS = 50;
const FILES = 'abcdefgh';
const SQUARES = Array.from({ length: 64 }, (_, i) => FILES[i % 8]! + String(Math.floor(i / 8) + 1));

const child = spawn(engine, [], { stdio: ['pipe', 'pipe', 'inherit'] });
const lines = createInterface({ input: child.stdout });
let pending: { out: string[]; done: (out: string[]) => void } | null = null;
lines.on('line', (line) => {
  if (!pending) return;
  if (line === 'readyok') {
    const { out, done } = pending;
    pending = null;
    done(out);
  } else pending.out.push(line);
});

/** Sends the commands and returns everything Stockfish printed for them. */
const send = (commands: string[]) =>
  new Promise<string[]>((done) => {
    pending = { out: [], done };
    child.stdin.write(`${[...commands, 'isready'].join('\n')}\n`);
  });

const perftCommands = (fen: string) => [`position fen ${fen}`, 'go perft 1'];

/** `go perft 1` moves, one list per FEN. */
async function perft(fens: readonly string[]): Promise<string[][]> {
  const out = await send(fens.flatMap(perftCommands));
  const lists: string[][] = [[]];
  for (const line of out) {
    if (line.startsWith('Nodes searched')) lists.push([]);
    const move = /^([a-h][1-8][a-h][1-8][qrbn]?): 1$/.exec(line);
    if (move) lists.at(-1)!.push(move[1]!);
  }
  return lists.slice(0, fens.length);
}

/** The `Checkers:` squares Stockfish's `d` prints, one list per position command. */
async function checkers(positions: readonly string[]): Promise<string[][]> {
  const out = await send(positions.flatMap((p) => [`position ${p}`, 'd']));
  return out
    .filter((line) => line.startsWith('Checkers:'))
    .map((line) => line.slice('Checkers:'.length).trim().split(/\s+/).filter(Boolean));
}

const board = (fen: string) => {
  const pieces = new Map<string, string>();
  fen
    .split(' ')[0]!
    .split('/')
    .forEach((row, i) => {
      let file = 0;
      for (const c of row) {
        if (/\d/.test(c)) file += Number(c);
        else pieces.set(FILES[file++]! + String(8 - i), c);
      }
    });
  return pieces;
};

const placement = (pieces: ReadonlyMap<string, string>) =>
  Array.from({ length: 8 }, (_, i) => {
    let row = '';
    let empty = 0;
    for (const file of FILES) {
      const piece = pieces.get(file + String(8 - i));
      if (!piece) empty++;
      else {
        row += (empty || '') + piece;
        empty = 0;
      }
    }
    return row + (empty || '');
  }).join('/');

async function puzzlePositions() {
  const rows = readFileSync(csv!, 'utf8').trim().split('\n').slice(1);
  const kept: { puzzle: string; fen: string; checks: string[]; attacked: string[] }[] = [];
  for (const row of rows) {
    if (kept.length === POSITIONS) break;
    const [puzzle = '', fen = ''] = row.split(',');
    const [inCheck] = await checkers([`fen ${fen}`]);
    if (inCheck!.length > 0) continue;

    const [moves] = await perft([fen]);
    const after = await checkers(moves!.map((m) => `fen ${fen} moves ${m}`));
    const checks = [
      ...new Set(moves!.filter((_, i) => after[i]!.length > 0).map((m) => m.slice(0, 4))),
    ];

    const fields = fen.split(' ');
    const side = fields[1];
    const flipped = [fields[0], side === 'w' ? 'b' : 'w', fields[2], '-', ...fields.slice(4)];
    const [replies] = await perft([flipped.join(' ')]);
    const pieces = board(fen);
    const own = (p: string | undefined) =>
      p !== undefined && p.toLowerCase() !== 'k' && (side === 'w') === (p === p.toUpperCase());
    const landed = new Set(replies!.map((m) => m.slice(2, 4)));
    const attacked = SQUARES.filter((s) => own(pieces.get(s)) && landed.has(s));

    kept.push({ puzzle, fen, checks: checks.sort(), attacked });
  }
  return kept;
}

let seed = 20261207;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;

type Kings = [string, string];

/** King squares away from the case, legal for both sides, and touching none of its pieces. */
function kingsFor(taken: readonly string[], avoid: readonly string[]): Kings {
  for (;;) {
    const kings: Kings = [pick(SQUARES), pick(SQUARES)];
    if (kings[0] === kings[1] || [...taken, ...avoid].some((s) => kings.includes(s))) continue;
    const near = (a: string, b: string) =>
      Math.abs(FILES.indexOf(a[0]!) - FILES.indexOf(b[0]!)) <= 1 &&
      Math.abs(Number(a[1]) - Number(b[1])) <= 1;
    if (near(...kings) || taken.some((s) => kings.some((k) => near(k, s)))) continue;
    return kings;
  }
}

const caseFen = (piece: string, from: string, pawns: readonly string[], kings: Kings) =>
  `${placement(
    new Map([
      [from, piece.toUpperCase()],
      ...pawns.map((p) => [p, 'p'] as [string, string]),
      [kings[0], 'K'],
      [kings[1], 'k'],
    ]),
  )} w - - 0 1`;

/**
 * Each case's piece moves in one round trip, or null where the kings take part
 * (a side in check, a king square in reach).
 */
async function pieceMovesEach(
  cases: readonly [fen: string, from: string][],
  kings: readonly Kings[],
) {
  const out = await send(
    cases.flatMap(([fen]) => [
      `position fen ${fen}`,
      'd',
      `position fen ${fen.replace(' w ', ' b ')}`,
      'd',
      ...perftCommands(fen),
    ]),
  );
  const checks = out.filter((line) => line.startsWith('Checkers:'));
  const lists: string[][] = [[]];
  for (const line of out) {
    if (line.startsWith('Nodes searched')) lists.push([]);
    const move = /^([a-h][1-8][a-h][1-8][qrbn]?): 1$/.exec(line);
    if (move) lists.at(-1)!.push(move[1]!);
  }
  return cases.map(([, from], i) => {
    if (checks[2 * i] !== 'Checkers: ' || checks[2 * i + 1] !== 'Checkers: ') return null;
    const own = lists[i]!.filter((m) => m.startsWith(from)).map((m) => m.slice(2, 4));
    return own.some((s) => kings[i]!.includes(s)) ? null : own.sort();
  });
}

const pawnSquares = (count: number, not: readonly string[], pool = SQUARES) => {
  const out = new Set<string>();
  while (out.size < count) {
    const s = pick(pool);
    if (s[1] !== '1' && s[1] !== '8' && !not.includes(s)) out.add(s);
  }
  return [...out];
};

async function riderCases() {
  const cases = [];
  for (const piece of ['b', 'r'])
    while (cases.filter((c) => c.piece === piece).length < 10) {
      const from = pick(SQUARES);
      const blockers = pawnSquares(Math.floor(random() * 5), [from]);
      const first = kingsFor([from, ...blockers], []);
      const second = kingsFor([from, ...blockers], first);
      const fen = caseFen(piece, from, blockers, first);
      const [a, b] = await pieceMovesEach(
        [
          [fen, from],
          [caseFen(piece, from, blockers, second), from],
        ],
        [first, second],
      );
      if (!a || !b || a.join() !== b.join()) continue;
      cases.push({ piece, from, blockers: blockers.sort(), fen, moves: a });
    }
  return cases;
}

/**
 * The piece's moves from each state, each read on two king placements that give the same
 * answer, so the kings take no part.
 */
async function stateMoves(piece: string, states: readonly [string, string[]][]) {
  const found: (string[] | undefined)[] = states.map(() => undefined);
  const fens: string[] = states.map(() => '');
  for (let tries = 0; found.includes(undefined); tries++) {
    if (tries === 50) throw new Error('no king placement found');
    const open = states.flatMap((state, i) => (found[i] ? [] : [[i, state] as const]));
    const placements = open.map(([, [from, pawns]]) => {
      const first = kingsFor([from, ...pawns], []);
      return [first, kingsFor([from, ...pawns], first)] as const;
    });
    const firsts = await pieceMovesEach(
      open.map(([, [from, pawns]], n) => [caseFen(piece, from, pawns, placements[n]![0]), from]),
      placements.map((p) => p[0]),
    );
    const seconds = await pieceMovesEach(
      open.map(([, [from, pawns]], n) => [caseFen(piece, from, pawns, placements[n]![1]), from]),
      placements.map((p) => p[1]),
    );
    open.forEach(([i, [from, pawns]], n) => {
      const a = firsts[n];
      if (a && a.join() === seconds[n]?.join()) {
        found[i] = a;
        fens[i] = caseFen(piece, from, pawns, placements[n]![0]);
      }
    });
  }
  return { moves: found as string[][], fens };
}

/** Breadth-first search over Stockfish's moves; pawns never move, the piece always moves. */
async function fewestByPerft(piece: string, from: string, pawns: readonly string[]) {
  const full = (1 << pawns.length) - 1;
  let frontier: [string, number][] = [[from, 0]];
  const seen = new Set([`${from}:0`]);
  let start = '';
  for (let moves = 0; frontier.length > 0; moves++) {
    if (frontier.some(([, taken]) => taken === full)) return { fewest: moves, start };
    const next: [string, number][] = [];
    const reached = await stateMoves(
      piece,
      frontier.map(([square, taken]) => [square, pawns.filter((_, i) => !(taken & (1 << i)))]),
    );
    if (moves === 0) start = reached.fens[0]!;
    for (const [n, [, taken]] of frontier.entries()) {
      for (const to of reached.moves[n]!) {
        const i = pawns.indexOf(to);
        const after = i >= 0 ? taken | (1 << i) : taken;
        if (seen.has(`${to}:${after}`)) continue;
        seen.add(`${to}:${after}`);
        next.push([to, after]);
      }
    }
    frontier = next;
  }
  return { fewest: null, start };
}

/** Squares the piece reaches on a board with only the kings, by Stockfish's moves. */
async function reachable(piece: string, from: string) {
  const seen = new Set([from]);
  for (let frontier = [from]; frontier.length > 0;) {
    const { moves } = await stateMoves(
      piece,
      frontier.map((square) => [square, []]),
    );
    frontier = moves.flat().filter((s) => !seen.has(s));
    frontier = [...new Set(frontier)];
    frontier.forEach((s) => seen.add(s));
  }
  return [...seen];
}

/** Three cases per piece with every pawn in reach, one with pawns anywhere. */
async function captureCases() {
  const cases = [];
  for (const piece of ['n', 'b', 'r'])
    for (let n = 0; n < 4; n++) {
      const from = pick(SQUARES);
      const pool = n < 3 ? await reachable(piece, from) : SQUARES;
      const pawns = pawnSquares(3 + Math.floor(random() * 2), [from], pool);
      const { fewest, start } = await fewestByPerft(piece, from, pawns);
      cases.push({ piece, from, pawns: pawns.sort(), fen: start, fewest });
    }
  return cases;
}

const positions = await puzzlePositions();
const riders = await riderCases();
const captures = await captureCases();
const [version] = (await send(['uci'])).filter((l) => l.startsWith('id name'));
child.stdin.end();

writeFileSync(
  new URL('../src/vision/fixtures.json', import.meta.url),
  `${JSON.stringify(
    {
      source: {
        positions: `Lichess puzzle database, https://database.lichess.org/lichess_db_puzzle.csv.zst (CC0), first ${POSITIONS} rows whose FEN has no checkers, fetched ${fetched}`,
        answers: `${version!.slice('id name '.length)}: go perft 1 and d`,
      },
      positions,
      riderMoves: riders,
      capture: captures,
    },
    null,
    2,
  )}\n`,
);
console.log(
  positions.length,
  'positions,',
  riders.length,
  'rider cases,',
  captures.length,
  'capture cases',
);
