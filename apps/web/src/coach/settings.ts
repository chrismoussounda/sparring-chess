import { coachSettingsSchema, pickLanguage, type CoachSettings } from '@sparring/shared';
import type { Prefs } from '../prefs.js';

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
