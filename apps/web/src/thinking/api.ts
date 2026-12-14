import type { ThinkingProfile, ThinkingRun } from '@sparring/shared';
import { apiFetch } from '../players/api.js';
import { getDevice } from '../players/device.js';

/** Null without a player: the routine is then always shown in full. */
// Per player, so a device that switches player never shows the last one's profile.
export const thinkingProfileKey = (handle: string | undefined) =>
  ['thinking', 'profile', handle] as const;

export const fetchThinkingProfile = () =>
  getDevice() ? apiFetch<ThinkingProfile>('/thinking/profile') : Promise.resolve(null);

export const saveThinkingRun = (run: ThinkingRun) =>
  getDevice()
    ? apiFetch<ThinkingProfile>('/thinking/runs', { method: 'POST', body: JSON.stringify(run) })
    : Promise.resolve(null);
