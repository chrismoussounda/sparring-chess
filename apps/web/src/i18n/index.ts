import { pickLanguage, SUPPORTED_LANGUAGES } from '@sparring/shared';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { readStorage, writeStorage } from '../storage.js';
import en from './locales/en.json';
import fr from './locales/fr.json';

const STORAGE_KEY = 'sparring.language';

const saved = readStorage(STORAGE_KEY);

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: pickLanguage(saved ? [saved] : navigator.languages),
  fallbackLng: 'en',
  supportedLngs: SUPPORTED_LANGUAGES,
  interpolation: { escapeValue: false },
});

i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng;
  writeStorage(STORAGE_KEY, lng);
});
document.documentElement.lang = i18n.language;

export default i18n;
