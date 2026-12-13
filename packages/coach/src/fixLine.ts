import { localSan, type Language, type Score } from '@sparring/shared';
import { formatScore, type PromptOptions } from './prompts.js';
import { numberedLine } from './san.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface FixLineFacts {
  /** The position where the player used to play the habit, with move counters. */
  fen: string;
  /** SAN from the start position to `fen`. */
  before: readonly string[];
  habit: string;
  /** The habit's squares, so the coach does not guess where the piece came from. */
  habitUci: string;
  /** SAN from `fen`, starting with the fix. */
  line: readonly string[];
  kind: 'engine' | 'played';
  /** For a played reply: its games and share among the replies to the fix. */
  games: number | null;
  share: number | null;
  /** For a played reply: 1 for the most common of the replies shown. */
  rank: number | null;
  /** The engine's score at the end of the line, from the player's side. */
  score: Score | null;
}

type Direction = 'forward' | 'back' | 'sideways';

function direction(fen: string, uci: string): Direction {
  const ahead = (Number(uci[3]) - Number(uci[1])) * (fen.split(' ')[1] === 'b' ? -1 : 1);
  return ahead > 0 ? 'forward' : ahead < 0 ? 'back' : 'sideways';
}

const TEXT = {
  en: {
    player: (rating?: number) => (rating ? `Player rated about ${rating}.` : 'Club player.'),
    before: (moves: string) => `Moves so far: ${moves}`,
    habit: (move: string, from: string, to: string, way: Direction) =>
      `In this position the player used to play ${move}: the piece goes from ${from} to ${to}, ${
        { forward: 'forward', back: 'back toward the player’s side', sideways: 'sideways' }[way]
      }. The engine rates it lower.`,
    fix: (move: string) => `The better move is ${move}.`,
    engine: 'The engine’s best line after it',
    played: (reply: string, games: number, share: number, rank: number) =>
      `Against the better move, players at this level answer ${reply} in ${share}% of their replies (${games} games): ${
        rank === 1 ? 'the most common answer' : `a less common answer, number ${rank} by frequency`
      }. The line with the best answer to it`,
    score: 'Score for the player at the end of the line',
    task: 'Talk to the player as “you”. In at most three short sentences, under 70 words, say what the better move does that the habit did not, then the idea of the line. Describe the habit only from the facts above. Name only moves given here.',
  },
  fr: {
    player: (rating?: number) => (rating ? `Joueur classé environ ${rating}.` : 'Joueur de club.'),
    before: (moves: string) => `Coups joués : ${moves}`,
    habit: (move: string, from: string, to: string, way: Direction) =>
      `Dans cette position, le joueur jouait ${move} : la pièce va de ${from} à ${to}, ${
        { forward: 'vers l’avant', back: 'en arrière, vers son camp', sideways: 'sur le côté' }[way]
      }. Le moteur l’évalue moins bien.`,
    fix: (move: string) => `Le meilleur coup est ${move}.`,
    engine: 'La meilleure suite du moteur après ce coup',
    played: (reply: string, games: number, share: number, rank: number) =>
      `Contre le meilleur coup, les joueurs de ce niveau répondent ${reply} dans ${share} % des cas (${games} parties) : ${
        rank === 1
          ? 'la réponse la plus fréquente'
          : `une réponse moins fréquente, n° ${rank} par fréquence`
      }. La suite avec la meilleure réponse`,
    score: 'Évaluation pour le joueur en fin de variante',
    task: 'Tutoie le joueur. En trois phrases courtes au plus, moins de 70 mots, dis ce que le meilleur coup fait de plus que l’habitude, puis l’idée de la variante. Ne décris l’habitude qu’avec les faits ci-dessus. Ne cite que des coups donnés ici.',
  },
} satisfies Record<Language, unknown>;

/** The facts of a fix's line, as the user message that asks the coach to explain it. */
export function fixLinePrompt(facts: FixLineFacts, options: PromptOptions): string {
  const t = TEXT[options.lang];
  const [fix = ''] = facts.line;
  const line = numberedLine(facts.fen, facts.line, options.lang);
  const source =
    facts.kind === 'played' && facts.games !== null && facts.share !== null
      ? t.played(
          localSan(facts.line[1] ?? '', options.lang),
          facts.games,
          Math.round(facts.share * 100),
          facts.rank ?? 1,
        )
      : t.engine;
  return [
    t.player(options.rating),
    `FEN: ${facts.fen}`,
    ...(facts.before.length > 0 ? [t.before(numberedLine(START, facts.before, options.lang))] : []),
    t.habit(
      numberedLine(facts.fen, [facts.habit], options.lang),
      facts.habitUci.slice(0, 2),
      facts.habitUci.slice(2, 4),
      direction(facts.fen, facts.habitUci),
    ),
    t.fix(numberedLine(facts.fen, [fix], options.lang)),
    `${source}: ${line}`,
    ...(facts.score ? [`${t.score}: ${formatScore(facts.score, options.lang)}`] : []),
    '',
    t.task,
  ].join('\n');
}

const RETREAT: Record<Language, RegExp> = { en: /\bretreat/i, fr: /\b(recul|repli|se replie)/i };

const PIECE_WORDS: Record<Language, Record<string, RegExp>> = {
  en: { K: /\bking/i, Q: /\bqueen/i, R: /\brook/i, B: /\bbishop/i, N: /\bknight/i, P: /\bpawn/i },
  fr: { K: /\broi\b/i, Q: /\bdame/i, R: /\btour/i, B: /\bfou/i, N: /\bcavalier/i, P: /\bpion/i },
};

const mentions = (sentence: string, word: string) =>
  word !== '' && new RegExp(`(^|[^\\w])${word.replace(/[+#]/g, '\\$&')}(?![\\w])`).test(sentence);

/**
 * Drops the sentences that call the habit a retreat when its piece did not move back. A retreat
 * sentence is about the habit when it names the habit, or names its kind of piece and no other
 * move of the line: "the bishop retreats to b4" after cxd4 is about the line, and stays.
 */
export function dropFalseRetreat(text: string, facts: FixLineFacts, lang: Language): string {
  if (direction(facts.fen, facts.habitUci) === 'back') return text;
  const habit = [facts.habit, localSan(facts.habit, lang), facts.habitUci.slice(2, 4)];
  const piece = PIECE_WORDS[lang][/^[KQRBN]/.test(facts.habit) ? facts.habit[0]! : 'P']!;
  const others = facts.line
    .slice(1)
    .flatMap((san) => [san, localSan(san, lang)])
    .map((san) => san.replace(/[+#]+$/, ''));
  const aboutHabit = (sentence: string) =>
    habit.some((word) => mentions(sentence, word)) ||
    (piece.test(sentence) && !others.some((san) => mentions(sentence, san)));
  return text
    .split(/(?<=[.!?])(?<!(?:^|\s)\d+\.)\s+/)
    .filter((sentence) => !(RETREAT[lang].test(sentence) && aboutHabit(sentence)))
    .join(' ')
    .trim();
}
