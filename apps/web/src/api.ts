import type { HealthResponse } from '@sparring/shared';

export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE}/health`, { signal });
  const { healthResponseSchema } = await import('./schemas.js');
  // 503 still carries a valid body describing which service is down.
  return healthResponseSchema.parse(await response.json());
}
