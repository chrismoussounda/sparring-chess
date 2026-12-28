import { z } from 'zod';

export const coachProxyRequestSchema = z.object({
  /** The server picks the model behind each tier. */
  tier: z.enum(['fast', 'deep']),
  // Sized to the coach's own prompts, so the server's key is not a general relay.
  system: z.string().max(16_000),
  prompt: z.string().max(32_000),
  effort: z.enum(['low', 'medium', 'high']),
  format: z
    .record(z.string(), z.unknown())
    .refine((schema) => JSON.stringify(schema).length <= 8_000)
    .optional(),
});
export type CoachProxyRequest = z.infer<typeof coachProxyRequestSchema>;

/** One line of the proxy's NDJSON answer: text as it comes, then the reply or an error. */
export type CoachProxyLine =
  | { delta: string }
  | {
      reply: { text: string; inputTokens: number; outputTokens: number; refused: boolean };
    }
  | { error: string };
