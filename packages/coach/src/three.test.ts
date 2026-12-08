import { describe, expect, it } from 'vitest';
import { CoachBudget } from './budget.js';
import type { CoachModel, CoachRequest } from './client.js';
import { Coach } from './coach.js';
import { MemoryStore } from './store.js';
import type { SummaryGame, SummaryMistake } from './summary.js';
import { parseThree, threeFacts, threeMistakes, threePrompt, threeSystemPrompt } from './three.js';

const fork: SummaryMistake = {
  ply: 40,
  fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 21',
  played: 'e1e2',
  bestLine: ['d5c7', 'e8e7', 'c7a8'],
  classification: 'blunder',
  drop: 41.6,
  phase: 'endgame',
  timeTrouble: false,
  missedMotifs: ['fork'],
  allowedMotifs: [],
};
const opening: SummaryMistake = {
  ply: 0,
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  played: 'f2f3',
  bestLine: ['e2e4', 'e7e5'],
  classification: 'mistake',
  drop: 12,
  phase: 'opening',
  timeTrouble: false,
  missedMotifs: [],
  allowedMotifs: ['exposedKing'],
};
const small = (ply: number, drop: number): SummaryMistake => ({ ...opening, ply, drop });

const game: SummaryGame = {
  myColor: 'white',
  result: '0-1',
  opening: 'Barnes Opening',
  accuracy: { player: 71.4, opponent: null },
  mistakes: [opening, fork],
};
const options = { lang: 'en' as const, tone: 'neutral' as const, subject: 'player:1' };

function coach(answers: string[] | null) {
  const requests: CoachRequest[] = [];
  const model: CoachModel | null = answers && {
    async complete(request) {
      requests.push(request);
      return { text: answers.shift() ?? '', inputTokens: 100, outputTokens: 20, refused: false };
    },
  };
  const store = new MemoryStore();
  const c = new Coach({
    model,
    budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 10_000 }),
    cache: store,
    models: { fast: 'fast-model', deep: 'deep-model' },
  });
  return { c, requests };
}

describe('three things', () => {
  it('keeps the three costliest mistakes, costliest first', () => {
    const many = { ...game, mistakes: [small(2, 5), small(4, 30), small(6, 9), small(8, 20)] };
    expect(threeMistakes(many).map((m) => m.ply)).toEqual([4, 8, 6]);
  });

  it('asks for one line per moment, listed in the order played', () => {
    expect(threeSystemPrompt('en', 'neutral', 2)).toContain('exactly 2 lines');
    expect(threeSystemPrompt('fr', 'neutral', 3)).toContain('exactement 3 lignes');
    const prompt = threePrompt(game, options);
    expect(prompt.indexOf('1. f3')).toBeLessThan(prompt.indexOf('21. Ke2'));
    expect(prompt.split('\n').at(-1)).toBe(
      'Write the 2 lines, one per key moment, in the same order.',
    );
  });

  it('answers the reason the player gave at a moment', () => {
    expect(threeSystemPrompt('en', 'neutral', 2)).toContain("the player's reason");
    expect(threeSystemPrompt('fr', 'neutral', 2)).toContain('la raison du joueur');
    const said = { ...game, mistakes: [{ ...opening, reason: 'Open the bishop' }] };
    expect(threePrompt(said, options)).toContain("player's reason: “Open the bishop”");
  });

  it('matches the lines to the moments by the order played', () => {
    expect(parseThree('1. f3 opened your king.\n21. Ke2 missed Nc7+.', game)).toEqual([
      { ply: 40, text: '21. Ke2 missed Nc7+.' },
      { ply: 0, text: '1. f3 opened your king.' },
    ]);
    expect(parseThree('1. First.\n2. Second.', game)?.map((t) => t.text)).toEqual([
      'Second.',
      'First.',
    ]);
    expect(parseThree('Only one line.', game)).toBeNull();
  });

  it('writes facts sentences when the model does not answer', async () => {
    const { c } = coach(null);
    const three = await c.threeThings(game, options);
    expect(three).toEqual({ things: threeFacts(game, 'en'), source: 'facts' });
    expect(three.things.map((t) => t.ply)).toEqual([40, 0]);
    expect(three.things[0]!.text).toContain('21. Ke2');
  });

  it('uses the deep model and keeps nothing to say for a clean game', async () => {
    const { c, requests } = coach(['1. f3 opened your king.\n21. Ke2 missed 21. Nc7+.']);
    const three = await c.threeThings(game, options);
    expect(three.source).toBe('llm');
    expect(three.things[0]).toEqual({ ply: 40, text: '21. Ke2 missed 21. Nc7+.' });
    expect(requests[0]).toMatchObject({ model: 'deep-model' });
    expect(await c.threeThings({ ...game, mistakes: [] }, options)).toEqual({
      things: [],
      source: 'facts',
    });
  });
});
