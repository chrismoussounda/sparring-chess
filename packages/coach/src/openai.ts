import OpenAI from 'openai';
import type { CoachModel, KeyCheck } from './client.js';
import { isPrivateAddressError } from './publicFetch.js';

export interface OpenAICompatibleOptions {
  baseURL?: string;
  apiKey?: string;
  fetch?: typeof globalThis.fetch;
}

const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/** Any server that speaks the Chat Completions API: OpenAI, OpenRouter, Groq, Mistral, DeepSeek, Ollama… */
export function openaiCompatibleModel({
  baseURL,
  apiKey,
  fetch,
}: OpenAICompatibleOptions): CoachModel {
  // Local servers such as Ollama take no key, but the SDK refuses to start without one.
  const client = new OpenAI({ baseURL, apiKey: apiKey ?? 'none', ...(fetch && { fetch }) });
  return {
    // No token limit or effort: servers disagree on max_tokens, max_completion_tokens and reasoning_effort.
    async complete({ model, system, prompt, format }, onText) {
      const stream = await client.chat.completions.create({
        model,
        stream: true,
        stream_options: { include_usage: true },
        ...(format && {
          response_format: {
            type: 'json_schema' as const,
            json_schema: { name: 'answer', schema: format, strict: true },
          },
        }),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
      });
      let text = '';
      let refused = false;
      let usage: OpenAI.CompletionUsage | undefined;
      for await (const chunk of stream) {
        if (chunk.usage) usage = chunk.usage;
        const choice = chunk.choices[0];
        if (!choice) continue;
        const delta = choice.delta.content;
        if (delta) {
          text += delta;
          onText?.(delta);
        }
        if (choice.delta.refusal || choice.finish_reason === 'content_filter') refused = true;
      }
      // Some local servers send no usage; estimate so the daily token cap still counts them.
      return {
        text: text.trim(),
        inputTokens: usage?.prompt_tokens ?? estimateTokens(system + prompt),
        outputTokens: usage?.completion_tokens ?? estimateTokens(text),
        refused,
      };
    },
  };
}

export async function checkOpenAICompatibleKey({
  baseURL,
  apiKey,
  model,
  fetch,
}: OpenAICompatibleOptions & { model: string }): Promise<KeyCheck> {
  const client = new OpenAI({
    baseURL,
    apiKey: apiKey ?? 'none',
    maxRetries: 0,
    timeout: 20_000,
    ...(fetch && { fetch }),
  });
  try {
    await client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: 'Reply with OK.' }],
    });
    return 'ok';
  } catch (err) {
    if (isPrivateAddressError(err)) return 'private-address';
    if (!(err instanceof OpenAI.APIError)) return 'unreachable';
    if (err.status === 401 || err.status === 403) return 'refused';
    if (err.status === 402) return 'no-credit';
    if (err.status === 400 && /api[ _-]?key/i.test(err.message)) return 'refused';
    if (err.status === 404 || err.status === 400) return 'unknown-model';
    return 'unreachable';
  }
}
