import { openingFamily } from './book.js';
import type { Side } from './chess/game.js';
import { PHASES, type Phase } from './chess/structure.js';
import {
  lostGame,
  replayScoutGame,
  SCOUT_MIN_SAMPLE,
  scoutStyle,
  type ReplayedGame,
  type ScoutGame,
  type ScoutStyle,
} from './scoutStyle.js';

export interface ScoutOpening {
  color: Side;
  name: string;
  games: number;
  /** Share of their games with this colour. */
  share: number;
  /** Their score in it, 0…1. */
  score: number;
}

export interface ScoutRecord {
  wins: number;
  draws: number;
  losses: number;
}

/** Facts for the prep card; the web words them in each language. Shares and scores are 0…1. */
export type ScoutReportItem =
  | { kind: 'first-move'; san: string; games: number; share: number; score: number }
  | {
      kind: 'reply';
      against: string;
      san: string;
      /** The opening most of those games were named after, when the sites named it. */
      opening: string | null;
      games: number;
      share: number;
    }
  | { kind: 'weak-opening'; color: Side; opening: string; games: number; score: number }
  | { kind: 'strong-opening'; color: Side; opening: string; games: number; score: number }
  | { kind: 'loses-in'; phase: Phase; losses: number; share: number }
  | { kind: 'blunders'; perGame: number; games: number }
  | { kind: 'clock'; phaseShare: Record<Phase, number>; games: number }
  | { kind: 'time-trouble'; share: number; games: number }
  | { kind: 'timeouts'; count: number; share: number }
  | { kind: 'captures'; bias: number }
  | { kind: 'queens-off'; share: number; games: number }
  | { kind: 'trades'; bias: number }
  | { kind: 'castling'; side: 'queenside' | 'none'; share: number; games: number }
  | ({ kind: 'record' } & ScoutRecord);

export interface ScoutReport {
  version: 1;
  openings: ScoutOpening[];
  items: ScoutReportItem[];
}

export const REPORT_OPENINGS_PER_COLOR = 4;
export const REPORT_REPLIES = 2;
export const WEAK_SCORE = 0.4;
export const STRONG_SCORE = 0.65;
/** The phase where most losses start must hold at least this share of them. */
export const LOSS_PHASE_SHARE = 0.4;
export const TIME_TROUBLE_REPORT = 0.2;
export const TIMEOUT_SHARE = 0.15;
export const STYLE_REPORT_BIAS = 0.2;
export const QUEENS_OFF_REPORT = 0.4;
export const CASTLING_REPORT = { queenside: 0.25, none: 0.3 } as const;

const score = (games: ScoutGame[]) =>
  games.reduce((sum, g) => sum + (g.result === '1/2-1/2' ? 0.5 : lostGame(g) ? 0 : 1), 0) /
  games.length;

function groupBy<T>(items: T[], key: (item: T) => string | null): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (k !== null) groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  return groups;
}

const byGames = <T>(groups: Map<string, T[]>) =>
  [...groups].sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b));

function openings(replayed: ReplayedGame[]): ScoutOpening[] {
  return (['white', 'black'] as const).flatMap((color) => {
    const games = replayed.map((r) => r.game).filter((g) => g.color === color);
    return byGames(groupBy(games, (g) => openingFamily(g.openingName)))
      .slice(0, REPORT_OPENINGS_PER_COLOR)
      .map(([name, group]) => ({
        color,
        name,
        games: group.length,
        share: group.length / games.length,
        score: score(group),
      }));
  });
}

