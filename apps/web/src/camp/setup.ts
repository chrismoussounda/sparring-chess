import { openingById } from '@sparring/shared';
import { readStorage, writeStorage } from '../storage.js';
import { CAMP_RATINGS } from './search.js';
import type { CampSetup } from './useCamp.js';

const STORAGE_KEY = 'sparring.campSetup';

const DEFAULT_SETUP: CampSetup = {
  color: 'white',
  opening: null,
  elo: 1200,
  personality: 'human',
};

/** The last choices made on the setup screen, each one checked on its own. */
export function loadSetup(): CampSetup {
  let saved: Partial<CampSetup> | null;
  try {
    saved = JSON.parse(readStorage(STORAGE_KEY) ?? 'null') as Partial<CampSetup> | null;
  } catch {
    return DEFAULT_SETUP;
  }
  return {
    color: saved?.color === 'black' ? 'black' : DEFAULT_SETUP.color,
    opening: saved?.opening && openingById(saved.opening) ? saved.opening : DEFAULT_SETUP.opening,
    elo: CAMP_RATINGS.find((rating) => rating === saved?.elo) ?? DEFAULT_SETUP.elo,
    personality: saved?.personality === 'limited' ? 'limited' : DEFAULT_SETUP.personality,
  };
}

export const saveSetup = (setup: CampSetup) => writeStorage(STORAGE_KEY, JSON.stringify(setup));
