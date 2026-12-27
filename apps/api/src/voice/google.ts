import type { Language, SpeechRequest } from '@sparring/shared';
import { z } from 'zod';

export type Synthesize = (request: SpeechRequest) => Promise<Buffer>;

/** Google answered with an error, so it bills nothing; a timeout or a cut answer may be billed. */
export class SpeechRefused extends Error {}

const LOCALES: Record<Language, string> = { en: 'en-US', fr: 'fr-FR' };
const TIMEOUT_MS = 10_000;
const answerSchema = z.object({ audioContent: z.string().min(1) });

export function googleSpeech(options: {
  apiKey: string;
  url: string;
  fetch: typeof globalThis.fetch;
}): Synthesize {
  return async ({ text, lang, voice }) => {
    const languageCode = LOCALES[lang];
    const response = await options.fetch(`${options.url}/v1/text:synthesize`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': options.apiKey },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode, name: `${languageCode}-Chirp3-HD-${voice}` },
        audioConfig: { audioEncoding: 'MP3' },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const reason = (await response.text().catch(() => '')).slice(0, 300);
      throw new SpeechRefused(`Google speech answered ${response.status}: ${reason}`);
    }
    return Buffer.from(answerSchema.parse(await response.json()).audioContent, 'base64');
  };
}
