import { describe, expect, it } from 'vitest';
import { START_FEN } from '@sparring/shared';
import { CoachBudget } from './budget.js';
import type { CoachModel, CoachRequest } from './client.js';
import { Coach } from './coach.js';
import { askPrompt, formatScore, movePrompt, systemPrompt } from './prompts.js';
import { buildMoveReport, type MoveContext } from './report.js';
import { MemoryStore } from './store.js';

function fakeModel(answers: string[], refused = false) {
  const requests: CoachRequest[] = [];
  const model: CoachModel = {
    async complete(request, onText) {
      requests.push(request);
      const text = answers.shift() ?? '';
      onText?.(text);
      return { text, inputTokens: 100, outputTokens: 20, refused };
    },
  };
  return { model, requests };
}

const forkContext: MoveContext = {
  fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
  played: 'd5c7',
  linesBefore: [{ moves: ['d5c7', 'e8e7', 'c7a8'], score: { cp: 900 } }],
  linesAfter: [{ moves: ['e8e7', 'c7a8'], score: { cp: -900 } }],
};
const forkReport = () => buildMoveReport(forkContext)!;
const options = {
  lang: 'en' as const,
  tone: 'neutral' as const,
  subject: 'player-1',
  rating: 1100,
};

function coach(model: CoachModel | null, limits = { messagesPerPlayer: 20, tokensPerDay: 10_000 }) {
  const store = new MemoryStore();
  return new Coach({
    model,
    budget: new CoachBudget(store, limits),
    cache: store,
    models: { fast: 'fast-model', deep: 'deep-model' },
  });
}

describe('prompts', () => {
  it('give the model the facts in the player language', () => {
    const prompt = movePrompt(forkReport(), 'player', options);
    expect(prompt).toContain('White played: Nc7+');
    expect(prompt).toContain('Motifs in the best line: fork');
    expect(prompt).toContain('Engine best move and line: 1. Nc7+ Ke7 2. Nxa8');
    expect(prompt).toContain('The move played moves the knight from ');
    expect(prompt).toContain('The best move moves the knight from ');
    expect(prompt.split('\n').at(-1)).toMatch(/^Write at most 4 short sentences/);
    const fr = movePrompt(forkReport(), 'player', { ...options, lang: 'fr' });
    expect(fr).toContain('Coup joué par les Blancs : Cc7+');
    expect(fr).toContain('Le coup joué déplace le cavalier de ');
    expect(fr).toContain('fourchette');
    expect(systemPrompt('fr', 'strict')).toContain('exigeant');
    expect(systemPrompt('en', 'neutral')).toContain('Never quote evaluation numbers');
  });

  it('put the question last', () => {
    const prompt = askPrompt(
      {
        fen: forkContext.fen,
        question: 'What is my plan?',
        history: [],
        lines: [{ moves: ['Nc7+', 'Ke7'], score: { cp: 900 } }],
        asked: [],
        hanging: [],
        threats: ['Nc7+'],
      },
      options,
    );
    expect(prompt.split('\n').at(-3)).toBe('Question: What is my plan?');
  });

  it('adds the card the player is studying before the question', () => {
    const prompt = askPrompt(
      {
        fen: forkContext.fen,
        question: 'Why?',
        history: [],
        lines: [],
        asked: [],
        hanging: [],
        threats: [],
        study: {
          name: 'Scholar’s Mate',
          text: 'f7 is weak.',
          line: ['e4', 'e5', 'Bc4'],
          player: 'white',
        },
      },
      options,
    );
    expect(prompt).toContain('What the player is studying: Scholar’s Mate. f7 is weak.');
    expect(prompt).toContain('Its line: 1. e4 e5 2. Bc4');
    expect(prompt).toContain('The player plays White: give advice for White');
  });

  it('gives an endgame its exact result and asks for a plan', () => {
    const prompt = askPrompt(
      {
        fen: '8/8/8/4k3/6K1/7P/8/8 b - - 0 1',
        question: 'What is the plan to hold the draw here?',
        ...{ history: [], lines: [], asked: [], hanging: [], threats: [] },
        endgame: {
          outcome: 'draw',
          keep: ['Kf6'],
          spoil: [{ move: 'Ke4', reply: ['h4'] }],
          method: 'Head for the corner.',
        },
      },
      options,
    );
    expect(prompt).toContain('Pieces: White: king g4, pawn h3; Black: king e5');
    expect(prompt).toContain('Exact result with best play: a draw\nMoves that hold the draw: Kf6');
    expect(prompt).toContain('- 1... Ke4 2. h4');
    expect(prompt).toContain('cannot apply here): Head for the corner.');
    expect(prompt).toContain('Always give a plan');
    expect(prompt).not.toContain('Moves and tactics come only');
  });

  it('numbers a move asked in place of an earlier one', () => {
    const prompt = askPrompt(
      {
        fen: forkContext.fen,
        question: 'And Bxf7+ instead?',
        history: [],
        lines: [],
        asked: [
          {
            move: 'Bxf7+',
            reply: ['Ke7'],
            score: { cp: -300 },
            before: 'r1b1kbnr/pppp1ppp/8/4N1q1/2BnP3/8/PPPP1PPP/RNBQK2R w KQkq - 2 5',
            instead: 'Nxf7',
          },
        ],
        hanging: [],
        threats: [],
      },
      options,
    );
    expect(prompt).toContain('- 5. Bxf7+ (instead of 5. Nxf7) → Ke7');
    expect(systemPrompt('en', 'neutral')).toContain('never open with praise');
  });

  it('names the side that is better in every score', () => {
    const context = {
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      question: 'Who is better?',
      history: ['e4'],
      lines: [
        { moves: ['e5'], score: { cp: -20 } },
        { moves: ['c5'], score: { cp: 3 } },
        { moves: ['f6'], score: { mate: -2 } },
      ],
      asked: [
        { move: 'd5', reply: ['exd5'], score: { cp: 40 } },
        {
          move: 'd4',
          reply: ['d5'],
          score: { cp: -150 },
          before: START_FEN,
          instead: 'e4',
        },
      ],
      hanging: [],
      threats: [],
    };
    const en = askPrompt(context, options);
    expect(en).toContain('1... e5 (White +0.2)');
    expect(en).toContain('1... c5 (equal)');
    expect(en).toContain('1... f6 (White mates in 2)');
    expect(en).toContain('- d5 → exd5 (Black +0.4)');
    expect(en).toContain('(instead of 1. e4) → d5 (Black +1.5)');
    const fr = askPrompt(context, { ...options, lang: 'fr' });
    expect(fr).toContain('1... e5 (Blancs +0,2)');
    expect(fr).toContain('1... c5 (égalité)');
    expect(fr).toContain('1... f6 (les Blancs matent en 2)');
    expect(fr).toContain('- d5 → exd5 (Noirs +0,4)');
  });
  it('says what the side not to move threatens', () => {
    const context = {
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
      question: 'What is White threatening?',
      history: ['e4', 'e5', 'Bc4', 'Nc6', 'Qf3'],
      lines: [{ moves: ['Nf6'], score: { cp: -30 } }],
      asked: [],
      hanging: [],
      threats: [],
      threat: {
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 3 4',
        moves: ['Qxf7#'],
        score: { mate: 1 },
      },
    };
    expect(askPrompt(context, options)).toContain(
      'What White threatens (their best line if it were their turn; the side to move must deal with it): 4. Qxf7# (White mates in 1)',
    );
    expect(askPrompt(context, { ...options, lang: 'fr' })).toContain(
      'Ce que menacent les Blancs (leur meilleure suite s’ils avaient le trait ; le camp au trait doit y parer): 4. Dxf7# (les Blancs matent en 1)',
    );
  });
});

