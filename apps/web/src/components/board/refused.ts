export interface PointerSquares {
  /** The square under the pointer when it went down, and the piece selected just before. */
  down: string | null;
  selected: string | null;
  up: string | null;
}

/**
 * The move the player tried and the board refused, from one press and release: a drag onto a
 * square that is not a destination, or a click on one with a piece already selected.
 */
export function refusedMove(
  { down, selected, up }: PointerSquares,
  dests: ReadonlyMap<string, readonly string[]>,
  movableAt: (square: string) => boolean,
): readonly [string, string] | null {
  const allowed = (from: string, to: string) => dests.get(from)?.includes(to) ?? false;
  if (down && movableAt(down)) return up && up !== down && !allowed(down, up) ? [down, up] : null;
  if (selected && down && down === up && down !== selected && movableAt(selected))
    return allowed(selected, down) ? null : [selected, down];
  return null;
}
