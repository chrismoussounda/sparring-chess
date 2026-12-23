import type { CampTurn, CampTurnRequest } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export const campApi = {
  turn: async (request: CampTurnRequest) =>
    (await apiFetch<CampTurn>('/camp/turn', {
      method: 'POST',
      body: JSON.stringify(request),
    }))!,
};
