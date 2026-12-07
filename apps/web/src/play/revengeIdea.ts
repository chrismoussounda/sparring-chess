import type { RevengeTarget } from '@sparring/shared';
import type { TFunction } from 'i18next';

/** The first motif with a plain-words name: what the old move allowed, else what it missed. */
export function ideaOf(t: TFunction, target: RevengeTarget) {
  for (const kind of ['allowed', 'missed'] as const)
    for (const motif of target[kind]) {
      const name = t(`ideas.${motif}`, { defaultValue: '' });
      if (name) return { kind, name };
    }
  return null;
}