function openingItems(replayed: ReplayedGame[], all: ScoutOpening[]): ScoutReportItem[] {
  const items: ScoutReportItem[] = [];
  const asWhite = replayed.filter((r) => r.game.color === 'white');
  const [first] = byGames(groupBy(asWhite, (r) => r.plies[0]?.san ?? null));
  if (first && first[1].length >= SCOUT_MIN_SAMPLE) {
    items.push({
      kind: 'first-move',
      san: first[0],
      games: first[1].length,
      share: first[1].length / asWhite.length,
      score: score(first[1].map((r) => r.game)),
    });
  }

  const asBlack = replayed.filter((r) => r.game.color === 'black');
  for (const [against, group] of byGames(groupBy(asBlack, (r) => r.plies[0]?.san ?? null))
    .filter(([, g]) => g.length >= SCOUT_MIN_SAMPLE)
    .slice(0, REPORT_REPLIES)) {
    const [reply] = byGames(groupBy(group, (r) => r.plies[1]?.san ?? null));
    if (reply) {
      const [named] = byGames(groupBy(reply[1], (r) => openingFamily(r.game.openingName)));
      items.push({
        kind: 'reply',
        against,
        san: reply[0],
        opening: named?.[0] ?? null,
        games: group.length,
        share: reply[1].length / group.length,
      });
    }
  }

  const sampled = all.filter((o) => o.games >= SCOUT_MIN_SAMPLE);
  const weakest = [...sampled].sort((a, b) => a.score - b.score)[0];
  if (weakest && weakest.score <= WEAK_SCORE) {
    const { color, name, games, score: s } = weakest;
    items.push({ kind: 'weak-opening', color, opening: name, games, score: s });
  }
  const strongest = [...sampled].sort((a, b) => b.score - a.score)[0];
  if (strongest && strongest.score >= STRONG_SCORE) {
    const { color, name, games, score: s } = strongest;
    items.push({ kind: 'strong-opening', color, opening: name, games, score: s });
  }
  return items;
}

function styleItems(style: ScoutStyle): ScoutReportItem[] {
  const items: ScoutReportItem[] = [];
  const { engine, clock } = style;
  if (engine && engine.games >= SCOUT_MIN_SAMPLE) {
    const losses = PHASES.reduce((sum, p) => sum + engine.lossesByPhase[p], 0);
    const [phase] = [...PHASES].sort((a, b) => engine.lossesByPhase[b] - engine.lossesByPhase[a]);
    const share = losses > 0 ? engine.lossesByPhase[phase!] / losses : 0;
    if (losses >= SCOUT_MIN_SAMPLE && share >= LOSS_PHASE_SHARE) {
      items.push({ kind: 'loses-in', phase: phase!, losses, share });
    }
    items.push({ kind: 'blunders', perGame: engine.blunders, games: engine.games });
  }
  if (clock && clock.games >= SCOUT_MIN_SAMPLE) {
    items.push({ kind: 'clock', phaseShare: clock.phaseShare, games: clock.games });
    if (clock.timeTrouble >= TIME_TROUBLE_REPORT) {
      items.push({ kind: 'time-trouble', share: clock.timeTrouble, games: clock.games });
    }
  }
  if (style.losses >= SCOUT_MIN_SAMPLE && style.timeouts / style.losses >= TIMEOUT_SHARE) {
    items.push({ kind: 'timeouts', count: style.timeouts, share: style.timeouts / style.losses });
  }
  if (style.games >= SCOUT_MIN_SAMPLE && Math.abs(style.aggression) >= STYLE_REPORT_BIAS) {
    items.push({ kind: 'captures', bias: style.aggression });
  }
  const { queensOff, castling } = style;
  if (queensOff.games >= SCOUT_MIN_SAMPLE && queensOff.share >= QUEENS_OFF_REPORT) {
    items.push({ kind: 'queens-off', share: queensOff.share, games: queensOff.games });
  }
  if (style.games >= SCOUT_MIN_SAMPLE && Math.abs(style.tradeTendency) >= STYLE_REPORT_BIAS) {
    items.push({ kind: 'trades', bias: style.tradeTendency });
  }
  if (castling.games >= SCOUT_MIN_SAMPLE) {
    for (const side of ['queenside', 'none'] as const) {
      if (castling[side] >= CASTLING_REPORT[side]) {
        items.push({ kind: 'castling', side, share: castling[side], games: castling.games });
      }
    }
  }
  return items;
}

export function buildScout(games: ScoutGame[]): { style: ScoutStyle; report: ScoutReport } {
  const replayed = games.flatMap((g) => replayScoutGame(g) ?? []);
  const style = scoutStyle(replayed);
  const all = openings(replayed);
  return {
    style,
    report: {
      version: 1,
      openings: all,
      items: [...openingItems(replayed, all), ...styleItems(style)],
    },
  };
}

/** The viewer's own results against the scouted player, added when the report is read. */
export function recordItem(record: ScoutRecord): ScoutReportItem | null {
  return record.wins + record.draws + record.losses > 0 ? { kind: 'record', ...record } : null;
}
