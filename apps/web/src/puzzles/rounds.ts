import type { TFunction } from 'i18next';
import type { PuzzleSessionItem } from '@sparring/shared';

export type Result = 'firstTry' | 'hints' | 'failed' | 'thenSolved';

export interface Round {
  item: PuzzleSessionItem;
  result: Result;
}

/** One round per puzzle, judged by its first attempt like `sessionTotals`. */
export function sessionRounds(attempts: readonly PuzzleSessionItem[]): Round[] {
  const rounds = new Map<string, Round>();
  for (const item of attempts) {
    const round = rounds.get(item.puzzleId);
    if (!round) {
      const result = !item.success ? 'failed' : item.hints > 0 ? 'hints' : 'firstTry';
      rounds.set(item.puzzleId, { item, result });
    } else if (round.result === 'failed' && item.success) {
      round.result = 'thenSolved';
    }
  }
  return [...rounds.values()];
}

export function resultLabel(t: TFunction, round: Round) {
  return round.result === 'hints'
    ? t('puzzles.session.row.hints', { count: round.item.hints })
    : t(`puzzles.session.row.${round.result}`);
}
