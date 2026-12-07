import { pickLanguage, type OpeningTrap } from '@sparring/shared';
import { useTranslation } from 'react-i18next';

export function useTrapText(trap: OpeningTrap) {
  const { i18n } = useTranslation();
  return trap.text[pickLanguage([i18n.language])];
}
