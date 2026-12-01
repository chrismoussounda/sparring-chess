import OpenAI from 'openai';
import type { CoachModel } from './client.js';

export interface OpenAICompatibleOptions {
  baseURL?: string;
  apiKey?: string;
}

const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/** Any server that speaks the Chat Completions API: OpenAI, OpenRouter, Groq, Mistral, DeepSeek, Ollama… */
export function openaiCompatibleModel({ baseURL, apiKey }: OpenAICompatibleOptions): CoachModel {
  // Local servers such as Ollama take no key, but the SDK refuses to start without one.
  const client = new OpenAI({ baseURL, apiKey: apiKey ?? 'none' });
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
