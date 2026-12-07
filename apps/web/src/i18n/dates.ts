export const shortDate = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { day: 'numeric', month: 'short' });

export const mediumDate = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { dateStyle: 'medium' });
