import type { MistakeDraft } from '@sparring/db';
import { materialSignature, pawnBitboards, pawnFiles, phaseOf, type Side } from '@sparring/shared';
import { OUTCOME_MOTIFS } from '@sparring/tactics';
import type { GameAnalysis } from './analyse.js';

const OPENING_PLIES = 10;
const TIME_TROUBLE_SHARE = 0.1;
const MISTAKE_CLASSES = new Set(['mistake', 'blunder', 'missed-win']);

export interface AnalysedGame {
  myColor: Side;
  timeControl: string | null;
}

export function baseTimeMs(timeControl: string | null): number | null {
  const base = Number(timeControl?.split('+')[0]);
  return timeControl && !timeControl.includes('/') && base > 0 ? base * 1000 : null;
}

export function extractMistakes(game: AnalysedGame, analysis: GameAnalysis): MistakeDraft[] {
  const baseMs = baseTimeMs(game.timeControl);
  const opening = analysis.plies.slice(0, OPENING_PLIES).map((p) => p.uci);

  return analysis.plies.flatMap(({ ply, fen, uci, linesBefore, report, clockMs }) => {
    const { classification } = report;
    if (report.color !== game.myColor || !MISTAKE_CLASSES.has(classification.class)) return [];
    const best = report.best?.uci;
    if (!best) return [];
    const phase = phaseOf(fen, ply);
    const missedMotifs = report.bestMotifs.map(String);
    const allowedMotifs = report.replyMotifs.map(String);
    const motif =
      [...allowedMotifs, ...missedMotifs].find((m) => !OUTCOME_MOTIFS.has(m)) ?? 'other';
    const pawns = pawnBitboards(fen);
    return [
      {
        ply,
        fen,
        played: uci,
        best,
        bestLine: [...(linesBefore[0]?.moves ?? [])].slice(0, 8),
        classification: classification.class,
        drop: classification.drop,
        missedMotifs,
        allowedMotifs,
        phase,
        timeTrouble: baseMs !== null && clockMs !== null && clockMs < baseMs * TIME_TROUBLE_SHARE,
        context: {
          openingMoves: opening,
          whitePawns: pawns.white.toString(),
          blackPawns: pawns.black.toString(),
          materialSig: materialSignature(fen),
          phase,
          motifTags: [...new Set([...missedMotifs, ...allowedMotifs])],
          familyId: `${motif}|${phase}|${pawnFiles(fen)}`,
        },
      },
    ];
  });
}
