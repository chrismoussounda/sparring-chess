import type { AnalysisLine } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { formatScore } from '../engine/evaluation.js';
import { replay } from '@sparring/shared';
import { sanOf } from '../games/review.js';
import { useSan } from '../i18n/useSan.js';
import type { Preferred } from '../puzzles/session.js';
import { CoachText } from './CoachText.js';
import { PreviewLine } from './PreviewLine.js';
import { button } from './ui.js';

const LINE_PLIES = 8;

/** A solve with another move than the engine's: both moves compared, their lines on demand. */
export function PreferredMove({
  preferred,
  lines,
  open,
  onToggle,
}: {
  preferred: Preferred;
  /** The engine's line after each of the two moves, from the player's side; null while it thinks. */
  lines: readonly AnalysisLine[] | null;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const engine = san(sanOf(preferred.fen, preferred.uci));
  const played = san(sanOf(preferred.fen, preferred.played));
  const rows = [
    { key: 'engine', who: t('puzzles.engineLine'), uci: preferred.uci },
    { key: 'played', who: t('puzzles.yourLine'), uci: preferred.played },
  ] as const;
  return (
    <>
      <p className="text-sm">
        <CoachText
          text={
            preferred.wins
              ? t('puzzles.compare', {
                  played,
                  engine,
                  playedWin: Math.round(preferred.wins.played),
                  engineWin: Math.round(preferred.wins.engine),
                })
              : t('puzzles.preferred', { move: engine })
          }
          fens={[preferred.fen]}
        />
      </p>
      <button
        type="button"
        aria-expanded={open}
        className={`${button} self-start`}
        onClick={onToggle}
      >
        {t(open ? 'puzzles.showLess' : 'puzzles.showMore')}
      </button>
      {open && (
        <dl className="flex flex-col gap-2 text-sm">
          {rows.map(({ key, who, uci }) => {
            const line = lines?.find((l) => l.pv[0] === uci);
            return (
              <div key={key} className="flex flex-col gap-0.5">
                <dt className="flex items-baseline gap-2 font-semibold">
                  {who}
                  <span className="font-mono tabular-nums text-muted">
                    {line ? formatScore(line.score) : t('puzzles.thinking')}
                  </span>
                </dt>
                <dd className="leading-relaxed">
                  <PreviewLine
                    fen={preferred.fen}
                    sans={
                      line
                        ? replay(preferred.fen, line.pv.slice(0, LINE_PLIES)).moves.map(
                            (m) => m.san,
                          )
                        : [sanOf(preferred.fen, uci)]
                    }
                  />
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </>
  );
}
