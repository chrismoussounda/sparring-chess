import { isTablebaseScore, winPercentFromCp, type Score, type Side } from '@sparring/shared';

/** UCI scores are from the side to move; the UI shows them from White's side. */
export function whiteScore(score: Score, turn: Side): Score {
  if (turn === 'white') return score;
  return 'cp' in score ? { cp: -score.cp } : { mate: -score.mate };
}

export function formatScore(score: Score): string {
  if ('mate' in score) return `${score.mate < 0 ? '-' : ''}#${Math.abs(score.mate)}`;
  if (isTablebaseScore(score)) return score.cp > 0 ? '+TB' : '-TB';
  const pawns = (score.cp / 100).toFixed(1);
  return score.cp > 0 ? `+${pawns}` : pawns === '-0.0' ? '0.0' : pawns;
}

/** White's share of the bar, 0–100, using Lichess's win-chance curve. */
export function whiteBarPercent(score: Score): number {
  if ('mate' in score || isTablebaseScore(score)) {
    return ('mate' in score ? score.mate : score.cp) > 0 ? 100 : 0;
  }
  return winPercentFromCp(score.cp);
}
