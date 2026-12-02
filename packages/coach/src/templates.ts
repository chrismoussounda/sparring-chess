import { type Language, localSan } from '@sparring/shared';
import type { PieceType } from '@sparring/tactics';
import type { MoveReport } from './report.js';
import { numberedLine } from './san.js';

interface PieceWords {
  name: string;
  /** "your knight", "ton cavalier" */
  your: string;
  /** "the knight", "le cavalier" */
  the: string;
  /** "it", "le" */
  it: string;
}

const PIECES: Record<Language, Record<PieceType, PieceWords>> = {
  en: {
    p: { name: 'pawn', your: 'your pawn', the: 'the pawn', it: 'it' },
    n: { name: 'knight', your: 'your knight', the: 'the knight', it: 'it' },
    b: { name: 'bishop', your: 'your bishop', the: 'the bishop', it: 'it' },
    r: { name: 'rook', your: 'your rook', the: 'the rook', it: 'it' },
    q: { name: 'queen', your: 'your queen', the: 'the queen', it: 'it' },
    k: { name: 'king', your: 'your king', the: 'the king', it: 'it' },
  },
  fr: {
    p: { name: 'pion', your: 'ton pion', the: 'le pion', it: 'le' },
    n: { name: 'cavalier', your: 'ton cavalier', the: 'le cavalier', it: 'le' },
    b: { name: 'fou', your: 'ton fou', the: 'le fou', it: 'le' },
    r: { name: 'tour', your: 'ta tour', the: 'la tour', it: 'la' },
    q: { name: 'dame', your: 'ta dame', the: 'la dame', it: 'la' },
    k: { name: 'roi', your: 'ton roi', the: 'le roi', it: 'le' },
  },
};

export const pieceWords = (piece: PieceType, lang: Language) => PIECES[lang][piece];

type Phrases = {
  mateIn1: (best: string) => string;
  missedMate: (n: number, line: string) => string;
  allowedMate: (played: string, n: number, line: string) => string;
  leftHanging: (played: string, piece: PieceWords, square: string, reply: string) => string;
  missedCapture: (best: string, piece: string, square: string) => string;
  best: (played: string) => string;
  brilliant: (played: string) => string;
  good: (played: string, best: string) => string;
  natural: (played: string, best: string) => string;
};

const PHRASES: Record<Language, Phrases> = {
  en: {
    mateIn1: (best) => `${best} was checkmate.`,
    missedMate: (n, line) => `You had a forced mate in ${n}: ${line}.`,
    allowedMate: (played, n, line) =>
      `After ${played}, your opponent has a forced mate in ${n}: ${line}.`,
    leftHanging: (played, piece, square, reply) =>
      `${played} leaves ${piece.your} on ${square} without enough protection, and the reply ${reply} wins ${piece.it}. Before each move, check what your opponent can take.`,
    missedCapture: (best, piece, square) =>
      `${best} wins ${piece} on ${square}, which nothing defends. Always look for free pieces first.`,
    best: (played) => `${played} is the best move.`,
    brilliant: (played) => `${played}! A sacrifice that works, and a hard one to find.`,
    good: (played, best) => `${played} is fine; ${best} was a little more precise.`,
    natural: (played, best) =>
      `${played} is the natural move here and just as good. The computer prefers ${best}, which is hard to find and not needed at your level.`,
  },
  fr: {
    mateIn1: (best) => `${best} était mat.`,
    missedMate: (n, line) => `Tu avais un mat forcé en ${n} : ${line}.`,
    allowedMate: (played, n, line) =>
      `Après ${played}, ton adversaire a un mat forcé en ${n} : ${line}.`,
    leftHanging: (played, piece, square, reply) =>
      `${played} laisse ${piece.your} en ${square} sans protection suffisante, et la réponse ${reply} ${piece.it} gagne. Avant chaque coup, regarde ce que ton adversaire peut prendre.`,
    missedCapture: (best, piece, square) =>
      `${best} gagne ${piece} en ${square}, que rien ne défend. Cherche toujours d’abord les pièces gratuites.`,
    best: (played) => `${played} est le meilleur coup.`,
    brilliant: (played) => `${played} ! Un sacrifice qui fonctionne, et difficile à trouver.`,
    good: (played, best) => `${played} est correct ; ${best} était un peu plus précis.`,
    natural: (played, best) =>
      `${played} est le coup naturel ici, et il vaut autant. L’ordinateur préfère ${best}, difficile à trouver et inutile à ton niveau.`,
  },
};

/**
 * An explanation written from the facts alone, for the cases a template says well.
 * Returns null when the move needs the LLM.
 */
export function templateComment(report: MoveReport, lang: Language): string | null {
  const say = PHRASES[lang];
  const san = (s: string) => localSan(s, lang);
  const played = san(report.played.san);
  const best = report.bestLine[0] ? san(report.bestLine[0]) : null;
  const cls = report.classification.class;
  const isBestMove = report.best?.uci === report.played.uci;

  const before = report.scoreBefore;
  if ('mate' in before && before.mate > 0 && !isBestMove && best) {
    const afterMate = 'mate' in report.scoreAfter && report.scoreAfter.mate > 0;
    if (!afterMate) {
      return before.mate === 1
        ? say.mateIn1(best)
        : say.missedMate(
            before.mate,
            numberedLine(report.fen, report.bestLine.slice(0, before.mate * 2 - 1), lang),
          );
    }
  }

  const after = report.scoreAfter;
  if ('mate' in after && after.mate < 0 && !('mate' in before && before.mate < 0)) {
    return say.allowedMate(
      played,
      -after.mate,
      numberedLine(report.fenAfter, report.reply.slice(0, -after.mate * 2 - 1), lang),
    );
  }

  if (cls === 'mistake' || cls === 'blunder') {
    const replySan = report.reply[0];
    const lost = report.played.leftHanging.find((p) => replySan?.includes(`x${p.square}`));
    if (lost && replySan) {
      return say.leftHanging(played, pieceWords(lost.piece, lang), lost.square, san(replySan));
    }
    const target = report.best?.captured
      ? report.position.hanging.find(
          (p) => p.color !== report.played.color && report.best?.uci.slice(2, 4) === p.square,
        )
      : undefined;
    if (target && best && !report.played.captured) {
      return say.missedCapture(best, pieceWords(target.piece, lang).the, target.square);
    }
  }

  const quiet = report.bestMotifs.every((m) =>
    ['oneMove', 'short', 'long', 'veryLong', 'quietMove', 'defensiveMove'].includes(m),
  );
  if (cls === 'brilliant') return say.brilliant(played);
  if (cls === 'best' && quiet) return say.best(played);
  const engineBest = report.suggestions.find((s) => s.engineRank === 1);
  const humanBest = report.suggestions[0];
  if (
    cls === 'good' &&
    best &&
    engineBest?.kind === 'engine-only' &&
    humanBest?.uci === report.played.uci
  ) {
    return say.natural(played, best);
  }
  if (cls === 'good' && quiet && best) return say.good(played, best);
  return null;
}
