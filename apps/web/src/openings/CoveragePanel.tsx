import { START_FEN, type Coverage, type CoverageGap } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { Spinner } from '../components/Spinner.js';
import { button, eyebrow } from '../components/ui.js';
import { CoachText } from '../components/CoachText.js';
import { useSan } from '../i18n/useSan.js';
import { ExplorerError } from './ExplorerError.js';
import type { ExplorerFailure } from './explorerFailure.js';
import { gapLine, lineText, walkLine } from './tree.js';

export type CoverageState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; coverage: Coverage }
  | { kind: 'error'; reason: ExplorerFailure };

interface Props {
  state: CoverageState;
  gaps: CoverageGap[];
  onCheck: () => void;
  onPrepare: (line: string[]) => void;
}

const percent = (share: number) => Math.round(share * 100);

export function CoveragePanel({ state, gaps, onCheck, onPrepare }: Props) {
  const { t } = useTranslation();
  const san = useSan();

  const describe = (gap: CoverageGap) => {
    const line = lineText(walkLine(gapLine(gap)).steps.map((step) => san(step.san)));
    const before = lineText(walkLine(gap.line).steps.map((step) => san(step.san)));
    if (gap.kind === 'choose') {
      return before
        ? t('repertoire.coverage.choose', { line: before })
        : t('repertoire.coverage.chooseStart');
    }
    return t('repertoire.coverage.reply', { line });
  };

  return (
    <section
      aria-label={t('repertoire.coverage.title')}
      className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex items-center gap-2">
        <h2 className={eyebrow}>{t('repertoire.coverage.title')}</h2>
        <button
          type="button"
          className={`${button} ml-auto py-1 text-xs`}
          onClick={onCheck}
          disabled={state.kind === 'loading'}
        >
          {t('repertoire.coverage.check')}
        </button>
      </div>
      {state.kind === 'loading' && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <Spinner />
          {t('repertoire.coverage.checking')}
        </p>
      )}
      {state.kind === 'error' && (
        <ExplorerError reason={state.reason} failed={t('repertoire.coverage.failed')} />
      )}
      {state.kind === 'ready' && (
        <>
          <p className="text-sm">
            {t('repertoire.coverage.covered', { percent: percent(state.coverage.covered) })}
          </p>
          {gaps.length === 0 ? (
            <p className="text-sm text-muted">{t('repertoire.coverage.none')}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {gaps.map((gap) => (
                <li
                  key={`${gap.position}|${gap.move?.uci ?? ''}`}
                  className="flex items-center gap-2 text-sm"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block">
                      <CoachText text={describe(gap)} fens={[START_FEN]} />
                    </span>
                    <span className="text-xs text-muted">
                      {t('repertoire.coverage.share', { percent: percent(gap.share) })}
                    </span>
                  </span>
                  <button
                    type="button"
                    className={`${button} shrink-0 py-1 text-xs`}
                    onClick={() => onPrepare(gapLine(gap))}
                  >
                    {t('repertoire.coverage.prepare')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
