import { coachSettingsSchema, pickLanguage, type CoachSettings } from '@sparring/shared';
import type { Prefs } from '../prefs.js';

/** Simple words follow the player's choice, or stay on while they are new. */
export const simpleWords = (prefs: Prefs, isNew: boolean) =>
  prefs.coachSimple === 'auto' ? isNew : prefs.coachSimple === 'on';

/** Guided questions follow the player's choice, or stay on while they are new. */
export const guidedQuestions = (prefs: Prefs, isNew: boolean) =>
  prefs.coachGuide === 'auto' ? isNew : prefs.coachGuide === 'on';

export function coachSettings(prefs: Prefs, language: string, isNew = false): CoachSettings {
  const lang = pickLanguage([language]);
  const simple = simpleWords(prefs, isNew);
  const guide = guidedQuestions(prefs, isNew);
  const parsed = coachSettingsSchema.safeParse({
    level: prefs.coachLevel,
    tone: prefs.coachTone,
    lang,
    simple,
    guide,
  });
  return parsed.success
    ? parsed.data
    : { level: 'mistakes', tone: 'encouraging', lang, simple, guide };
}
