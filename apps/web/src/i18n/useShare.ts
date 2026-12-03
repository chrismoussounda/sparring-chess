import { useTranslation } from 'react-i18next';

/** A share from 0 to 1 as a whole percentage, spaced as the language writes it. */
export function useShare() {
  const { i18n } = useTranslation();
  const format = new Intl.NumberFormat(i18n.language, { style: 'percent' });
  return (share: number) => format.format(share);
}
