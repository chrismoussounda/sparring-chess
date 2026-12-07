import type { ReviewDueView, ReviewItem } from '@sparring/shared';

export interface Walk {
  items: ReviewItem[];
  index: number;
}

/**
 * A walk starts on the first due list fetched at or after `from`, then keeps its own copy:
 * a later refetch (another tab, the outbox) must not reorder the cards under the player.
 */
export function startWalk(
  walk: Walk | null,
  data: ReviewDueView | undefined,
  fetchedAt: number,
  from: number,
): Walk | null {
  if (walk || !data || fetchedAt < from) return walk;
  return { items: data.items, index: 0 };
}
