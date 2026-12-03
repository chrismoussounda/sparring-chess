import type { ProgressResponse } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export const fetchProgress = async (username: string) =>
  (await apiFetch<ProgressResponse>(`/players/${encodeURIComponent(username)}/progress`))!;
