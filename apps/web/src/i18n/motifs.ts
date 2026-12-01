import type { TFunction } from 'i18next';

export const motifName = (t: TFunction, motif: string) =>
  t(`motifs.${motif}`, { defaultValue: motif.replace(/([A-Z])/g, ' $1').toLowerCase() });
