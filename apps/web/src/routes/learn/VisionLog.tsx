import { useTranslation } from 'react-i18next';
import { card, eyebrow } from '../../components/ui.js';
import { useSan } from '../../i18n/useSan.js';
import { visionRoundLabel } from '../../vision/messages.js';
import type { RoundResult } from '../../vision/run.js';

export function VisionLog({ log }: { log: readonly RoundResult[] }) {
  const { t } = useTranslation();
  const san = useSan();
  return (
    <section className={`${card} hidden md:flex`} aria-labelledby="vision-log">
      <h2 id="vision-log" className={eyebrow}>
        {t('vision.log.title')}
      </h2>
      {log.length === 0 ? (
        <p className="text-sm text-muted">{t('vision.log.empty')}</p>
      ) : (
        <ol className="flex flex-wrap gap-1.5 text-sm tabular-nums">
          {log.map((result, index) => (
            <li
              key={index}
              className={`rounded-lg border px-2 py-0.5 font-semibold ${
                result.right
                  ? 'border-accent/50 bg-accent/10 text-accent'
                  : 'border-danger/40 bg-danger/10 text-danger'
              }`}
            >
              <span className="sr-only">
                {t(result.right ? 'vision.log.right' : 'vision.log.wrong')}{' '}
              </span>
              {visionRoundLabel(result.round, san) ?? index + 1}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
