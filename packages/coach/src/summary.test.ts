import { describe, expect, it } from 'vitest';
import { CoachBudget } from './budget.js';
import type { CoachModel, CoachRequest } from './client.js';
import { Coach } from './coach.js';
import { MemoryStore } from './store.js';
import {
  factsSummary,
  parseLessons,
  summaryMoves,
  summaryPrompt,
  summarySystemPrompt,
  type SummaryGame,
  type SummaryMistake,
} from './summary.js';

const fork: SummaryMistake = {
  ply: 40,
  fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 21',
  played: 'e1e2',
  bestLine: ['d5c7', 'e8e7', 'c7a8'],
  classification: 'blunder',
  drop: 41.6,
  phase: 'endgame',
  timeTrouble: true,
  missedMotifs: ['fork', 'short'],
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
const small = (ply: number, drop: number): SummaryMistake => ({
  ...opening,
  ply,
  drop,
  allowedMotifs: [],
});

const game: SummaryGame = {
  myColor: 'white',
  result: '0-1',
  opening: 'Barnes Opening',
  accuracy: { player: 71.4, opponent: null },
  mistakes: [fork, opening],
};

const options = { lang: 'en' as const, tone: 'neutral' as const, subject: 'player:1' };

function fakeModel(answers: string[], refused = false) {
  const requests: CoachRequest[] = [];
  const model: CoachModel = {
    async complete(request) {
      requests.push(request);
      return { text: answers.shift() ?? '', inputTokens: 100, outputTokens: 20, refused };
    },
  };
  return { model, requests };
}

function coach(model: CoachModel | null) {
  const store = new MemoryStore();
  return new Coach({
    model,
    budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 10_000 }),
    cache: store,
    models: { fast: 'fast-model', deep: 'deep-model' },
  });
}

describe('summaryPrompt', () => {
  it('lists the key moments in order with their facts', () => {
    expect(summaryPrompt(game, options).split('\n')).toEqual([
      'Player color: White',
      'Result: 0-1 (the player lost)',
      'Opening: Barnes Opening',
      'Accuracy: player 71%, opponent ?',
      "Key moments (the player's biggest mistakes, in order):",
      '- 1. f3 (mistake, opening, winning chances lost: 12%). Better: 1. e4 e5; allowed: exposed king',
      '- 21. Ke2 (blunder, endgame, winning chances lost: 42%). Better: 21. Nc7+ Ke7 22. Nxa8; missed: fork, in time trouble',
      '',
      'Write the 3 most useful lessons from this game for the player.',
    ]);
  });

  it('names the piece a move leaves hanging', () => {
    const queen: SummaryMistake = {
      ...opening,
      ply: 2,
      fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2',
      played: 'd1g4',
      bestLine: ['e4d5'],
      allowedMotifs: ['hangingPiece'],
    };
    const hung = { ...game, mistakes: [queen] };
    expect(summaryPrompt(hung, options)).toContain(
      'allowed: hanging piece, left hanging: the queen on g4',
    );
    expect(summaryPrompt(hung, { ...options, lang: 'fr' })).toContain(
      'laissé en prise : la dame en g4',
    );
  });

  it('gives the reason the player said for a move, on one line', () => {
    const said = { ...game, mistakes: [{ ...opening, reason: 'Open the\nbishop ' }] };
    expect(summaryPrompt(said, options)).toContain(
      "allowed: exposed king, player's reason: “Open the bishop”",
    );
    expect(summaryPrompt(said, { ...options, lang: 'fr' })).toContain(
      'raison du joueur : « Open the bishop »',
    );
    expect(summaryPrompt(said, options).split('\n')).toHaveLength(8);
    expect(summarySystemPrompt('en', 'neutral')).toContain("the player's reason");
  });

  it('speaks French with French notation', () => {
    const prompt = summaryPrompt(game, { ...options, lang: 'fr' });
    expect(prompt).toContain('Couleur du joueur : les Blancs');
    expect(prompt).toContain('le joueur a perdu');
    expect(prompt).toContain('- 21. Re2 (gaffe, finale, chances de gain perdues : 42 %)');
    expect(prompt).toContain('Mieux : 21. Cc7+ Re7 22. Cxa8 ; manqué : fourchette, en zeitnot');
    expect(summarySystemPrompt('fr', 'strict')).toContain('exactement 3 leçons');
  });

  it('keeps the five costliest mistakes and says when there is none', () => {
    const many = { ...game, mistakes: [1, 2, 3, 4, 5, 6, 7].map((n) => small(n * 2, n)) };
    const moments = summaryPrompt(many, options)
      .split('\n')
      .filter((line) => line.startsWith('- '));
    expect(moments.map((line) => line.match(/lost: (\d+)%/)?.[1])).toEqual([
      '3',
      '4',
      '5',
      '6',
      '7',
    ]);
    expect(summaryPrompt({ ...game, result: '1-0', mistakes: [] }, options)).toContain(
      'the player won',
    );
    expect(summaryPrompt({ ...game, mistakes: [] }, options)).toContain(
      "Key moments (the player's biggest mistakes, in order): none",
    );
  });

  it('allows the moves played and their best lines', () => {
    expect(summaryMoves(game)).toEqual(['f3', 'e4', 'e5', 'Ke2', 'Nc7+', 'Ke7', 'Nxa8']);
  });
});

