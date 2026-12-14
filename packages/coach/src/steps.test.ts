import { describe, expect, it } from 'vitest';
import { CoachBudget } from './budget.js';
import type { CoachModel, CoachRequest } from './client.js';
import { Coach } from './coach.js';
import { buildMoveReport, type MoveContext } from './report.js';
import { checkSteps, STEPS_SCHEMA, stepsPrompt } from './steps.js';
import { MemoryStore } from './store.js';

const forkContext: MoveContext = {
  fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
  played: 'd5c7',
  linesBefore: [{ moves: ['d5c7', 'e8e7', 'c7a8'], score: { cp: 900 } }],
  linesAfter: [{ moves: ['e8e7', 'c7a8'], score: { cp: -900 } }],
};
const report = () => buildMoveReport(forkContext)!;
const options = { lang: 'en' as const, tone: 'neutral' as const, subject: 'player-1' };

const step = (overrides: object = {}) => ({
  text: 'Nc7+ checks the king and attacks the rook.',
  line: 'played',
  plies: 1,
  arrows: [{ from: 'c7', to: 'a8', color: 'good' }],
  squares: [{ square: 'e8', color: 'danger' }],
  ...overrides,
});
const answer = (...steps: object[]) => JSON.stringify({ steps });

describe('stepsPrompt', () => {
  it('lists the lines a step can show, with their length', () => {
    const prompt = stepsPrompt(report(), 'player', options);
    expect(prompt).toContain('- line "played": 1. Nc7+ Ke7 2. Nxa8 (3 moves)');
    expect(prompt).toContain('- line "best": 1. Nc7+ Ke7 2. Nxa8 (3 moves)');
    expect(prompt).toContain('Motifs in the best line: fork');
    const fr = stepsPrompt(report(), 'opponent', { ...options, lang: 'fr' });
    expect(fr).toContain('- variante "played" : 1. Cc7+ (1 coup)');
    expect(fr).toContain("C'était le coup de l'adversaire");
  });

  it('asks the first step to say the move was played', () => {
    expect(stepsPrompt(report(), 'player', options)).toContain(
      'The first step says plainly that the move was played in the game',
    );
    expect(stepsPrompt(report(), 'player', { ...options, lang: 'fr' })).toContain(
      'La première étape dit clairement que ce coup a été joué',
    );
  });
});

describe('checkSteps', () => {
  it('keeps steps that hold and gives each its position', () => {
    const checked = checkSteps(
      answer(
        step({ plies: 0, arrows: [{ from: 'd5', to: 'c7', color: 'good' }] }),
        step({ text: 'After Ke7, Nxa8 wins the rook.', plies: 2 }),
      ),
      report(),
      'player',
      'en',
    );
    expect(checked.errors).toEqual([]);
    expect(checked.steps).toHaveLength(2);
    expect(checked.steps[0]).toMatchObject({ fen: forkContext.fen, lastMove: null });
    expect(checked.steps[1]).toMatchObject({
      fen: 'r7/2N1k3/8/8/8/8/8/4K3 w - - 2 2',
      lastMove: 'e8e7',
    });
  });

  it('accepts the move just played and the other side’s moves as arrows', () => {
    const checked = checkSteps(
      answer(
        step({ arrows: [{ from: 'd5', to: 'c7', color: 'idea' }] }),
        step({ arrows: [{ from: 'e8', to: 'e7', color: 'plan' }] }),
      ),
      report(),
      'player',
      'en',
    );
    expect(checked.errors).toEqual([]);
  });

  it('drops steps with invented moves, arrows or positions', () => {
    const checked = checkSteps(
      answer(
        step(),
        step({ text: 'Qd8 would win more.' }),
        step({ arrows: [{ from: 'e1', to: 'e8', color: 'good' }] }),
        step({ plies: 4 }),
      ),
      report(),
      'player',
      'en',
    );
    expect(checked.steps).toHaveLength(1);
    expect(checked.errors).toEqual([
      'Step 2: its sentence writes moves that are not in the lines (Qd8).',
      'Step 3: the arrow e1-e8 is neither a move nor an attack of a piece in that position.',
      'Step 4: plies must be between 0 and 3.',
    ]);
  });

  it('keeps the sentence on the position shown', () => {
    const checked = checkSteps(
      answer(step({ text: 'After Nc7+ Ke7, Nxa8 wins the rook.', plies: 1 }), step({ plies: 2 })),
      report(),
      'player',
      'en',
    );
    expect(checked.errors).toEqual([
      'Step 1: its sentence writes moves after the next one on the board (Nxa8): raise plies or add a step.',
    ]);
  });

  it('hides the best answer from the opponent’s move', () => {
    const checked = checkSteps(answer(step(), step({ plies: 2 })), report(), 'opponent', 'fr');
    expect(checked.errors).toEqual(['Étape 2: plies doit être entre 0 et 1.']);
  });

  it('asks for more steps and for JSON', () => {
    expect(checkSteps(answer(step()), report(), 'player', 'en').errors).toEqual([
      'Write 2 to 4 steps.',
    ]);
    expect(checkSteps('Nc7+ forks.', report(), 'player', 'en').errors).toEqual([
      'The answer is not valid JSON.',
    ]);
  });
});

