import {
  pickLanguage,
  type AccountView,
  type AppConnectionView,
  type AppConnectRequest,
  type ChesscomCode,
  type CoachKeyInput,
  type CoachKeyView,
  type LichessConnectionView,
  type OnlineConnectionView,
  type OnlinePlayersView,
} from '@sparring/shared';
import { API_BASE } from '../api.js';
import { ApiError, apiFetch } from '../players/api.js';

export type Provider = 'google' | 'lichess';

const language = (lng: string) => pickLanguage([lng]);
const post = <T>(path: string, body?: object) =>
  apiFetch<T>(path, { method: 'POST', ...(body && { body: JSON.stringify(body) }) });
const playerPath = (username: string) => `/account/players/${encodeURIComponent(username)}`;

/** The signed-in account, or null when this browser has no session. */
export async function fetchAccount(): Promise<AccountView | null> {
  try {
    return await apiFetch<AccountView>('/account');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export const signUp = async (email: string, password: string, lng: string) =>
  (await post<AccountView>('/account/signup', { email, password, language: language(lng) }))!;

export const signIn = async (email: string, password: string) =>
  (await post<AccountView>('/account/signin', { email, password }))!;

export const signOut = () => post('/account/signout');

export const deleteAccount = () => apiFetch('/account', { method: 'DELETE' });

export const verifyEmail = (token: string) => post('/account/verify', { token });

export const resendVerification = (lng: string) =>
  post('/account/verify/resend', { language: language(lng) });

export const requestReset = (email: string, lng: string) =>
  post('/account/reset/request', { email, language: language(lng) });

export const resetPassword = (token: string, password: string) =>
  post('/account/reset', { token, password });

/** `current` is needed only when the account already has a password. */
export const changePassword = (password: string, current?: string) =>
  apiFetch('/account/password', {
    method: 'PUT',
    body: JSON.stringify({ password, ...(current !== undefined && { current }) }),
  });

/** `current` is needed only when the account has a password. */
export const changeEmail = (email: string, lng: string, current?: string) =>
  apiFetch('/account/email', {
    method: 'PUT',
    body: JSON.stringify({
      email,
      language: language(lng),
      ...(current !== undefined && { current }),
    }),
  });

export const confirmEmailChange = (token: string) => post('/account/email/confirm', { token });

export const fetchProviders = async () => (await apiFetch<Provider[]>('/account/providers'))!;

/** A full page load: the provider sends the browser back to `/account`. */
export const unlinkProvider = (provider: Provider) =>
  apiFetch(`/account/${provider}`, { method: 'DELETE' });

export const providerStartUrl = (provider: Provider) => `${API_BASE}/account/${provider}/start`;

export const requestChesscomCode = async (username: string) =>
  (await post<ChesscomCode>(`${playerPath(username)}/code`))!;

export const releasePlayer = (username: string) =>
  apiFetch(playerPath(username), { method: 'DELETE' });

export const claimPlayer = (handle: string) => post(`${playerPath(handle)}/claim`);

export const verifyChesscom = (username: string) => post(`${playerPath(username)}/verify`);

export const saveCoachKey = async (input: CoachKeyInput) =>
  (await apiFetch<CoachKeyView>('/account/coach-key', {
    method: 'PUT',
    body: JSON.stringify(input),
  }))!;

export const removeCoachKey = () => apiFetch('/account/coach-key', { method: 'DELETE' });

export const fetchAppConnections = async () =>
  (await apiFetch<AppConnectionView[]>('/account/apps'))!;

export const authorizeApp = async (request: AppConnectRequest) =>
  (await post<{ redirect: string }>('/account/apps/authorize', request))!;

export const disconnectApp = (id: string) => apiFetch(`/account/apps/${id}`, { method: 'DELETE' });

/** Null anywhere but in the desktop app's own window. */
export async function fetchOnlineConnection(): Promise<OnlineConnectionView | null> {
  try {
    return await apiFetch<OnlineConnectionView>('/online/connection');
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 403)) return null;
    throw err;
  }
}

export const startOnlineConnection = async () =>
  (await post<{ url: string }>('/online/connection'))!;

export const fetchOnlinePlayers = async () =>
  (await apiFetch<OnlinePlayersView>('/online/players'))!;

export const syncOnline = () => post('/online/sync');

export const disconnectOnline = () => apiFetch('/online/connection', { method: 'DELETE' });

/** Null where the API offers no Lichess connection: only the desktop app's own API does. */
export async function fetchLichessConnection(): Promise<LichessConnectionView | null> {
  try {
    return await apiFetch<LichessConnectionView>('/lichess/connection');
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export const startLichessConnection = async () =>
  (await post<{ url: string }>('/lichess/connection'))!;

export const disconnectLichess = () => apiFetch('/lichess/connection', { method: 'DELETE' });
