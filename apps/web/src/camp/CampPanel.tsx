import type { CampTurn, CampVerdict } from '@sparring/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadError } from '../components/LoadError.js';
import { Spinner } from '../components/Spinner.js';
import { button, chip, heading, primaryButton } from '../components/ui.js';
import { useSan } from '../i18n/useSan.js';

const VERDICT_STYLE: Record<CampVerdict, string> = {
  logical: 'border-accent/50 bg-accent/10',
  loose: 'border-warn/50 bg-warn/10',
  inaccurate: 'border-warn/50 bg-warn/10',
  mistake: 'border-danger/40 bg-danger/10',
};

export interface CampPanelProps {
  turn: CampTurn | null;
  pending: boolean;
  failed: boolean;
  canGoBack: boolean;
  onBack: () => void;
  onBranch: (uci: string) => void;
  onRetry: () => void;
  /** Offered once the game is over. */
  onRestart?: () => void;
  /** Replies at this position already studied in this camp. */
  studied?: readonly string[];
  reviewing?: boolean;
  nextReview?: string | null;
  gradeFailed?: boolean;
  onRegrade?: () => void;
  /** Shown at the end of the game, or earlier when the player asks for it. */
  summary?: ReactNode;
}

export function CampPanel({
  turn,
  pending,
  failed,
  canGoBack,
  onBack,
  onBranch,
  onRetry,
  onRestart,
  studied = [],
  reviewing = false,
  nextReview = null,
  gradeFailed = false,
  onRegrade,
  summary = null,
}: CampPanelProps) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const judged = turn?.judged ?? null;
  const weak = judged && (judged.verdict === 'inaccurate' || judged.verdict === 'mistake');
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      {reviewing && !judged && turn && !pending && (
        <p className="rounded-2xl border border-line px-4 py-3 text-sm">{t('camp.review.ask')}</p>
      )}
      {gradeFailed && onRegrade && (
        <LoadError text={t('camp.review.gradeFailed')} onRetry={onRegrade} />
      )}
      {nextReview && (
        <p className="text-sm text-muted">
          {new Date(nextReview).toDateString() === new Date().toDateString()
            ? t('camp.review.today')
            : t('camp.review.next', {
                date: new Date(nextReview).toLocaleDateString(i18n.language, {
                  day: 'numeric',
                  month: 'long',
                }),
              })}
        </p>
      )}
      {judged && (
        <section
          className={`rounded-2xl border px-4 py-3 text-sm ${VERDICT_STYLE[judged.verdict]}`}
        >
          <p className="font-medium">{t(`camp.verdict.${judged.verdict}`)}</p>
          <p>{judged.text}</p>
          {weak && canGoBack && (
            <button type="button" className={`${button} mt-2`} onClick={onBack}>
              {t('camp.tryAgain')}
            </button>
          )}
        </section>
      )}
      {turn?.reply && <p className="text-sm">{turn.reply.text}</p>}
      {turn && turn.branches.length > 1 && (
        <section className="flex flex-col gap-2">
          <h2 className={`${heading} text-sm`}>{t('camp.branches')}</h2>
          <ul className="flex flex-wrap gap-2">
            {turn.branches.map((branch) => (
              <li key={branch.uci}>
                <button
                  type="button"
                  className={chip}
                  aria-pressed={branch.uci === turn.reply?.uci}
                  disabled={pending || branch.uci === turn.reply?.uci}
                  onClick={() => onBranch(branch.uci)}
                >
                  {studied.includes(branch.uci) && (
                    <span aria-label={t('camp.studied')} title={t('camp.studied')}>
                      ✓{' '}
                    </span>
                  )}
                  {san(branch.san)} · {Math.round(branch.share * 100)} %
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pending && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Spinner /> {t('camp.thinking')}
        </p>
      )}
      {failed && !pending && <LoadError text={t('camp.failed')} onRetry={onRetry} />}
      {turn && !pending && !turn.over && turn.brief.lines.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={`${heading} text-sm`}>{t('camp.brief')}</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {turn.brief.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="text-sm font-medium">{t('camp.yourMove')}</p>
        </section>
      )}
      {turn?.over && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{t('camp.over')}</p>
          {onRestart && !pending && (
            <button type="button" className={primaryButton} onClick={onRestart}>
              {t('camp.restart')}
            </button>
          )}
        </div>
      )}
      {summary}
    </div>
  );
}
