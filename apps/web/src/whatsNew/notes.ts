import type { Language } from '@sparring/shared';

export type ReleaseNotes = { version: string } & Record<Language, string[]>;

const numbers = (version: string) => version.split('.').map((part) => Number.parseInt(part, 10));

export function compareVersions(a: string, b: string): number {
  const [left, right] = [numbers(a), numbers(b)];
  for (let i = 0; i < 3; i += 1) {
    const gap = (left[i] || 0) - (right[i] || 0);
    if (gap !== 0) return gap;
  }
  return 0;
}

/** What a player on version `after` finds new in version `upTo`. */
export const notesBetween = (notes: readonly ReleaseNotes[], after: string, upTo: string) =>
  notes.filter(
    ({ version }) => compareVersions(version, after) > 0 && compareVersions(version, upTo) <= 0,
  );

const isLines = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((line) => typeof line === 'string');

function isReleaseNotes(value: unknown): value is ReleaseNotes {
  if (!value || typeof value !== 'object') return false;
  const { version, en, fr } = value as Record<string, unknown>;
  return typeof version === 'string' && isLines(en) && isLines(fr);
}

/** Reads the notes that come with an update: an unreadable list only hides the news. */
export function parseNotes(raw: string | null): ReleaseNotes[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(list) ? list.filter(isReleaseNotes) : [];
  } catch {
    return [];
  }
}
