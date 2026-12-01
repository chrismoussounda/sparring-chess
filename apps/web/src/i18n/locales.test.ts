import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

function values(obj: object): string[] {
  return Object.values(obj).flatMap((value) =>
    typeof value === 'object' && value !== null ? values(value as object) : [String(value)],
  );
}

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null
      ? keys(value as object, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

describe('locales', () => {
  it('English and French define the same keys', () => {
    expect(keys(fr).sort()).toEqual(keys(en).sort());
  });

  it('French uses the typographic apostrophe', () => {
    expect(values(fr).filter((value) => value.includes("'"))).toEqual([]);
  });
});
