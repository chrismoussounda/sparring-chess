import { describe, expect, it } from 'vitest';
import { compareVersions, notesBetween, parseNotes, type ReleaseNotes } from './notes.js';
import notes from './notes.json';

const entry = (version: string): ReleaseNotes => ({ version, en: ['a'], fr: ['b'] });

describe('compareVersions', () => {
  it('compares the parts as numbers', () => {
    expect(compareVersions('0.10.0', '0.9.3')).toBeGreaterThan(0);
    expect(compareVersions('0.3.0', '1.0.0')).toBeLessThan(0);
    expect(compareVersions('0.3', '0.3.0')).toBe(0);
  });
});

describe('notesBetween', () => {
  const list = ['0.4.0', '0.3.0', '0.2.0'].map(entry);

  it('keeps what came after the version seen, up to the new one', () => {
    expect(notesBetween(list, '0.2.0', '0.3.0').map((n) => n.version)).toEqual(['0.3.0']);
    expect(notesBetween(list, '0.1.0', '0.4.0')).toHaveLength(3);
  });

  it('has nothing for the same version or an older one', () => {
    expect(notesBetween(list, '0.4.0', '0.4.0')).toEqual([]);
    expect(notesBetween(list, '0.4.0', '0.3.0')).toEqual([]);
  });
});

describe('parseNotes', () => {
  it('reads the notes sent with an update', () => {
    expect(parseNotes(JSON.stringify(notes))).toEqual(notes);
  });

  it('drops what it cannot read', () => {
    expect(parseNotes(null)).toEqual([]);
    expect(parseNotes('Bug fixes')).toEqual([]);
    expect(parseNotes('{"version":"1.0.0"}')).toEqual([]);
    expect(parseNotes(JSON.stringify([entry('1.0.0'), { version: '2.0.0', en: 'x' }]))).toEqual([
      entry('1.0.0'),
    ]);
  });
});

describe('notes.json', () => {
  it('lists the versions newest first, each once', () => {
    for (const [i, { version }] of notes.entries()) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
      const next = notes[i + 1];
      if (next) expect(compareVersions(version, next.version)).toBeGreaterThan(0);
    }
  });

  it('says the same number of things in both languages', () => {
    for (const { en, fr } of notes) {
      expect(en.length).toBeGreaterThan(0);
      expect(fr).toHaveLength(en.length);
    }
  });

  it('uses the typographic apostrophe in French', () => {
    expect(notes.flatMap(({ fr }) => fr).filter((line) => line.includes("'"))).toEqual([]);
  });
});
