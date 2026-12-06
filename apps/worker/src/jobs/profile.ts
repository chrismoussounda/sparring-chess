import type { MistakeStore, ProfileGame, ProfileMistake, ProfileNote } from '@sparring/db';
import {
  PHASES,
  type MotifCount,
  type OpeningStats,
  type Phase,
  type PlayerProfile,
  type Results,
  type TimeClassStats,
  TREND_DAYS,
  TREND_MIN_GAMES,
  type Weakness,
  type WeaknessKind,
} from '@sparring/shared';
import { ENDGAME_MOTIFS, isIdeaMotif } from '@sparring/tactics';

const TOP = 10;
export const PROFILE_EVERY_GAMES = 10;
const MIN_REPEATS = 2;
const MIN_OPENING_GAMES = 3;
const DAY_MS = 86_400_000;

type Outcome = 'win' | 'draw' | 'loss';

export function outcomeOf(game: Pick<ProfileGame, 'result' | 'myColor'>): Outcome {
  if (game.result === '1/2-1/2') return 'draw';
  const whiteWon = game.result === '1-0';
  return whiteWon === (game.myColor === 'white') ? 'win' : 'loss';
}

/** After each of the first games too, so a new player's plan finds a weakness early. */
export const profileDue = (analysed: number, more: boolean) =>
  !more || analysed <= PROFILE_EVERY_GAMES || analysed % PROFILE_EVERY_GAMES === 0;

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
    version: 2,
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
    weaknesses: rankWeaknesses(mistakes, byId, games.length, now),
  };
}

interface Candidate {
  kind: WeaknessKind;
  key: string;
  mistakes: ProfileMistake[];
  missed: number;
  allowed: number;
}

const sumDrop = (mistakes: ProfileMistake[]) => mistakes.reduce((sum, m) => sum + m.drop, 0);

/** Ranks candidate weaknesses by the win percentage they cost per game, so they compare across kinds. */
export function rankWeaknesses(
  mistakes: ProfileMistake[],
  games: Map<string, ProfileGame>,
  gameCount: number,
  now = new Date(),
): Weakness[] {
  const found = new Map<string, Candidate>();
  const add = (
    kind: WeaknessKind,
    key: string,
    m: ProfileMistake,
    missed = false,
    allowed = false,
  ) => {
    const id = `${kind}:${key}`;
    const c = found.get(id) ?? { kind, key, mistakes: [], missed: 0, allowed: 0 };
    c.mistakes.push(m);
    if (missed) c.missed++;
    if (allowed) c.allowed++;
    found.set(id, c);
  };
  const familyGames = new Map<string, Set<string>>();
  for (const m of mistakes) {
    const missed = new Set(m.missedMotifs.filter(isIdeaMotif));
    const allowed = new Set(m.allowedMotifs.filter(isIdeaMotif));
    for (const motif of new Set([...missed, ...allowed])) {
      add('idea', motif, m, missed.has(motif), allowed.has(motif));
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

  const span = TREND_DAYS * DAY_MS;
  const spanOf = (gameId: string): 'recent' | 'before' | null => {
    const age = now.getTime() - (games.get(gameId)?.playedAt.getTime() ?? 0);
    if (age < 0) return null;
    return age < span ? 'recent' : age < 2 * span ? 'before' : null;
  };
  const recentGames = [...games.keys()].filter((id) => spanOf(id) === 'recent').length;
  const beforeGames = [...games.keys()].filter((id) => spanOf(id) === 'before').length;
  const hasTrend = recentGames >= TREND_MIN_GAMES && beforeGames >= TREND_MIN_GAMES;

  const openingGames = groupBy([...games.values()], openingKey);
  return [...found.values()]
    .filter((c) => c.mistakes.length >= MIN_REPEATS)
    .filter((c) => c.kind !== 'family' || (familyGames.get(c.key)?.size ?? 0) >= MIN_REPEATS)
    .filter(
      (c) => c.kind !== 'opening' || (openingGames.get(c.key)?.length ?? 0) >= MIN_OPENING_GAMES,
    )
    .map((c): Weakness => {
      const inSpan = (s: 'recent' | 'before') => c.mistakes.filter((m) => spanOf(m.gameId) === s);
      return {
        kind: c.kind,
        key: c.key,
        count: c.mistakes.length,
        ...(c.kind === 'idea' && { missed: c.missed, allowed: c.allowed }),
        fixed: c.mistakes.filter((m) => m.status === 'fixed').length,
        cost: gameCount ? sumDrop(c.mistakes) / gameCount : 0,
        trend: hasTrend
          ? {
              recent: sumDrop(inSpan('recent')) / recentGames,
              before: sumDrop(inSpan('before')) / beforeGames,
              games: { recent: recentGames, before: beforeGames },
            }
          : null,
      };
    })
    .sort((a, b) => b.cost - a.cost || a.key.localeCompare(b.key))
    .slice(0, TOP);
}

export async function rebuildProfile(store: MistakeStore, playerId: string) {
  const profile = buildProfile(await store.profileInputs(playerId));
  await store.saveProfile(playerId, profile);
  return { games: profile.results.games, weaknesses: profile.weaknesses.length };
}
