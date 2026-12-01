import type {
  CoachStage,
  CoachTone,
  GameDetail,
  GameSummaryResponse,
  Language,
} from '@sparring/shared';
import { API_BASE } from '../api.js';
import { readCoachStream } from '../coach/api.js';
import { apiFetch, ApiError } from '../players/api.js';
import { getDevice } from '../players/device.js';

export const fetchGame = async (id: string) => (await apiFetch<GameDetail>(`/games/${id}`))!;

export const summarizeGame = async (id: string, lang: Language, tone: CoachTone) =>
  (await apiFetch<GameSummaryResponse>(`/games/${id}/summary`, {
    method: 'POST',
    body: JSON.stringify({ lang, tone }),
  }))!;

export async function commentMove(
  id: string,
  ply: number,
  body: { lang: Language; tone: CoachTone },
  onDelta: (text: string) => void,
  onStage: (stage: CoachStage) => void,
  signal: AbortSignal,
) {
  const response = await fetch(`${API_BASE}/games/${id}/moves/${ply}/comment`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${getDevice()?.token ?? ''}`,
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw new ApiError(response.status);
  return readCoachStream(response, onDelta, onStage);
}
