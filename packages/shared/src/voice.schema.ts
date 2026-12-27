import { z } from 'zod';
import { SUPPORTED_LANGUAGES } from './i18n.js';
import { NATURAL_VOICES } from './voice.js';

export const speechRequestSchema = z.object({
  text: z.string().trim().min(1).max(1000),
  lang: z.enum(SUPPORTED_LANGUAGES),
  voice: z.enum(NATURAL_VOICES),
});
export type SpeechRequest = z.infer<typeof speechRequestSchema>;
