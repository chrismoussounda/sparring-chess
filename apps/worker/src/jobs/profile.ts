import type { MistakeStore, ProfileGame, ProfileMistake, ProfileNote } from '@sparring/db';
import {
  PHASES,
  type MotifCount,
  type OpeningStats,
  type Phase,
  type PlayerProfile,
  type Results,
  type TimeClassStats,
  type Weakness,
} from '@sparring/shared';
import { ENDGAME_MOTIFS, isIdeaMotif } from '@sparring/tactics';

const TOP = 10;
export const PROFILE_EVERY_GAMES = 10;
const MIN_REPEATS = 2;
const MIN_OPENING_GAMES = 3;

type Outcome = 'win' | 'draw' | 'loss';

export function outcomeOf(game: Pick<ProfileGame, 'result' | 'myColor'>): Outcome {
  if (game.result === '1/2-1/2') return 'draw';
  const whiteWon = game.result === '1-0';
  return whiteWon === (game.myColor === 'white') ? 'win' : 'loss';
}

const openingName = (g: ProfileGame) => g.openingName ?? g.openingEco ?? '?';
const openingKey = (g: ProfileGame) => `${g.myColor}|${openingName(g)}`;
const myAccuracy = (g: ProfileGame) => (g.myColor === 'white' ? g.whiteAccuracy : g.blackAccuracy);

function average(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
}

function results(games: ProfileGame[]): Results {
  const count = (o: Outcome) => games.filter((g) => outcomeOf(g) === o).length;
  return { games: games.length, wins: count('win'), draws: count('draw'), losses: count('loss') };
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  return groups;
}

function countMotifs(lists: string[][]): MotifCount[] {
  const counts = new Map<string, number>();
  for (const motif of lists.flatMap((l) => [...new Set(l)])) {
    if (isIdeaMotif(motif)) counts.set(motif, (counts.get(motif) ?? 0) + 1);
  }
  return [...counts]
    .map(([motif, count]) => ({ motif, count }))
    .sort((a, b) => b.count - a.count || a.motif.localeCompare(b.motif))
    .slice(0, TOP);
}

const isPhase = (p: string): p is Phase => (PHASES as readonly string[]).includes(p);

export function buildProfile(
  input: { games: ProfileGame[]; mistakes: ProfileMistake[]; notes?: ProfileNote[] },
  now = new Date(),
): PlayerProfile {
  const { games } = input;
  const byId = new Map(games.map((g) => [g.id, g]));
  const mistakes = input.mistakes.filter((m) => byId.has(m.gameId) && isPhase(m.phase));
  const perGame = (n: number) => (games.length ? n / games.length : 0);
  const classCount = (cls: string) => mistakes.filter((m) => m.classification === cls).length;
  const notes = (input.notes ?? []).filter((n) => byId.has(n.gameId));
  const noteCount = (position: string) => notes.filter((n) => n.position === position).length;

  const openings: OpeningStats[] = [...groupBy(games, openingKey)]
    .map(([, group]) => {
      const r = results(group);
      return {
        ...r,
        name: openingName(group[0]!),
        eco: group[0]!.openingEco,
        color: group[0]!.myColor,
        score: (r.wins + r.draws / 2) / r.games,
        accuracy: average(group.map(myAccuracy)),
      };
    })
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));

  const timeClasses: TimeClassStats[] = [...groupBy(games, (g) => g.timeClass ?? 'unknown')]
    .map(([timeClass, group]) => ({
      timeClass,
      ...results(group),
      accuracy: average(group.map(myAccuracy)),
    }))
    .sort((a, b) => b.games - a.games);

  const byGame = groupBy(mistakes, (m) => m.gameId);
  const lossesByPhase: PlayerProfile['lossesByPhase'] = {
    opening: 0,
    middlegame: 0,
    endgame: 0,
    none: 0,
  };
  for (const game of games.filter((g) => outcomeOf(g) === 'loss')) {
    const worst = (byGame.get(game.id) ?? []).reduce<ProfileMistake | undefined>(
      (w, m) => (!w || m.drop > w.drop ? m : w),
      undefined,
    );
    lossesByPhase[worst ? (worst.phase as Phase) : 'none']++;
  }

  const mistakesByPhase = Object.fromEntries(
    PHASES.map((p) => [p, mistakes.filter((m) => m.phase === p).length]),
  ) as Record<Phase, number>;
  const inTimeTrouble = mistakes.filter((m) => m.timeTrouble);

  const families = [...groupBy(mistakes, (m) => m.familyId)]
    .map(([familyId, group]) => ({
      familyId,
      motif: familyId.split('|')[0]!,
      phase: group[0]!.phase as Phase,
      count: group.length,
      games: new Set(group.map((m) => m.gameId)).size,
    }))
    .filter((f) => f.games >= MIN_REPEATS)
    .sort((a, b) => b.count - a.count || a.familyId.localeCompare(b.familyId))
    .slice(0, TOP);

  return {
    version: 1,
    builtAt: now.toISOString(),
    results: results(games),
    accuracy: average(games.map(myAccuracy)),
    perGame: {
      mistakes: perGame(classCount('mistake')),
      blunders: perGame(classCount('blunder')),
      missedWins: perGame(classCount('missed-win')),
      notes: perGame(notes.length),
    },
    notes: { won: noteCount('won'), lost: noteCount('lost') },
    openings,
    timeClasses,
    lossesByPhase,
    mistakesByPhase,
    timeTrouble: {
      mistakes: inTimeTrouble.length,
      share: mistakes.length ? inTimeTrouble.length / mistakes.length : 0,
    },
    missedMotifs: countMotifs(mistakes.map((m) => m.missedMotifs)),
    allowedMotifs: countMotifs(mistakes.map((m) => m.allowedMotifs)),
    families,
    weaknesses: rankWeaknesses(mistakes, byId, games.length),
  };
}

