import { ENDGAME_LESSONS, type EndgamesView } from '@sparring/shared';

export type EndgameSearch = { own: string } | { lesson: string };

/** What to train next: reviews due, then the player's own lost endgames, then new lessons. */
export function nextEndgame(view: EndgamesView, current?: string): EndgameSearch | null {
  const own = view.own.filter((o) => o.id !== current);
  const lessons = new Map(view.lessons.map((l) => [l.id, l]));
  const others = ENDGAME_LESSONS.filter((l) => l.id !== current);
  const ownPick = own.find((o) => o.due) ?? own.find((o) => o.timesSeen === 0);
  const lessonPick =
    others.find((l) => lessons.get(l.id)?.due) ?? others.find((l) => !lessons.get(l.id)?.completed);
  if (ownPick?.due) return { own: ownPick.id };
  if (lessonPick && lessons.get(lessonPick.id)?.due) return { lesson: lessonPick.id };
  if (ownPick) return { own: ownPick.id };
  return lessonPick ? { lesson: lessonPick.id } : null;
}
