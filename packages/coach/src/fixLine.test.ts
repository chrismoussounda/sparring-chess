import { describe, expect, it } from 'vitest';
import { CoachBudget } from './budget.js';
import type { CoachModel, CoachRequest } from './client.js';
import { Coach } from './coach.js';
import { dropFalseRetreat, fixLinePrompt, type FixLineFacts } from './fixLine.js';
import { MemoryStore } from './store.js';

const facts: FixLineFacts = {
  fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
  before: ['e4', 'e5'],
  habit: 'Qh5',
  habitUci: 'd1h5',
  line: ['Nf3', 'Nc6', 'Bb5'],
  kind: 'played',
  games: 1200,
  share: 0.62,
  rank: 1,
  score: { cp: 35 },
};
const options = {
  lang: 'en' as const,
  tone: 'neutral' as const,
  subject: 'player-1',
  rating: 1100,
};

function setup(answers: string[]) {
  const requests: CoachRequest[] = [];
  const model: CoachModel = {
    async complete(request) {
      requests.push(request);
      return { text: answers.shift() ?? '', inputTokens: 100, outputTokens: 20, refused: false };
    },
  };
  const store = new MemoryStore();
  const coach = new Coach({
    model,
    budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 10_000 }),
    cache: store,
    models: { fast: 'fast-model', deep: 'deep-model' },
  });
  return { coach, requests, store };
}

describe('fixLinePrompt', () => {
  it('gives the habit, the fix and the line with where it comes from', () => {
    const prompt = fixLinePrompt(facts, options);
    expect(prompt).toContain('Moves so far: 1. e4 e5');
    expect(prompt).toContain('used to play 2. Qh5: the piece goes from d1 to h5, forward.');
    const back = fixLinePrompt(
      { ...facts, fen: facts.fen.replace(' w ', ' b '), habit: 'Qd8', habitUci: 'd5d8' },
      options,
    );
    expect(back).toContain('from d5 to d8, back toward the player’s side.');
    expect(prompt).toContain('The better move is 2. Nf3.');
    expect(prompt).toContain(
      'answer Nc6 in 62% of their replies (1200 games): the most common answer.',
    );
    expect(fixLinePrompt({ ...facts, rank: 2 }, options)).toContain(
      'a less common answer, number 2 by frequency.',
    );
    expect(prompt).toContain(': 2. Nf3 Nc6 3. Bb5');
    expect(prompt).toContain('Score for the player at the end of the line: +0.3');
    const engine = fixLinePrompt({ ...facts, kind: 'engine', games: null, share: null }, options);
    expect(engine).toContain('The engine’s best line after it: 2. Nf3');
    const fr = fixLinePrompt(facts, { ...options, lang: 'fr' });
    expect(fr).toContain('jouait 2. Dh5 : la pièce va de d1 à h5, vers l’avant.');
    expect(fr).toContain('2. Cf3 Cc6 3. Fb5');
    expect(fr).toContain(
      'répondent Cc6 dans 62 % des cas (1200 parties) : la réponse la plus fréquente.',
    );
  });
});

describe('explainFixLines', () => {
  const engineFacts: FixLineFacts = {
    ...facts,
    kind: 'engine',
    games: null,
    share: null,
    rank: null,
  };

  it('asks once per line, then answers from the cache', async () => {
    const { coach, requests } = setup(['Nf3 develops and attacks e5; Bb5 pins the knight.']);
    const [first] = await coach.explainFixLines([facts], options);
    expect(first).toEqual({ text: expect.stringContaining('Bb5 pins'), source: 'llm' });
    const [again] = await coach.explainFixLines([facts], options);
    expect(again?.source).toBe('cache');
    expect(requests).toHaveLength(1);
  });

  it('asks again when the share, rank or level the text quotes differ', async () => {
    const { coach, requests } = setup(['One.', 'Two.', 'Three.', 'Four.']);
    await coach.explainFixLines([facts], options);
    await coach.explainFixLines([facts], { ...options, rating: 1150 });
    expect(requests).toHaveLength(1);
    await coach.explainFixLines([{ ...facts, share: 0.2, rank: 2 }], options);
    await coach.explainFixLines([facts], { ...options, rating: 2000 });
    expect(requests).toHaveLength(3);
  });

  it('counts all the lines as one question', async () => {
    const { coach, store } = setup(['Nf3 develops.', 'Nf3 develops and Nc6 answers.']);
    const results = await coach.explainFixLines([engineFacts, facts], options);
    expect(results.map((r) => r?.source)).toEqual(['llm', 'llm']);
    const day = new Date().toISOString().slice(0, 10);
    expect(await store.get(`coach:messages:${day}:player-1`)).toBe('1');
  });

  it('counts no question when every answer is rejected', async () => {
    const { coach, requests, store } = setup(['Qh5 retreats.', 'Bc4 hits f7.', 'Bc4 hits f7.']);
    const results = await coach.explainFixLines([engineFacts, facts], options);
    expect(results).toEqual([null, null]);
    expect(requests).toHaveLength(3);
    const day = new Date().toISOString().slice(0, 10);
    expect(await store.get(`coach:messages:${day}:player-1`)).toBe('0');
  });

  it('asks nothing once the budget is spent', async () => {
    const { coach, requests, store } = setup(['Nf3 develops.']);
    const day = new Date().toISOString().slice(0, 10);
    await store.incrby(`coach:messages:${day}:player-1`, 20);
    expect(await coach.explainFixLines([facts], options)).toEqual([null]);
    expect(requests).toHaveLength(0);
  });

  it('drops sentences with moves outside the line', async () => {
    const { coach } = setup(['Nf3 develops. Then Bc4 hits f7.', 'Nf3 develops. Then Bc4 hits f7.']);
    const [result] = await coach.explainFixLines([facts], options);
    expect(result?.text).toBe('Nf3 develops.');
  });

  it('gives nothing without a model', async () => {
    const store = new MemoryStore();
    const coach = new Coach({
      model: null,
      budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 10_000 }),
      cache: store,
      models: { fast: 'f', deep: 'd' },
    });
    expect(await coach.explainFixLines([facts], options)).toEqual([null]);
  });
});

describe('dropFalseRetreat', () => {
  it('drops a retreat the habit did not make', () => {
    const text = 'Nf3 develops. Unlike the Qh5 retreat, it helps. Bb5 pins.';
    expect(dropFalseRetreat(text, facts, 'en')).toBe('Nf3 develops. Bb5 pins.');
    expect(dropFalseRetreat('Cf3 développe. Dh5 recule la dame.', facts, 'fr')).toBe(
      'Cf3 développe.',
    );
  });

  it('drops a retreat sentence about the habit piece but keeps one about the line', () => {
    expect(dropFalseRetreat('Unlike a queen retreat, Nf3 develops.', facts, 'en')).toBe('');
    const later = 'After Nc6 the queen retreats to d1. Bb5 pins.';
    expect(dropFalseRetreat(later, facts, 'en')).toBe(later);
    expect(dropFalseRetreat('Le recul en h5 ne sert à rien. Fb5 cloue.', facts, 'fr')).toBe(
      'Fb5 cloue.',
    );
  });

  it('keeps it when the piece did move back', () => {
    const back = { ...facts, fen: facts.fen.replace(' w ', ' b '), habitUci: 'd5d8' };
    expect(dropFalseRetreat('Qd8 retreats.', back, 'en')).toBe('Qd8 retreats.');
  });
});
