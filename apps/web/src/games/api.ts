import type { CoachTone, GameDetail, GameSummaryResponse, Language } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export const fetchGame = async (id: string) => (await apiFetch<GameDetail>(`/games/${id}`))!;

export const summarizeGame = async (id: string, lang: Language, tone: CoachTone) =>
  (await apiFetch<GameSummaryResponse>(`/games/${id}/summary`, {
    method: 'POST',
    body: JSON.stringify({ lang, tone }),
  }))!;
