import type { Lesson } from '@sparring/shared';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { feedbackText, stepMessage } from './messages.js';
import { advance, play, reveal, startRun, takeHint } from './run.js';

const i18n = i18next.createInstance();
await i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
});
const t = i18n.t;

const FEN = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';

const lesson: Lesson = {
  id: 'test',
  unit: 'checkmate',
  kind: 'lesson',
  title: { en: 'x', fr: 'x' },
  steps: [
    { kind: 'show', fen: FEN, text: { en: 'The rook.', fr: 'La tour.' } },
    { kind: 'try', fen: FEN, goal: 'check' },
    {
      kind: 'try',
      fen: FEN,
      goal: 'check',
      text: { en: 'Check the king.', fr: 'Fais échec.' },
      hint: { en: 'Go up.', fr: 'Monte.' },
    },
  ],
};

describe('feedbackText', () => {
  it('names the square a move leaves to be taken', () => {
    expect(feedbackText(t, { kind: 'hangs', square: 'e4' })).toBe(
      'That leaves your piece on e4 to be taken.',
    );
    expect(feedbackText(t, { kind: 'no-check' })).toBe('That move does not give check.');
  });
});

describe('stepMessage', () => {
  it('reads a show step in the chosen language', () => {
    expect(stepMessage(t, 'fr', lesson, startRun())).toEqual({
      prompt: 'La tour.',
      feedback: null,
      tone: 'plain',
      hint: null,
    });
  });

  it('falls back to the goal when a try has no text', () => {
    const run = advance(lesson, startRun());
    expect(stepMessage(t, 'en', lesson, run)?.prompt).toBe('Give check.');
    expect(stepMessage(t, 'en', lesson, takeHint(run))?.hint).toBe(
      'The circled piece is the one to move.',
    );
  });

  it('asks for another move after a miss, then praises the right one', () => {
    let run = play(lesson, advance(lesson, startRun()), 'a1a2');
    expect(stepMessage(t, 'en', lesson, run)).toMatchObject({
      feedback: 'That move does not give check. Try another move.',
      tone: 'wrong',
    });
    run = play(lesson, run, 'a1a8');
    expect(stepMessage(t, 'en', lesson, run)).toMatchObject({
      feedback: 'Well done!',
      tone: 'right',
    });
  });

  it('says a drill answer found with a hint does not count', () => {
    const drills: Lesson = { ...lesson, kind: 'drills', steps: lesson.steps.slice(1) };
    const run = play(drills, takeHint(startRun()), 'a1a8');
    expect(stepMessage(t, 'en', drills, run)).toMatchObject({
      feedback: 'Right, but a drill answered with a hint does not count.',
      tone: 'plain',
    });
    expect(
      stepMessage(t, 'en', lesson, play(lesson, takeHint(advance(lesson, startRun())), 'a1a8')),
    ).toMatchObject({ feedback: 'Well done!', tone: 'right' });
  });

  it('uses the step hint and says when the answer is shown', () => {
    let run = advance(lesson, startRun());
    run = advance(lesson, reveal(lesson, run));
    run = takeHint(run);
    expect(stepMessage(t, 'en', lesson, run)).toMatchObject({
      prompt: 'Check the king.',
      hint: 'Go up.',
    });
    expect(stepMessage(t, 'en', lesson, reveal(lesson, run))).toMatchObject({
      feedback: 'The green arrow shows the answer.',
      tone: 'wrong',
    });
  });

  it('has nothing to say once the lesson is over', () => {
    const run = { ...startRun(), step: 3 };
    expect(stepMessage(t, 'en', lesson, run)).toBeNull();
  });
});
