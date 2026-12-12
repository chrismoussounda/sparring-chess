import type { PlanItemView, RepertoireDue } from '@sparring/shared';
import { linkOptions } from '@tanstack/react-router';

export function stepTarget(item: PlanItemView) {
  return item.kind === 'drill' || item.kind === 'puzzles' || item.kind === 'endgames'
    ? item.target
    : 1;
}

/** The reason shown for a step: a revenge game and a normal one train different things. */
export const whyOf = (item: PlanItemView) =>
  item.kind === 'game' && item.revenge ? 'revenge' : item.kind;

/** Where a step is trained. */
export function stepLink(item: PlanItemView, due: RepertoireDue | null) {
  switch (item.kind) {
    case 'build-repertoire':
      return linkOptions({ to: '/learn/openings' });
    case 'drill': {
      const counts = due?.[item.color];
      const learn = !!counts && counts.due === 0 && counts.new > 0;
      return linkOptions({
        to: '/openings/drill',
        search: { color: item.color, mode: learn ? 'learn' : 'review' },
      });
    }
    case 'puzzles':
      return linkOptions({ to: '/puzzles' });
    case 'endgames':
      return linkOptions({ to: '/endgames', search: { next: 'on' } });
    case 'lesson':
      return linkOptions({ to: '/learn/$id', params: { id: item.lessonId } });
    case 'vision':
      return linkOptions({ to: '/learn/vision/$game', params: { game: item.game } });
    case 'game':
      return linkOptions({
        to: '/play',
        search: {
          plan: 'on',
          ...(item.revenge
            ? { revenge: 'auto' }
            : item.adaptive
              ? { adaptive: 'on' }
              : { opportunity: 'on' }),
        },
      });
    case 'review':
      return linkOptions({
        to: '/games/$id',
        params: { id: item.gameId },
        search: { moment: 'first' },
      });
  }
}
