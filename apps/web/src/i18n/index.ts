import { pickLanguage, SUPPORTED_LANGUAGES, type Language } from '@sparring/shared';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { readStorage, writeStorage } from '../storage.js';
import { frenchSpaces } from './frenchSpaces.js';

const STORAGE_KEY = 'sparring.language';

const LOCALES: Record<Language, () => Promise<{ default: object }>> = {
  en: () => import('./locales/en.json'),
  fr: () => import('./locales/fr.json'),
};

async function loadLanguage(lng: Language): Promise<void> {
  if (i18n.hasResourceBundle(lng, 'translation')) return;
  const bundle = (await LOCALES[lng]()).default;
  i18n.addResourceBundle(lng, 'translation', lng === 'fr' ? frenchSpaces(bundle) : bundle);
}

export async function changeLanguage(lng: Language): Promise<void> {
  await loadLanguage(lng);
  await i18n.changeLanguage(lng);
}

/** A language in its own words, so a player who cannot read the current one finds theirs. */
export function languageName(lng: Language): string {
  const name = new Intl.DisplayNames(lng, { type: 'language' }).of(lng) ?? lng;
  return name.charAt(0).toLocaleUpperCase(lng) + name.slice(1);
}

// Only the language in use is downloaded, before the first render.
export async function startI18n(): Promise<void> {
  const saved = readStorage(STORAGE_KEY);
  const lng = pickLanguage(saved ? [saved] : navigator.languages);
  await i18n.use(initReactI18next).init({
    lng,
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LANGUAGES,
    partialBundledLanguages: true,
    interpolation: { escapeValue: false },
  });
  await loadLanguage(lng);
  i18n.on('languageChanged', (next) => {
    document.documentElement.lang = next;
    writeStorage(STORAGE_KEY, next);
  });
  document.documentElement.lang = i18n.language;
}

export default i18n;
