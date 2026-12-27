import type { SpeechRequest } from '@sparring/shared';
import { API_BASE } from '../api.js';
import { ApiError } from '../players/api.js';

export async function fetchSpeech(request: SpeechRequest, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(`${API_BASE}/voice/speech`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.blob();
}