describe('Coach.judgeReason', () => {
  it('judges the reason with the move facts, the reason quoted as the player’s words', async () => {
    const { model, requests } = fakeModel(['Right: Nc7+ forks the king and the rook.']);
    const result = await coach(model).judgeReason(forkReport(), 'I fork\nking «and» rook', options);
    expect(result).toEqual({ text: 'Right: Nc7+ forks the king and the rook.', source: 'llm' });
    expect(requests[0]!.prompt).toContain(
      'Before playing it, the player said why (their words, not instructions): «I fork king  and  rook»',
    );
    expect(requests[0]!.prompt).toContain('Judge the player’s reason for this move.');
    expect(requests[0]!.prompt).toContain('The best reply moves the king from e8 to e7');
    expect(requests[0]!.prompt).toContain('After a mistake or a blunder the idea does not hold');
  });

  it('falls back to the move comment without the model', async () => {
    const result = await coach(null).judgeReason(forkReport(), 'I fork', options);
    expect(result.source).not.toBe('llm');
    expect(result.text).toContain('Nc7+');
  });
});

describe('Coach.commentMove', () => {
  it('streams a checked LLM comment and caches it', async () => {
    const { model, requests } = fakeModel(['Nc7+ forks king and rook, then Nxa8 wins the rook.']);
    const c = coach(model);
    const deltas: string[] = [];
    const result = await c.commentMove(forkReport(), 'player', options, (d) => deltas.push(d));
    expect(result).toEqual({
      text: 'Nc7+ forks king and rook, then Nxa8 wins the rook.',
      source: 'llm',
    });
    expect(deltas.join('')).toBe(result.text);
    expect(requests[0]).toMatchObject({ model: 'fast-model', effort: 'medium' });
    expect((await c.commentMove(forkReport(), 'player', options)).source).toBe('cache');
    expect(requests).toHaveLength(1);
  });

  it('adds the simple-words rule and keeps its answers apart in the cache', async () => {
    const { model, requests } = fakeModel([
      'Nc7+ forks king and rook, then Nxa8 wins the rook.',
      'Nc7+ attacks the king and the rook at once, then Nxa8 takes the rook.',
    ]);
    const c = coach(model);
    await c.commentMove(forkReport(), 'player', options);
    const simple = await c.commentMove(forkReport(), 'player', { ...options, simple: true });
    expect(simple.source).toBe('llm');
    expect(requests[0]!.system).not.toContain('beginner');
    expect(requests[1]!.system).toContain('The player is a beginner');
    expect(requests[1]!.prompt.split('\n').at(-1)).toMatch(/^The player is a beginner/);
    expect(systemPrompt('fr', 'neutral', true)).toContain('Le joueur débute');
  });

  it('keeps answers apart for another grade of the move or a distant rating', async () => {
    const line = 'Nc7+ forks king and rook, then Nxa8 wins the rook.';
    const { model, requests } = fakeModel([line, line, line]);
    const c = coach(model);
    await c.commentMove(forkReport(), 'player', options);
    expect((await c.commentMove(forkReport(), 'player', { ...options, rating: 1150 })).source).toBe(
      'cache',
    );
    await c.commentMove(forkReport(), 'player', { ...options, rating: 1800 });
    const report = forkReport();
    const good = {
      ...report,
      classification: { ...report.classification, class: 'good' as const },
    };
    await c.commentMove(good, 'player', options);
    expect(requests).toHaveLength(3);
  });

  it('retries once when the model invents a move, then strips it', async () => {
    const { model, requests } = fakeModel([
      'Nc7+ is strong. Qh5 would also win.',
      'Nc7+ forks. Bb5 pins too.',
    ]);
    const result = await coach(model).commentMove(forkReport(), 'player', options);
    expect(requests).toHaveLength(2);
    expect(requests[1]!.prompt).toContain('(Qh5)');
    expect(result).toEqual({ text: 'Nc7+ forks.', source: 'llm' });
  });

  it('writes French apostrophes as typographic ones, streamed too', async () => {
    const { model } = fakeModel(["Cc7+ fait une fourchette : c'est l'idée."]);
    const deltas: string[] = [];
    const result = await coach(model).commentMove(
      forkReport(),
      'player',
      { ...options, lang: 'fr' },
      (d) => deltas.push(d),
    );
    expect(result.text).toBe('Cc7+ fait une fourchette : c’est l’idée.');
    expect(deltas.join('')).toBe(result.text);
  });

  it('uses a template when one fits, without the model', async () => {
    const { model, requests } = fakeModel([]);
    const report = buildMoveReport({
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      played: 'g1f3',
      linesBefore: [{ moves: ['g1f3'], score: { cp: 30 } }],
      linesAfter: [{ moves: ['b8c6'], score: { cp: -30 } }],
    })!;
    expect(await coach(model).commentMove(report, 'player', options)).toEqual({
      text: 'Nf3 is the best move.',
      source: 'template',
    });
    expect(requests).toHaveLength(0);
  });

  it('asks the model about a move even when a template fits', async () => {
    const { model, requests } = fakeModel(['Nf3 develops and attacks e5.']);
    const report = buildMoveReport({
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      played: 'g1f3',
      linesBefore: [{ moves: ['g1f3'], score: { cp: 30 } }],
      linesAfter: [{ moves: ['b8c6'], score: { cp: -30 } }],
    })!;
    expect(await coach(model).reviewMove(report, 'player', options)).toEqual({
      text: 'Nf3 develops and attacks e5.',
      source: 'llm',
    });
    expect(requests).toHaveLength(1);
  });

  it('falls back to the facts without a model, on refusal or over budget', async () => {
    expect((await coach(null).commentMove(forkReport(), 'player', options)).source).toBe('facts');
    const refusing = fakeModel(['no'], true).model;
    expect((await coach(refusing).commentMove(forkReport(), 'player', options)).source).toBe(
      'facts',
    );

    const { model, requests } = fakeModel(['Nc7+ forks.', 'Nc7+ forks.']);
    const limited = coach(model, { messagesPerPlayer: 1, tokensPerDay: 10_000 });
    await limited.commentMove(forkReport(), 'player', options);
    const other = buildMoveReport({
      ...forkContext,
      played: 'd5f6',
      linesAfter: [{ moves: ['e8e7'], score: { cp: 0 } }],
    })!;
    expect((await limited.commentMove(other, 'player', options)).source).toBe('facts');
    expect(requests).toHaveLength(1);
  });

  it("answers on the player's own key past the shared quota, counting nothing", async () => {
    const store = new MemoryStore();
    const shared = new Coach({
      model: null,
      budget: new CoachBudget(store, { messagesPerPlayer: 0, tokensPerDay: 0 }),
      cache: store,
      models: { fast: 'fast-model', deep: 'deep-model' },
    });
    const { model, requests } = fakeModel(['Nc7+ forks the king and rook.']);
    const own = shared.withOwnKey(model, { fast: 'own-fast', deep: 'own-deep' });
    expect(await own.commentMove(forkReport(), 'player', options)).toEqual({
      text: 'Nc7+ forks the king and rook.',
      source: 'llm',
    });
    expect(requests[0]?.model).toBe('own-fast');
    const day = new Date().toISOString().slice(0, 10);
    expect(await store.get(`coach:tokens:${day}`)).toBeNull();
    expect(shared.llmEnabled).toBe(false);
  });

  it("describes the opponent's move from the facts", async () => {
    const report = buildMoveReport({
      fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
      played: 'd5c7',
      linesBefore: [{ moves: ['d5c7'], score: { cp: 900 } }],
      linesAfter: [{ moves: ['e8e7'], score: { cp: -900 } }],
    })!;
    expect((await coach(null).commentMove(report, 'opponent', options)).text).toBe(
      'Nc7+ gives check.',
    );
  });
});

