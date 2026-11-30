import { anthropicModel, type CoachModel } from './client.js';
import { openaiCompatibleModel } from './openai.js';

export const COACH_PROVIDERS = ['anthropic', 'openai-compatible'] as const;
export type CoachProvider = (typeof COACH_PROVIDERS)[number];

export interface CoachProviderOptions {
  provider: CoachProvider;
  apiKey?: string;
  baseURL?: string;
}

export const DEFAULT_COACH_MODELS: Partial<Record<CoachProvider, { fast: string; deep: string }>> =
  {
    anthropic: { fast: 'claude-haiku-5-5', deep: 'claude-sonnet-5-5' },
  };

/** Null when nothing can be reached: the coach then speaks with templates and engine facts. */
export function createCoachModel({
  provider,
  apiKey,
  baseURL,
}: CoachProviderOptions): CoachModel | null {
  if (provider === 'anthropic') return apiKey ? anthropicModel(apiKey) : null;
  return apiKey || baseURL ? openaiCompatibleModel({ apiKey, baseURL }) : null;
}
