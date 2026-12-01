import type { MoveClass } from '@sparring/shared';

export const MARKS: Partial<Record<MoveClass, { mark: string; color: string }>> = {
  brilliant: { mark: '!!', color: 'text-teal-600 dark:text-teal-400' },
  inaccuracy: { mark: '?!', color: 'text-amber-600 dark:text-amber-400' },
  mistake: { mark: '?', color: 'text-orange-600 dark:text-orange-400' },
  blunder: { mark: '??', color: 'text-red-600 dark:text-red-400' },
  'missed-win': { mark: '?', color: 'text-purple-600 dark:text-purple-400' },
};
