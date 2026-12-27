export const shortDate = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { day: 'numeric', month: 'short' });

export const dateTime = (iso: string, language: string) =>
  new Date(iso).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' });

export const mediumDate = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { dateStyle: 'medium' });