describe('parseLessons', () => {
  it('drops numbering, bullets and blank lines and keeps three lessons', () => {
    expect(parseLessons('1. One.\n\n2) Two.\n3. Three.\n4. Four.')).toEqual([
      'One.',
      'Two.',
      'Three.',
    ]);
    expect(parseLessons('- One.\n• Two.')).toEqual(['One.', 'Two.']);
  });

  it('drops an introduction and a conclusion that name no move', () => {
    expect(
      parseLessons(
        'Bravo pour ta partie.\nAu coup 9... g6, tu as permis un sacrifice.\nAu coup 13... Re7, tu as permis une fourchette.\nAu coup 24... Td8, le pion a4 est tombé.\nContinue ainsi !',
      ),
    ).toEqual([
      'Au coup 9... g6, tu as permis un sacrifice.',
      'Au coup 13... Re7, tu as permis une fourchette.',
      'Au coup 24... Td8, le pion a4 est tombé.',
    ]);
    expect(parseLessons('After 1. f3 your king was open.\nCheck forks.\nKeep time.')).toEqual([
      'After 1. f3 your king was open.',
      'Check forks.',
      'Keep time.',
    ]);
  });

  it('keeps the moves a lesson opens with', () => {
    expect(parseLessons('21. Nc7+ forks.\n3... Nf6 hangs f7.\n1. e4 is fine.')).toEqual([
      '21. Nc7+ forks.',
      '3... Nf6 hangs f7.',
      '1. e4 is fine.',
    ]);
  });
});

describe('factsSummary', () => {
  it('writes a lesson per costly mistake', () => {
    expect(factsSummary(game, 'en')).toEqual([
      '1. f3 was a mistake: 1. e4 was better. Your move allowed this: exposed king.',
      '21. Ke2 was a blunder: 21. Nc7+ was better. Idea to spot: fork. Your clock was low: save time in the opening for moments like this.',
    ]);
    expect(factsSummary(game, 'fr')[0]).toBe(
      '1. f3 était une erreur : 1. e4 était meilleur. Ton coup permettait ceci : roi exposé.',
    );
    expect(factsSummary({ ...game, mistakes: [] }, 'fr')).toEqual([
      'Aucune erreur ni gaffe dans cette partie : continue à vérifier chaque coup ainsi.',
    ]);
  });

  it('names no idea for plain or endgame tags', () => {
    const castle = {
      ...fork,
      missedMotifs: ['castling', 'quietMove', 'rookEndgame'],
      timeTrouble: false,
    };
    expect(factsSummary({ ...game, mistakes: [castle] }, 'en')).toEqual([
      '21. Ke2 was a blunder: 21. Nc7+ was better.',
    ]);
  });

  it('keeps the three costliest', () => {
    const many = { ...game, mistakes: [1, 2, 3, 4].map((n) => small(n * 2, n)) };
    expect(factsSummary(many, 'en')).toHaveLength(3);
  });
});

describe('Coach.summarizeGame', () => {
  it('asks the deep model and returns its lessons', async () => {
    const { model, requests } = fakeModel([
      '1. After 1. f3 your king was exposed.\n2. 21. Nc7+ forked king and rook.\n3. Keep time for the endgame.',
    ]);
    const summary = await coach(model).summarizeGame(game, options);
    expect(summary).toEqual({
      lessons: [
        'After 1. f3 your king was exposed.',
        '21. Nc7+ forked king and rook.',
        'Keep time for the endgame.',
      ],
      source: 'llm',
    });
    expect(requests[0]).toMatchObject({ model: 'deep-model', effort: 'medium' });
    expect(requests[0]?.system).toContain('exactly 3 lessons');
  });

  it('drops the sentences that still invent a move after a retry', async () => {
    const { model, requests } = fakeModel([
      'Qh5 was the move.\nKeep time.\nCheck forks.',
      'Play Qh5 next time. Look for forks.\nKeep time.\nCheck 21. Nc7+.',
    ]);
    const summary = await coach(model).summarizeGame(game, options);
    expect(requests).toHaveLength(2);
    expect(summary.lessons).toEqual(['Look for forks.', 'Keep time.', 'Check 21. Nc7+.']);
  });

  it('falls back to the facts without a model or on refusal', async () => {
    expect(await coach(null).summarizeGame(game, options)).toEqual({
      lessons: factsSummary(game, 'en'),
      source: 'facts',
    });
    const { model } = fakeModel(['Sorry.'], true);
    expect((await coach(model).summarizeGame(game, options)).source).toBe('facts');
  });
});