function fakeModel(answers: string[]) {
  const requests: CoachRequest[] = [];
  const model: CoachModel = {
    async complete(request, onText) {
      requests.push(request);
      const text = answers.shift() ?? '';
      onText?.(text);
      return { text, inputTokens: 100, outputTokens: 20, refused: false };
    },
  };
  return { model, requests };
}

function coach(model: CoachModel) {
  const store = new MemoryStore();
  return new Coach({
    model,
    budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 10_000 }),
    cache: store,
    models: { fast: 'fast-model', deep: 'deep-model' },
  });
}

describe('Coach.explainSteps', () => {
  it('asks for the schema and caches the steps', async () => {
    const { model, requests } = fakeModel([answer(step(), step({ plies: 3 }))]);
    const c = coach(model);
    const first = await c.explainSteps(report(), 'player', options);
    expect(first.source).toBe('llm');
    expect(first.steps).toHaveLength(2);
    expect(first.text).toBe(
      'Nc7+ checks the king and attacks the rook. Nc7+ checks the king and attacks the rook.',
    );
    expect(requests[0]!.format).toBe(STEPS_SCHEMA);
    const again = await c.explainSteps(report(), 'player', options);
    expect(again).toEqual({ ...first, source: 'cache' });
    expect(requests).toHaveLength(1);
  });

  it('retries once with the errors', async () => {
    const { model, requests } = fakeModel([
      answer(step({ plies: 9 }), step()),
      answer(step(), step({ plies: 2 })),
    ]);
    const result = await coach(model).explainSteps(report(), 'player', options);
    expect(result.steps).toHaveLength(2);
    expect(requests[1]!.prompt).toContain('Step 1: plies must be between 0 and 3.');
  });

  it('falls back to a plain comment when the steps do not hold', async () => {
    const { model, requests } = fakeModel([
      answer(step()),
      answer(step({ plies: 9 })),
      'Nc7+ forks the king and rook.',
    ]);
    const deltas: string[] = [];
    const stages: string[] = [];
    const result = await coach(model).explainSteps(
      report(),
      'player',
      options,
      (d) => deltas.push(d),
      (stage) => stages.push(stage),
    );
    expect(result).toEqual({ text: 'Nc7+ forks the king and rook.', source: 'llm' });
    expect(deltas).toEqual(['Nc7+ forks the king and rook.']);
    expect(stages).toEqual(['thinking', 'checking', 'retrying', 'checking', 'writing']);
    expect(requests[2]!.format).toBeUndefined();
  });

  it('counts the steps, their retry and the fallback as one message', async () => {
    const { model, requests } = fakeModel([
      answer(step()),
      answer(step({ plies: 9 })),
      'Nc7+ forks the king and rook.',
    ]);
    const store = new MemoryStore();
    const budget = new CoachBudget(store, { messagesPerPlayer: 1, tokensPerDay: 10_000 });
    const c = new Coach({ model, budget, cache: store, models: { fast: 'f', deep: 'd' } });
    const result = await c.explainSteps(report(), 'player', options);
    expect(result).toEqual({ text: 'Nc7+ forks the king and rook.', source: 'llm' });
    expect(requests).toHaveLength(3);
    const day = new Date().toISOString().slice(0, 10);
    expect(await store.get(`coach:messages:${day}:${options.subject}`)).toBe('1');
    expect(await store.get(`coach:tokens:${day}`)).toBe('360');
  });

  it('gives the message back when the model is down for the steps and the comment', async () => {
    const down: CoachModel = {
      complete: () => Promise.reject(new Error('model down')),
    };
    const store = new MemoryStore();
    const budget = new CoachBudget(store, { messagesPerPlayer: 1, tokensPerDay: 10_000 });
    const c = new Coach({ model: down, budget, cache: store, models: { fast: 'f', deep: 'd' } });
    expect((await c.explainSteps(report(), 'player', options)).source).toBe('facts');
    const day = new Date().toISOString().slice(0, 10);
    expect(await store.get(`coach:messages:${day}:${options.subject}`)).toBe('0');
    expect(await budget.check(options.subject)).toBe('ok');
  });

  it('falls back to the facts over budget, without calling the model', async () => {
    const { model, requests } = fakeModel([answer(step(), step({ plies: 3 }))]);
    const store = new MemoryStore();
    const budget = new CoachBudget(store, { messagesPerPlayer: 1, tokensPerDay: 10_000 });
    await budget.claim(options.subject);
    const c = new Coach({ model, budget, cache: store, models: { fast: 'f', deep: 'd' } });
    const result = await c.explainSteps(report(), 'player', options);
    expect(result.source).toBe('facts');
    expect(requests).toHaveLength(0);
  });

  it('writes French apostrophes', async () => {
    const { model } = fakeModel([
      answer(step({ text: "Cc7+ attaque l'enfilade." }), step({ text: "C'est gagné." })),
    ]);
    const result = await coach(model).explainSteps(report(), 'player', { ...options, lang: 'fr' });
    expect(result.steps?.map((s) => s.text)).toEqual(['Cc7+ attaque l’enfilade.', 'C’est gagné.']);
  });
});
