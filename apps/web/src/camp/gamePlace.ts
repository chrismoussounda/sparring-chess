import { savedCampSchema } from '@sparring/shared';
import { readStorage, removeStorage, writeStorage } from '../storage.js';
import type { CampPlace } from './game.js';

const placeSchema = savedCampSchema.pick({ moves: true, judged: true });
const keyOf = (owner: string, id: string, stage: string) =>
  `sparring.campGame.${owner}.${id}.${stage}`;

function kept(owner: string, id: string, stage: string): CampPlace | null {
  try {
    return placeSchema.parse(JSON.parse(readStorage(keyOf(owner, id, stage)) ?? 'null'));
  } catch {
    return null;
  }
}

/** Where a programme's game was left, when it began from `start`; else its beginning. */
export function gamePlace(
  owner: string,
  id: string,
  stage: string,
  start: readonly string[],
): CampPlace {
  const place = kept(owner, id, stage);
  return place &&
    place.moves.length > start.length &&
    start.every((uci, i) => place.moves[i] === uci)
    ? place
    : { moves: [...start], judged: [] };
}

export const keepGamePlace = (owner: string, id: string, stage: string, place: CampPlace) =>
  writeStorage(keyOf(owner, id, stage), JSON.stringify(place));

export const dropGamePlace = (owner: string, id: string, stage: string) =>
  removeStorage(keyOf(owner, id, stage));
