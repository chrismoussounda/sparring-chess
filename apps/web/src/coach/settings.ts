import { coachSettingsSchema, pickLanguage, type CoachSettings } from '@sparring/shared';
import type { Prefs } from '../prefs.js';

/** The coach settings from the remembered preferences and the interface language. */
export function coachSettings(prefs: Prefs, language: string): CoachSettings {
  const parsed = coachSettingsSchema.safeParse({
    level: prefs.coachLevel,
    tone: prefs.coachTone,
    lang: pickLanguage([language]),
  });
  return parsed.success
    ? parsed.data
    : { level: 'mistakes', tone: 'encouraging', lang: pickLanguage([language]) };
}
