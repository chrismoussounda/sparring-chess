import type {
  CampCardRequest,
  CampCardView,
  CampGradeView,
  CampOpeningView,
  CampProgramRequest,
  CampProgramView,
  CampTurn,
  CampTurnRequest,
  CampVerdict,
  SavedCamp,
  SavedCampView,
} from '@sparring/shared';
import { apiFetch } from '../players/api.js';

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export const campApi = {
  turn: async (request: CampTurnRequest) =>
    (await apiFetch<CampTurn>('/camp/turn', post(request)))!,
  saveCard: async (card: CampCardRequest) =>
    (await apiFetch<{ id: string }>('/camp/cards', post(card)))!,
  card: async (id: string) =>
    (await apiFetch<CampCardView>(`/camp/cards/${encodeURIComponent(id)}`))!,
  grade: async (id: string, verdict: CampVerdict) =>
    (await apiFetch<CampGradeView>(
      `/camp/cards/${encodeURIComponent(id)}/grade`,
      post({ verdict }),
    ))!,
  programs: async () => (await apiFetch<CampProgramView[]>('/camp/programs'))!,
  openings: async () => (await apiFetch<CampOpeningView[]>('/camp/openings'))!,
  startProgram: async (request: CampProgramRequest) => {
    await apiFetch('/camp/programs', post(request));
  },
  stopProgram: async (id: string) => {
    await apiFetch(`/camp/programs/${id}`, { method: 'DELETE' });
  },
  adopt: async (id: string, replace: boolean) => {
    await apiFetch(`/camp/programs/${id}/repertoire`, post({ replace }));
  },
  understood: async (id: string) => {
    await apiFetch(`/camp/programs/${id}/understood`, post({}));
  },
  saved: async () => (await apiFetch<SavedCampView[]>('/camp/saved'))!,
  save: async (camp: SavedCamp) =>
    (await apiFetch<{ id: string }>('/camp/saved', { method: 'PUT', body: JSON.stringify(camp) }))!,
  drop: async (id: string) => {
    await apiFetch(`/camp/saved/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
