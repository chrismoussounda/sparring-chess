import type { AdaptiveView } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export const fetchAdaptive = async () => (await apiFetch<AdaptiveView>('/adaptive'))!;

export const saveAdaptive = async (rating: number) =>
  (await apiFetch<AdaptiveView>('/adaptive', {
    method: 'PUT',
    body: JSON.stringify({ rating }),
  }))!;
