import { describe, expect, it } from 'vitest';
import {
  fractionOf,
  listKey,
  parseNumber,
  radioKey,
  sliderKey,
  snap,
  typeahead,
  valueAt,
} from './logic';

const rating = { min: 400, max: 2800, step: 50 };
const volume = { min: 0, max: 1, step: 0.05 };

describe('snap', () => {
  it('rounds to the step grid counted from min', () => {
    expect(snap(1234, rating)).toBe(1250);
    expect(snap(1224, rating)).toBe(1200);
  });

  it('stays inside the range', () => {
    expect(snap(9000, rating)).toBe(2800);
    expect(snap(-5, rating)).toBe(400);
  });

  it('drops float noise from fractional steps', () => {
    expect(snap(0.3, volume)).toBe(0.3);
    expect(snap(0.1 + 0.2, volume)).toBe(0.3);
  });
});

describe('valueAt and fractionOf', () => {
  it('maps a pointer fraction to a snapped value and back', () => {
    expect(valueAt(0.5, rating)).toBe(1600);
    expect(valueAt(-1, rating)).toBe(400);
    expect(valueAt(2, rating)).toBe(2800);
    expect(fractionOf(1600, rating)).toBe(0.5);
  });

  it('gives 0 for an empty range', () => {
    expect(fractionOf(3, { min: 3, max: 3, step: 1 })).toBe(0);
  });
});

describe('sliderKey', () => {
  it('steps with arrows, pages by a tenth, jumps with Home and End', () => {
    expect(sliderKey('ArrowRight', 1200, rating)).toBe(1250);
    expect(sliderKey('ArrowDown', 1200, rating)).toBe(1150);
    expect(sliderKey('PageUp', 1200, rating)).toBe(1450);
    expect(sliderKey('PageDown', 500, rating)).toBe(400);
    expect(sliderKey('Home', 1200, rating)).toBe(400);
    expect(sliderKey('End', 1200, rating)).toBe(2800);
  });

  it('ignores other keys', () => {
    expect(sliderKey('a', 1200, rating)).toBeNull();
  });
});

describe('listKey', () => {
  it('moves and stops at the ends', () => {
    expect(listKey('ArrowDown', 0, 3)).toBe(1);
    expect(listKey('ArrowDown', 2, 3)).toBe(2);
    expect(listKey('ArrowUp', 0, 3)).toBe(0);
    expect(listKey('End', 0, 3)).toBe(2);
    expect(listKey('PageDown', 0, 30)).toBe(10);
    expect(listKey('ArrowDown', 0, 0)).toBeNull();
  });
});

describe('radioKey', () => {
  it('wraps round like a native radio group', () => {
    expect(radioKey('ArrowRight', 2, 3)).toBe(0);
    expect(radioKey('ArrowLeft', 0, 3)).toBe(2);
    expect(radioKey('Enter', 0, 3)).toBeNull();
  });
});

describe('typeahead', () => {
  const labels = ['Alpha', 'Bravo', 'Beta', 'Charlie'];

  it('finds the next match after the current one', () => {
    expect(typeahead(labels, 'b', 0)).toBe(1);
    expect(typeahead(labels, 'b', 1)).toBe(2);
    expect(typeahead(labels, 'b', 2)).toBe(1);
  });

  it('keeps the current item while a longer query still matches it', () => {
    expect(typeahead(labels, 'be', 2)).toBe(2);
    expect(typeahead(labels, 'br', 2)).toBe(1);
  });

  it('starts at the top with no highlight and ignores misses', () => {
    expect(typeahead(labels, 'a', -1)).toBe(0);
    expect(typeahead(labels, 'z', 0)).toBeNull();
    expect(typeahead(labels, '', 0)).toBeNull();
  });
});

describe('parseNumber', () => {
  it('reads whole numbers only', () => {
    expect(parseNumber(' 15 ')).toBe(15);
    expect(parseNumber('-3')).toBe(-3);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('1.5')).toBeNull();
    expect(parseNumber('12a')).toBeNull();
  });
});
