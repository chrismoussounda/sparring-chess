import { localSan, squareColour, VISION_GAME_IDS } from '@sparring/shared';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import {
  visionChoices,
  visionFeedback,
  visionPrompt,
  visionRoundLabel,
  visionTitle,
} from './messages.js';
import { nextRound, pick, startRun } from './run.js';
import { detourStep, quietMove, roundOf, shortestStep, toPick } from './testRounds.js';

const i18n = i18next.createInstance();
await i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
});
const t = i18n.t;
const frT = i18n.getFixedT('fr');

const KINDS = [
  'find',
  'name',
  'colour',
  'route',
  'capture',
  'checks',
  'attacked',
  'read',
  'write',
] as const;
const frSan = (san: string) => localSan(san, 'fr');

describe('visionPrompt', () => {
  it('has a prompt in both languages for every round', () => {
    for (const kind of KINDS)
      for (const index of [0, 1, 2]) {
        const run = startRun(roundOf(kind, 5, index));
        for (const translate of [t, frT]) {
          const text = visionPrompt(translate, run);
          expect(text).not.toMatch(/vision\.|\{\{/);
        }
      }
  });

  it('names the target square and the fewest moves', () => {
    const route = roundOf('route');
    const text = visionPrompt(t, startRun(route));
    expect(text).toContain(route.to);
    expect(text).toContain(String(route.fewest));
  });

  it('counts the checks found so far', () => {
    const round = roundOf('checks');
    const run = pick(startRun(round), toPick(round.answers[0]!));
    expect(visionPrompt(t, run)).toContain(`1 of ${round.answers.length}`);
    expect(visionPrompt(frT, run)).toContain(`1 sur ${round.answers.length}`);
  });

  it('writes the move to play with the piece letters of the language', () => {
    const round = roundOf('read', 3, 4);
    expect(visionPrompt(t, startRun(round))).toBe(`Play ${round.san}.`);
    expect(visionPrompt(frT, startRun(round), frSan)).toBe(`Joue ${localSan(round.san, 'fr')}.`);
  });
});

describe('visionFeedback', () => {
  const next = roundOf('find', 9);

  it('praises a right round', () => {
    const round = roundOf('find');
    const run = nextRound(pick(startRun(round), { kind: 'square', square: round.square }), next);
    expect(visionFeedback(t, run.last!)).toBe(t('vision.feedback.right'));
  });

  it('gives the square that was asked', () => {
    const round = roundOf('name');
    const wrong = round.choices.find((s) => s !== round.square)!;
    const run = nextRound(pick(startRun(round), { kind: 'choice', value: wrong }), next);
    expect(visionFeedback(t, run.last!)).toContain(round.square);
  });

  it('gives the colour of the square', () => {
    const round = roundOf('colour');
    const colour = squareColour(round.square);
    const wrong = colour === 'light' ? 'dark' : 'light';
    const run = nextRound(pick(startRun(round), { kind: 'choice', value: wrong }), next);
    expect(visionFeedback(frT, run.last!)).toContain(colour === 'light' ? 'claire' : 'foncée');
  });

  it('gives the moves played and the fewest', () => {
    const round = roundOf('route');
    let run = pick(startRun(round), detourStep(startRun(round)));
    while (run.at !== round.to) run = pick(run, shortestStep(run));
    const text = visionFeedback(t, nextRound(run, next).last!);
    expect(text).toContain(String(run.moves));
    expect(text).toContain(String(round.fewest));
  });

  it('says when every answer came after a wrong pick', () => {
    const round = roundOf('checks');
    let run = pick(startRun(round), quietMove(round));
    for (const uci of round.answers) run = pick(run, toPick(uci));
    expect(visionFeedback(t, nextRound(run, next).last!)).toBe(t('vision.feedback.wrongPicks'));
  });

  it('gives the move as it is written', () => {
    const round = roundOf('write');
    const wrong = round.choices.find((c) => c !== round.san)!;
    const run = nextRound(pick(startRun(round), { kind: 'choice', value: wrong }), next);
    expect(visionFeedback(frT, run.last!, frSan)).toBe(`Non, c’était ${frSan(round.san)}.`);
  });
});

describe('visionTitle', () => {
  it('has a title and a text for every game in both languages', () => {
    for (const game of VISION_GAME_IDS)
      for (const translate of [t, frT]) {
        expect(visionTitle(translate, game)).not.toContain('vision.');
        expect(translate(`vision.games.${game}.text`)).not.toContain('vision.');
      }
  });
});

describe('visionChoices', () => {
  it('offers the name choices, the two colours, or nothing', () => {
    const name = roundOf('name');
    expect(visionChoices(t, startRun(name)).map((c) => c.value)).toEqual(name.choices);
    expect(visionChoices(frT, startRun(roundOf('colour')))).toEqual([
      { value: 'light', label: 'Claire' },
      { value: 'dark', label: 'Foncée' },
    ]);
    const write = roundOf('write');
    expect(visionChoices(frT, startRun(write), frSan)).toEqual(
      write.choices.map((c) => ({ value: c, label: frSan(c) })),
    );
    expect(visionChoices(t, startRun(roundOf('find')))).toEqual([]);
    expect(visionChoices(t, null)).toEqual([]);
  });
});

describe('visionRoundLabel', () => {
  it('names squares, routes, pieces and moves, and leaves position rounds out', () => {
    const find = roundOf('find');
    expect(visionRoundLabel(find)).toBe(find.square);
    const route = roundOf('route');
    expect(visionRoundLabel(route)).toBe(`${route.from}–${route.to}`);
    const capture = roundOf('capture');
    expect(visionRoundLabel(capture, frSan)).toBe(
      frSan(`${capture.piece.toUpperCase()}${capture.from}`),
    );
    const read = roundOf('read');
    expect(visionRoundLabel(read, frSan)).toBe(frSan(read.san));
    expect(visionRoundLabel(roundOf('checks'))).toBeNull();
  });
});
