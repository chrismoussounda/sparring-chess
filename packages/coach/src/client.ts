import Anthropic from '@anthropic-ai/sdk';

export interface CoachRequest {
  model: string;
  system: string;
  prompt: string;
  effort: 'low' | 'medium';
  /** JSON schema the answer must follow. */
  format?: Record<string, unknown>;
}

export interface CoachReply {
  text: string;
  inputTokens: number;
  outputTokens: number;
  /** The model declined; the caller falls back to facts. */
  refused: boolean;
}

export interface CoachModel {
  complete(request: CoachRequest, onText?: (delta: string) => void): Promise<CoachReply>;
}

// Thinking at medium effort counts toward the limit: 4096 left French step answers cut off or empty.
const MAX_TOKENS = 16000;
/** Models that accept the server-side fallback on a refusal. */
const FALLBACK_MODELS = /^claude-(fable-5-[12]|opus-5(-5)?|sonnet-5-5)$/;

export function anthropicModel(apiKey: string): CoachModel {
  const client = new Anthropic({ apiKey });
  return {
    async complete({ model, system, prompt, effort, format }, onText) {
      const params = {
        model,
        max_tokens: MAX_TOKENS,
        // The system prompt is the same for every move in a language and tone.
        system: [
          { type: 'text' as const, text: system, cache_control: { type: 'ephemeral' as const } },
        ],
        messages: [{ role: 'user' as const, content: prompt }],
        output_config: {
          effort,
          ...(format && { format: { type: 'json_schema' as const, schema: format } }),
        },
      };
      const stream = client.beta.messages.stream({
        ...params,
        ...(FALLBACK_MODELS.test(model) && {
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default' as const,
        }),
      });
      if (onText) stream.on('text', onText);
      const message = await stream.finalMessage();
      const text = message.content
        .map((block) => (block.type === 'text' ? block.text : ''))
        .join('')
        .trim();
      return {
        text,
        inputTokens:
          message.usage.input_tokens +
          (message.usage.cache_creation_input_tokens ?? 0) +
          (message.usage.cache_read_input_tokens ?? 0),
        outputTokens: message.usage.output_tokens,
        refused: message.stop_reason === 'refusal',
      };
    },
  };
}

export type KeyCheck = 'ok' | 'refused' | 'unreachable';

/** Whether Anthropic accepts the key for this model; costs no tokens. */
export async function checkAnthropicKey(
  apiKey: string,
  model: string,
  fetch?: typeof globalThis.fetch,
): Promise<KeyCheck> {
  const client = new Anthropic({
    apiKey,
    authToken: null,
    maxRetries: 0,
    timeout: 10_000,
    ...(fetch && { fetch }),
  });
  try {
    await client.models.retrieve(model);
    return 'ok';
  } catch (err) {
    return err instanceof Anthropic.APIError && (err.status === 401 || err.status === 403)
      ? 'refused'
      : 'unreachable';
  }
}