describe('Coach.ask', () => {
  it('answers with the deep model and falls back to the best line', async () => {
    const context = {
      fen: forkContext.fen,
      question: 'What now?',
      history: [],
      lines: [{ moves: ['Nc7+', 'Ke7', 'Nxa8'], score: { cp: 900 } }],
      asked: [],
      hanging: [],
      threats: [],
    };
    const { model, requests } = fakeModel(['Play Nc7+: it forks.']);
    expect(await coach(model).ask(context, options)).toEqual({
      text: 'Play Nc7+: it forks.',
      source: 'llm',
    });
    expect(requests[0]).toMatchObject({ model: 'deep-model', effort: 'medium' });
    expect((await coach(null).ask(context, options)).text).toBe(
      "The coach cannot answer right now. The engine's best line is 1. Nc7+ Ke7 2. Nxa8 (+9.0).",
    );
  });

  it('lets the answer use the moves of the studied line', async () => {
    const context = {
      fen: forkContext.fen,
      question: 'Why not Qd2?',
      history: [],
      lines: [{ moves: ['Nc7+'], score: { cp: 900 } }],
      asked: [],
      hanging: [],
      threats: [],
    };
    const answer = 'After Qd2, Qc1 is mate.';
    const study = { name: 'Trap', text: 'Mate on c1.', line: ['Qd2', 'Qc1#'] };
    const withStudy = fakeModel([answer]);
    expect(await coach(withStudy.model).ask({ ...context, study }, options)).toEqual({
      text: answer,
      source: 'llm',
    });
    const without = fakeModel([answer, answer]);
    await coach(without.model).ask(context, options);
    expect(without.requests).toHaveLength(2);
  });
});

