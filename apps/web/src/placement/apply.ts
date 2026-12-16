import type { PlacementResult } from '@sparring/shared';
import { loadSettings, saveSettings } from '../play/settings.js';
import { setPrefs } from '../prefs.js';

export function applyPlacement(result: PlacementResult) {
  saveSettings({ ...loadSettings(), rating: result.engineRating });
  setPrefs({ coachLevel: result.coachLevel });
}
