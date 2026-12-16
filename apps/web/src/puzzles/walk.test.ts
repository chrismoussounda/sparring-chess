import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { walkLine } from './session.js';
import {
  explainedLine,
  refutationOf,
  walkEnd,
  walkEndText,
  walkStepText,
  type Walk,
} from './walk.js';

const i18n = i18next.createInstance();
await i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
});
const t = i18n.t.bind(i18n);
const fr$ = i18n.getFixedT('fr');
const san = (s: string) => s;

const SCHOLAR = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const KINGS = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
const walkOf = (base: string, line: string[], at = 1): Walk => ({
  base,
  line,
  steps: walkLine(base, line),
  at,
  explained: false,
  refutation: null,
});

describe('walkEnd', () => {
  it('says who mates at the end of the line', () => {
    const steps = walkLine(SCHOLAR, ['h5f7']);
    expect(walkEnd(SCHOLAR, steps, 'w')).toEqual({ kind: 'mate', won: true });
    expect(walkEnd(SCHOLAR, steps, 'b')).toEqual({ kind: 'mate', won: false });
  });

  it('counts the material won on the way', () => {
    const base = '4k3/8/4p3/3P4/8/8/8/4K3 w - - 0 1';
    expect(walkEnd(base, walkLine(base, ['d5e6']), 'w')).toEqual({ kind: 'material', gain: 1 });
  });

  it('calls a line that ends with too little to mate a draw, not a pawn won', () => {
    const base = '4k3/8/8/8/8/8/4p3/4K3 w - - 0 1';
    expect(walkEnd(base, walkLine(base, ['e1e2']), 'w')).toEqual({
      kind: 'draw',
      reason: 'material',
    });
    expect(walkEndText(t, { kind: 'draw', reason: 'material' }, null)).toBe(
      en.puzzles.walk.draw.material,
    );
  });

  it('calls a stalemate a draw', () => {
    const base = '7k/8/6Q1/8/8/8/8/K7 w - - 0 1';
    expect(walkEnd(base, walkLine(base, ['g6f7']), 'w')).toEqual({
      kind: 'draw',
      reason: 'stalemate',
    });
  });
});

describe('walkEndText', () => {
  const even = { kind: 'material', gain: 0 } as const;

  it('says mate before material', () => {
    expect(walkEndText(t, { kind: 'mate', won: true }, null)).toBe(en.puzzles.walk.youMate);
    expect(walkEndText(t, { kind: 'mate', won: false }, null)).toBe(en.puzzles.walk.mated);
    expect(walkEndText(t, { kind: 'material', gain: 3 }, refutationOf({ mate: 2 }, 90))).toBe(
      'Your opponent mates in 2 moves.',
    );
  });

  it('uses the engine when a refuted move keeps material even', () => {
    expect(walkEndText(t, even, refutationOf({ cp: 0 }, 85.4))).toBe(
      'Material stays even, but your winning chances drop from 85% to 50%.',
    );
    expect(walkEndText(fr$, even, refutationOf({ cp: 0 }, null))).toBe(
      'Le matériel reste égal, mais le moteur ne te donne que 50 % de chances de gagner.',
    );
    expect(walkEndText(t, even, null)).toBe(en.puzzles.material.even);
  });

  it('never calls a rise in chances a drop', () => {
    expect(walkEndText(t, even, refutationOf({ cp: -100 }, 55))).toBe(en.puzzles.material.even);
    expect(walkEndText(t, even, refutationOf({ cp: 0 }, 50))).toBe(en.puzzles.material.even);
  });
});

describe('refutationOf', () => {
  it('turns the opponent’s score into the player’s chances', () => {
    expect(refutationOf({ mate: -3 }, null)).toEqual({ before: null, after: 98, mateIn: null });
    expect(refutationOf({ mate: 1 }, 70)).toEqual({ before: 70, after: 2, mateIn: 1 });
  });
});

describe('walkStepText', () => {
  it('explains the step shown, from the mover’s side', () => {
    expect(walkStepText(t, san, walkOf(SCHOLAR, ['h5f7']), 'w')).toBe('Qxf7# mates.');
    const guard = '1r2k3/8/8/8/8/2K5/8/1N6 w - - 0 1';
    expect(walkStepText(t, san, walkOf(guard, ['c3c2']), 'b')).toBe(
      'Kc2 protects the knight on b1, which you threatened to take.',
    );
    expect(walkStepText(t, san, walkOf(KINGS, ['e1d1', 'e8d8'], 2), 'w')).toBeNull();
  });
});

describe('explainedLine', () => {
  const fen = '8/8/5k2/8/6p1/8/5P1P/3K4 b - - 0 38';
  const loses = {
    kind: 'loses' as const,
    line: ['fxg3', 'Kf5', 'Kc2'],
    motif: null,
    pawns: 1,
    piece: { type: 'p', square: 'g3' },
  };

  it('plays the game move then the line its explanation quotes', () => {
    expect(explainedLine(fen, 'g4g3', loses)).toEqual(['g4g3', 'f2g3', 'f6f5', 'd1c2']);
  });

  it('stops the line at a move that is not legal', () => {
    expect(explainedLine(fen, 'g4g3', { ...loses, line: ['fxg3', 'Kd5', 'Ke8'] })).toEqual([
      'g4g3',
      'f2g3',
    ]);
  });

  it('is null when the explanation quotes no line after the move', () => {
    expect(explainedLine(fen, 'g4g3', null)).toBeNull();
    expect(explainedLine(fen, 'g4g3', { ...loses, line: [] })).toBeNull();
    expect(explainedLine(fen, 'g4g3', { ...loses, kind: 'misses', line: ['Kf5'] })).toBeNull();
    expect(explainedLine(fen, 'g4g3', { ...loses, line: ['Kd5'] })).toBeNull();
  });
});
