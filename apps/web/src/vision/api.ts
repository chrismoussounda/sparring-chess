import type {
  VisionGameId,
  VisionScoreInput,
  VisionScoreResult,
  VisionView,
} from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export const fetchVision = async () => (await apiFetch<VisionView>('/vision'))!;

export const postVisionScore = async (game: VisionGameId, input: VisionScoreInput) =>
  (await apiFetch<VisionScoreResult>(`/vision/${game}`, {
    method: 'POST',
    body: JSON.stringify(input),
  }))!;
