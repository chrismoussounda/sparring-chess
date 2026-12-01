import { localSan, pickLanguage } from '@sparring/shared';
import { useTranslation } from 'react-i18next';

/** Writes SAN with the piece letters of the interface language. */
export function useSan() {
  const { i18n } = useTranslation();
  const lang = pickLanguage([i18n.language]);
  return (san: string) => localSan(san, lang);
}
