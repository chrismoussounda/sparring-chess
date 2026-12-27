import type {
  ChancesResponse,
  CreatePlayerResponse,
  GameListItem,
  LinkPlayerResponse,
  LinkRefused,
  LinkSource,
  PlayerLevel,
  PlayerView,
  ProfileResponse,
  RevengeOverview,
  Side,
  UploadGamesResponse,
  WeaknessKind,
  WeaknessResponse,
} from '@sparring/shared';
import { API_BASE } from '../api.js';
import { authHeaders } from './device.js';

export const GAMES_PAGE = 30;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown = null,
  ) {
    super(`API ${status}`);
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(authHeaders())) {
    if (!headers.has(name)) headers.set(name, value);
  }
  if (init.body) headers.set('content-type', 'application/json');
  const response = await fetch(`${API_BASE}${path}`, { credentials: 'include', ...init, headers });
  if (!response.ok) {
    throw new ApiError(response.status, await response.json().catch(() => null));
  }
  if (response.status === 204) return null;
  return (await response.json()) as T;
}

export type NewPlayer = { username: string } | { name: string; new: true };

export const createPlayer = async (body: NewPlayer) =>
  (await apiFetch<CreatePlayerResponse>('/players', {
    method: 'POST',
    body: JSON.stringify(body),
  }))!;

export const fetchPlayer = async (username: string) =>
  (await apiFetch<PlayerView>(`/players/${encodeURIComponent(username)}`))!;

export const deletePlayer = (username: string) =>
  apiFetch(`/players/${encodeURIComponent(username)}`, { method: 'DELETE' });

export const setPlayerLevel = async (handle: string, level: PlayerLevel) =>
  (await apiFetch<PlayerView>(`/players/${encodeURIComponent(handle)}`, {
    method: 'PATCH',
    body: JSON.stringify({ level }),
  }))!;

export const answerLevelUp = async (handle: string, accept: boolean) =>
  (await apiFetch<PlayerView>(`/players/${encodeURIComponent(handle)}`, {
    method: 'PATCH',
    body: JSON.stringify(accept ? { level: 'standard' } : { levelUp: false }),
  }))!;

export const setCoachSupport = async (handle: string, coachSupport: number) =>
  (await apiFetch<PlayerView>(`/players/${encodeURIComponent(handle)}`, {
    method: 'PATCH',
    body: JSON.stringify({ coachSupport }),
  }))!;

export const linkPlayer = async (handle: string, source: LinkSource, username: string) =>
  (await apiFetch<LinkPlayerResponse>(`/players/${encodeURIComponent(handle)}/link`, {
    method: 'POST',
    body: JSON.stringify({ source, username }),
  }))!;

export const unlinkSite = async (handle: string, source: LinkSource) =>
  (await apiFetch<PlayerView>(`/players/${encodeURIComponent(handle)}/link/${source}`, {
    method: 'DELETE',
  }))!;

export const syncPlayer = (username: string, older = false) =>
  apiFetch(`/players/${encodeURIComponent(username)}/sync`, {
    method: 'POST',
    ...(older && { body: JSON.stringify({ older }) }),
  });

export const retryFailedAnalyses = async (handle: string) =>
  (await apiFetch<{ queued: number }>(`/players/${encodeURIComponent(handle)}/analyse`, {
    method: 'POST',
  }))!;

export type ExportFormat = 'pgn' | 'json';

/** A plain link cannot send the device token, so the file comes through fetch. */
export async function fetchExport(username: string, format: ExportFormat) {
  const response = await fetch(
    `${API_BASE}/players/${encodeURIComponent(username)}/export.${format}`,
    { credentials: 'include', headers: authHeaders() },
  );
  if (!response.ok) throw new ApiError(response.status);
  return response.blob();
}

export const fetchProfile = async (username: string) =>
  (await apiFetch<ProfileResponse>(`/players/${encodeURIComponent(username)}/profile`))!;

export const fetchChances = async (username: string) =>
  (await apiFetch<ChancesResponse>(`/players/${encodeURIComponent(username)}/chances`))!;

/** Pitfalls are found in the background the first time; lists showing them refresh meanwhile. */
export const PITFALL_SCAN_REFRESH_MS = 10_000;

export const fetchRevenge = async (username: string) =>
  (await apiFetch<RevengeOverview>(`/players/${encodeURIComponent(username)}/revenge`))!;

export const fetchWeakness = async (username: string, kind: WeaknessKind, key: string) =>
  (await apiFetch<WeaknessResponse>(
    `/players/${encodeURIComponent(username)}/weaknesses/${kind}?${new URLSearchParams({ key })}`,
  ))!;

export async function fetchGames(username: string, before?: string) {
  const query = new URLSearchParams({ player: username, limit: String(GAMES_PAGE) });
  if (before) query.set('before', before);
  return (await apiFetch<GameListItem[]>(`/games?${query}`))!;
}

export const uploadGames = async (pgn: string, color?: Side) =>
  (await apiFetch<UploadGamesResponse>('/games', {
    method: 'POST',
    body: JSON.stringify({ pgn, ...(color && { color }) }),
  }))!;

export function linkRefusal(error: unknown): LinkRefused | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const body = error.body as Partial<LinkRefused> | null;
  return body?.error ? (body as LinkRefused) : null;
}
