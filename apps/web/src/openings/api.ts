import type {
  FixLinesView,
  BookView,
  Coverage,
  DrillAnswerResponse,
  DrillMode,
  DrillResult,
  DrillSession,
  FixesView,
  FromGamesView,
  RebuildResult,
  RepertoireDue,
  ExplorerPosition,
  GameBookView,
  RepertoireColor,
  RepertoireImportResponse,
  RepertoireMove,
  RepertoireView,
} from '@sparring/shared';
import { apiFetch, ApiError } from '../players/api.js';
import { API_BASE } from '../api.js';
import { authHeaders } from '../players/device.js';

export type ExplorerSource = 'lichess' | 'masters' | 'player';

export const fetchRepertoire = async (color: RepertoireColor) =>
  (await apiFetch<RepertoireView>(`/repertoire/${color}`))!;

export type AddLineResult =
  { ok: true; view: RepertoireView } | { ok: false; replaced: RepertoireMove[] };

/** A 409 means the line changes one of your moves: the caller asks before sending `replace`. */
export async function addLine(
  color: RepertoireColor,
  moves: string[],
  replace = false,
): Promise<AddLineResult> {
  const response = await fetch(`${API_BASE}/repertoire/${color}/lines`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...authHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ moves, replace }),
  });
  if (response.status === 409) {
    const body = (await response.json()) as { replaced: RepertoireMove[] };
    return { ok: false, replaced: body.replaced };
  }
  if (!response.ok) throw new ApiError(response.status);
  return { ok: true, view: (await response.json()) as RepertoireView };
}

export const removeMove = async (color: RepertoireColor, move: RepertoireMove) =>
  (await apiFetch<RepertoireView>(
    `/repertoire/${color}/moves?${new URLSearchParams({ position: move.position, uci: move.uci })}`,
    { method: 'DELETE' },
  ))!;

export const importRepertoire = async (color: RepertoireColor, pgn: string) =>
  (await apiFetch<RepertoireImportResponse>(`/repertoire/${color}/import`, {
    method: 'POST',
    body: JSON.stringify({ pgn }),
  }))!;

export const loadStarter = async (color: RepertoireColor, key: string, depth: number) =>
  (await apiFetch<RepertoireImportResponse>(`/repertoire/${color}/starter`, {
    method: 'POST',
    body: JSON.stringify({ key, depth }),
  }))!;

export const fetchCoverage = async (color: RepertoireColor, rating: number) =>
  (await apiFetch<Coverage>(`/repertoire/${color}/coverage?rating=${rating}`))!;

export function fetchExplorer(
  source: ExplorerSource,
  fen: string,
  options: { rating: number; player: string; color: RepertoireColor },
) {
  const query = new URLSearchParams({ fen });
  if (source === 'lichess') query.set('rating', String(options.rating));
  if (source === 'player') {
    query.set('player', options.player);
    query.set('color', options.color);
  }
  return apiFetch<ExplorerPosition>(`/explorer/${source}?${query}`).then((p) => p!);
}

export const fetchDue = async () => (await apiFetch<RepertoireDue>('/repertoire/due'))!;

export const fetchDrill = async (
  color: RepertoireColor,
  mode: DrillMode,
  rating: number,
  program?: string,
) =>
  (await apiFetch<DrillSession>(
    `/repertoire/${color}/drill?mode=${mode}&rating=${rating}${program ? `&program=${program}` : ''}`,
  ))!;

export const answerDrill = async (
  color: RepertoireColor,
  answer: {
    position: string;
    uci: string;
    result: DrillResult;
    timeMs: number;
    program?: string;
  },
) =>
  (await apiFetch<DrillAnswerResponse>(`/repertoire/${color}/drill`, {
    method: 'POST',
    body: JSON.stringify(answer),
  }))!;

export const fetchBook = async () => (await apiFetch<BookView>('/repertoire/book'))!;

export const fetchGameBook = async (gameId: string, rating: number) =>
  (await apiFetch<GameBookView>(`/repertoire/book/${gameId}?rating=${rating}`))!;

export const fetchFixes = async (color: RepertoireColor) =>
  (await apiFetch<FixesView>(`/repertoire/${color}/fixes`))!;

export const dismissFix = (color: RepertoireColor, position: string) =>
  apiFetch(`/repertoire/${color}/fixes?${new URLSearchParams({ position })}`, {
    method: 'DELETE',
  });

export const fetchFromGames = async (color: RepertoireColor) =>
  (await apiFetch<FromGamesView>(`/repertoire/${color}/from-games`))!;

export const rebuildFromGames = async (color: RepertoireColor) =>
  (await apiFetch<RebuildResult>(`/repertoire/${color}/from-games`, { method: 'POST' }))!;

export const fetchFixLines = async (
  color: RepertoireColor,
  position: string,
  query: { rating: number; lang: string; tone: string; simple?: boolean },
) => {
  const params = new URLSearchParams({
    position,
    rating: String(query.rating),
    lang: query.lang,
    tone: query.tone,
    simple: String(query.simple ?? false),
  });
  return (await apiFetch<FixLinesView>(`/repertoire/${color}/fixes/lines?${params}`))!;
};
