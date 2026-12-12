import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useThreeThings } from '../play/useThreeThings.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { LearnLink } from './LearnLink.js';
import { card, eyebrow } from './ui.js';

/** The game's three costliest moments in plain words, each with something to practise. */
export function ThreeThingsCard({ gameId }: { gameId: string }) {
  const { t } = useTranslation();
  const { ready, waiting } = useThreeThings(gameId);
  useSpeak(ready && sentences(ready.three.things.map((thing) => thing.text)), {
    channel: 'summary',
  });
  if (!ready && !waiting) return null;

  return (
    <section aria-live="polite" className={card}>
      <p className={eyebrow}>{t('threeThings.title')}</p>
      {!ready ? (
        <p className="text-sm text-muted">{t('threeThings.finding')}</p>
      ) : ready.three.things.length === 0 ? (
        <p className="text-sm">{t('threeThings.clean')}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {ready.three.things.map(({ ply, text, link }) => (
            <li key={ply} className="flex flex-col items-start gap-2 text-sm">
              <p>{text}</p>
              <LearnLink link={link} gameId={ready.gameId} />
            </li>
          ))}
        </ol>
      )}
      {ready?.limited && <p className="text-xs text-muted">{t('threeThings.limited')}</p>}
      {ready && (
        <Link
          to="/games/$id"
          params={{ id: ready.gameId }}
          className="self-start text-sm font-semibold underline"
        >
          {t('threeThings.review')}
        </Link>
      )}
    </section>
  );
}