/** Ranks candidate weaknesses by the win percentage they cost per game, so they compare across kinds. */
export function rankWeaknesses(
  mistakes: ProfileMistake[],
  games: Map<string, ProfileGame>,
  gameCount: number,
): Weakness[] {
  const found = new Map<string, Weakness>();
  const add = (kind: Weakness['kind'], key: string, m: ProfileMistake) => {
    const id = `${kind}:${key}`;
    const w = found.get(id) ?? { kind, key, count: 0, cost: 0 };
    w.count++;
    w.cost += m.drop;
    found.set(id, w);
  };
  const familyGames = new Map<string, Set<string>>();
  for (const m of mistakes) {
    for (const motif of new Set(m.allowedMotifs)) {
      if (isIdeaMotif(motif)) add('allowed', motif, m);
    }
    for (const motif of new Set(m.missedMotifs)) {
      if (isIdeaMotif(motif)) add('missed', motif, m);
    }
    const endgame = [...m.missedMotifs, ...m.allowedMotifs].find((t) => ENDGAME_MOTIFS.has(t));
    if (endgame) add('endgame', endgame, m);
    add('family', m.familyId, m);
    familyGames.set(m.familyId, (familyGames.get(m.familyId) ?? new Set()).add(m.gameId));
    if (m.timeTrouble) add('time-trouble', '', m);
    const game = games.get(m.gameId);
    if (m.phase === 'opening' && game) {
      add('opening', openingKey(game), m);
    }
  }
  const openingGames = groupBy([...games.values()], openingKey);
  return [...found.values()]
    .filter((w) => w.count >= MIN_REPEATS)
    .filter((w) => w.kind !== 'family' || (familyGames.get(w.key)?.size ?? 0) >= MIN_REPEATS)
    .filter(
      (w) => w.kind !== 'opening' || (openingGames.get(w.key)?.length ?? 0) >= MIN_OPENING_GAMES,
    )
    .map((w) => ({ ...w, cost: gameCount ? w.cost / gameCount : 0 }))
    .sort((a, b) => b.cost - a.cost || a.key.localeCompare(b.key))
    .slice(0, TOP);
}

export async function rebuildProfile(store: MistakeStore, playerId: string) {
  const profile = buildProfile(await store.profileInputs(playerId));
  await store.saveProfile(playerId, profile);
  return { games: profile.results.games, weaknesses: profile.weaknesses.length };
}
