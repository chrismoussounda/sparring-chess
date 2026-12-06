import type { PlacementInput, PlacementResult, PlacementView } from '@sparring/shared';
import { loadSettings, saveSettings } from '../play/settings.js';
import { apiFetch } from '../players/api.js';
import { setPrefs } from '../prefs.js';

export const fetchPlacement = async () => (await apiFetch<PlacementView>('/placement'))!;

export const savePlacement = async (input: PlacementInput) =>
  (await apiFetch<NonNullable<PlacementView['last']>>('/placement', {
    method: 'POST',
    body: JSON.stringify(input),
  }))!;

/** The engine and coach settings live on the device; the server keeps the puzzle rating. */
export function applyPlacement(result: PlacementResult) {
  saveSettings({ ...loadSettings(), rating: result.engineRating });
  setPrefs({ coachLevel: result.coachLevel });
}
