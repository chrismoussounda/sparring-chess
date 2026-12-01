import type { CreatePlayerResponse, PlayerView } from '@sparring/shared';
import { API_BASE } from '../api.js';
import { getDevice } from './device.js';

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`API ${status}`);
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  const token = getDevice()?.token;
  const headers = new Headers(init.headers);
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (init.body) headers.set('content-type', 'application/json');
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!response.ok) throw new ApiError(response.status);
  if (response.status === 204) return null;
  return (await response.json()) as T;
}

export const createPlayer = async (username: string) =>
  (await apiFetch<CreatePlayerResponse>('/players', {
    method: 'POST',
    body: JSON.stringify({ username }),
  }))!;

export const fetchPlayer = async (username: string) =>
  (await apiFetch<PlayerView>(`/players/${encodeURIComponent(username)}`))!;

export const syncPlayer = (username: string) =>
  apiFetch(`/players/${encodeURIComponent(username)}/sync`, { method: 'POST' });
