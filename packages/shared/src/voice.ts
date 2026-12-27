/** Google's Chirp 3 HD voices on offer: each speaks every language of the app. */
export const NATURAL_VOICES = ['Aoede', 'Kore', 'Charon'] as const;
export type NaturalVoice = (typeof NATURAL_VOICES)[number];
