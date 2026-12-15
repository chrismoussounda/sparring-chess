import type { PlacementInput, PlacementResult, PlacementView } from '@sparring/shared';
import { queryOptions } from '@tanstack/react-query';
import { loadSettings, saveSettings } from '../play/settings.js';
import { apiFetch } from '../players/api.js';
import { authHeaders, type Device } from '../players/device.js';
import { setPrefs } from '../prefs.js';

export const fetchPlacement = async (device?: Device) =>
  (await apiFetch<PlacementView>('/placement', device && { headers: authHeaders(device) }))!;

/** device: for a player this device has not signed in as yet. */
export const placementQuery = (handle: string | undefined, device?: Device) =>
  queryOptions({
    queryKey: ['placement', handle],
    queryFn: () => fetchPlacement(device),
    enabled: !!handle,
  });

export const savePlacement = async (input: PlacementInput) =>
  (await apiFetch<NonNullable<PlacementView['last']>>('/placement', {
    method: 'POST',
    body: JSON.stringify(input),
  }))!;

export function applyPlacement(result: PlacementResult) {
  saveSettings({ ...loadSettings(), rating: result.engineRating });
  setPrefs({ coachLevel: result.coachLevel });
}
