import { describe, expect, it } from 'vitest';
import { frenchSpaces } from './frenchSpaces.js';

describe('frenchSpaces', () => {
  it('keeps the punctuation on the line of the word before it', () => {
    expect(frenchSpaces({ a: 'Une case : touche-la !', b: { c: '« Bravo » ?' } })).toEqual({
      a: 'Une case : touche-la !',
      b: { c: '« Bravo » ?' },
    });
  });

  it('leaves other spaces and values alone', () => {
    expect(frenchSpaces({ a: 'deux mots', n: 3 })).toEqual({ a: 'deux mots', n: 3 });
  });
});
