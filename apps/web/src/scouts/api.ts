import type { ScoutRequest, ScoutView } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

/** A scout still being built; its page refreshes meanwhile. */
export const SCOUT_REFRESH_MS = 3000;

export const requestScout = async (request: ScoutRequest) =>
  (await apiFetch<ScoutView>('/scouts', { method: 'POST', body: JSON.stringify(request) }))!;

export const fetchScout = async (id: string) =>
  (await apiFetch<ScoutView>(`/scouts/${encodeURIComponent(id)}`))!;

export const scoutBusy = (scout: ScoutView) =>
  scout.status !== 'ready' && scout.status !== 'failed';

export const scoutName = (scout: Pick<ScoutView, 'displayName' | 'username'>) =>
  scout.displayName ?? scout.username;