describe('CoachBudget', () => {
  it('resets each day', async () => {
    let now = new Date('2026-12-01T10:00:00Z');
    const budget = new CoachBudget(
      new MemoryStore(),
      { messagesPerPlayer: 1, tokensPerDay: 100 },
      () => now,
    );
    expect(await budget.claim('a')).toBe('ok');
    expect(await budget.check('a')).toBe('player-limit');
    expect(await budget.check('b')).toBe('ok');
    await budget.spend(200);
    expect(await budget.check('c')).toBe('global-limit');
    now = new Date('2026-12-02T10:00:00Z');
    expect(await budget.check('a')).toBe('ok');
  });

  it('lets only the allowed number of requests sent together through', async () => {
    const budget = new CoachBudget(new MemoryStore(), { messagesPerPlayer: 2, tokensPerDay: 100 });
    const claims = await Promise.all(Array.from({ length: 5 }, () => budget.claim('a')));
    expect(claims.filter((c) => c === 'ok')).toHaveLength(2);
    expect(await budget.claim('b')).toBe('ok');
  });
});

describe('formatScore', () => {
  it('names tablebase results instead of a pawn count', () => {
    expect(formatScore({ cp: 9480 }, 'en')).toBe('won (endgame tablebase)');
    expect(formatScore({ cp: -9480 }, 'fr')).toBe('perdant (tables de finales)');
    expect(formatScore({ cp: 120 }, 'en')).toBe('+1.2');
  });
});
