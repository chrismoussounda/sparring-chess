import type {
  CampCardRequest,
  CampCardView,
  CampDecideAnswer,
  CampDecideRequest,
  CampDecision,
  CampGame,
  CampGameResult,
  CampGameStage,
  CampGradeView,
  CampOpeningView,
  CampProgramRequest,
  CampProgramView,
  CampTurn,
  CampTurnRequest,
  CampVerdict,
  Language,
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
  decision: async (id: string, language: Language) =>
    (await apiFetch<{ question: CampDecision | null }>(
      `/camp/programs/${id}/decision?language=${language}`,
    ))!.question,
  decide: async (id: string, answer: CampDecideRequest) =>
    (await apiFetch<CampDecideAnswer>(`/camp/programs/${id}/decision`, post(answer)))!,
  game: async (id: string, stage: CampGameStage) =>
    (await apiFetch<{ game: CampGame | null }>(`/camp/programs/${id}/game?stage=${stage}`))!.game,
  endGame: async (id: string, result: CampGameResult) =>
    (await apiFetch<{ success: boolean }>(`/camp/programs/${id}/game`, post(result)))!,
  saved: async () => (await apiFetch<SavedCampView[]>('/camp/saved'))!,
  save: async (camp: SavedCamp) =>
    (await apiFetch<{ id: string }>('/camp/saved', { method: 'PUT', body: JSON.stringify(camp) }))!,
  drop: async (id: string) => {
    await apiFetch(`/camp/saved/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
