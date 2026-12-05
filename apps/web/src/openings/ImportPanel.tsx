import {
  STARTER_REPERTOIRES,
  type RepertoireColor,
  type RepertoireImportResponse,
} from '@sparring/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, primaryButton } from '../components/ui.js';
import { importRepertoire } from './api.js';

interface Props {
  color: RepertoireColor;
  onImported: () => void;
}

type Status =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'done'; result: RepertoireImportResponse }
  | { kind: 'error' };

export function ImportPanel({ color, onImported }: Props) {
  const { t } = useTranslation();
  const [pgn, setPgn] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const run = (text: string) => {
    setStatus({ kind: 'busy' });
    importRepertoire(color, text)
      .then((result) => {
        setStatus({ kind: 'done', result });
        onImported();
      })
      .catch(() => setStatus({ kind: 'error' }));
  };

  const starters = STARTER_REPERTOIRES.filter((starter) => starter.color === color);
  const busy = status.kind === 'busy';

  return (
    <>
      <section
        aria-label={t('repertoire.starters.title')}
        className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700"
      >
        <h2 className="text-sm font-semibold">{t('repertoire.starters.title')}</h2>
        <p className="text-xs text-stone-500">{t('repertoire.starters.help')}</p>
        <ul className="flex flex-col gap-1">
          {starters.map((starter) => (
            <li key={starter.id} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block">{t(`openings.${starter.id}`)}</span>
                <span className="text-xs text-stone-500">
                  {t(`repertoire.starters.against.${starter.against}`)}
                </span>
              </span>
              <button
                type="button"
                className={`${button} shrink-0 py-1 text-xs`}
                disabled={busy}
                onClick={() => run(starter.pgn)}
              >
                {t('repertoire.starters.load')}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-sm" aria-live="polite">
        {status.kind === 'error' && t('repertoire.import.failed')}
        {status.kind === 'done' && (
          <>
            {t('repertoire.import.done', { count: status.result.added })}
            {status.result.conflicts > 0 &&
              ` ${t('repertoire.import.conflicts', { count: status.result.conflicts })}`}
          </>
        )}
      </p>

      <section
        aria-label={t('repertoire.import.title')}
        className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700"
      >
        <h2 className="text-sm font-semibold">{t('repertoire.import.title')}</h2>
        <p className="text-xs text-stone-500">{t('repertoire.import.help')}</p>
        <textarea
          value={pgn}
          onChange={(event) => setPgn(event.target.value)}
          rows={4}
          aria-label={t('repertoire.import.pgn')}
          className="rounded-md border border-stone-300 bg-transparent p-2 tabular-nums text-xs dark:border-stone-700"
        />
        <button
          type="button"
          className={primaryButton}
          disabled={busy || pgn.trim() === ''}
          onClick={() => run(pgn)}
        >
          {t(busy ? 'repertoire.import.importing' : 'repertoire.import.submit')}
        </button>
      </section>
    </>
  );
}
