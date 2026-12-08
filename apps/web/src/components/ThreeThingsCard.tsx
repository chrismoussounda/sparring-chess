import { lessonById, pickLanguage, type ThreeLink } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { coachSettings } from '../coach/settings.js';
import { fetchThreeThings } from '../games/api.js';
import { motifName } from '../i18n/motifs.js';
import { THREE_MAX_WAIT_MS, threePolling } from '../play/three.js';
import { usePrefs } from '../prefs.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { button, card, eyebrow } from './ui.js';

/** The game's three costliest moments in plain words, each with something to practise. */
export function ThreeThingsCard({ gameId }: { gameId: string }) {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const lang = pickLanguage([i18n.language]);
  const tone = coachSettings(prefs, i18n.language).tone;
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setGaveUp(true), THREE_MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const query = useQuery({
    // The server keeps one text per language whatever the tone, so the tone is not part of the key.
    queryKey: ['three', gameId, lang],
    queryFn: () => fetchThreeThings(gameId, lang, tone),
    retry: false,
    refetchInterval: (q) => threePolling(q.state.data, q.state.error, gaveUp),
  });
  const ready = query.data?.status === 'ready' ? query.data : null;
  useSpeak(ready && sentences(ready.three.things.map((thing) => thing.text)), {
    channel: 'summary',
  });
  const polling = threePolling(query.data, query.error, gaveUp);
  if (!ready && !polling) return null;

  const linkLabel = (link: ThreeLink) =>
    link.kind === 'lesson'
      ? t('threeThings.lesson', { title: lessonById(link.id)?.title[lang] ?? link.id })
      : link.kind === 'puzzles'
        ? t('threeThings.puzzles', { theme: motifName(t, link.theme) })
        : t('threeThings.move');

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
              {link.kind === 'lesson' ? (
                <Link to="/learn/$id" params={{ id: link.id }} className={button}>
                  {linkLabel(link)}
                </Link>
              ) : link.kind === 'puzzles' ? (
                <Link to="/puzzles" search={{ theme: link.theme }} className={button}>
                  {linkLabel(link)}
                </Link>
              ) : (
                <Link
                  to="/games/$id"
                  params={{ id: ready.gameId }}
                  search={{ ply: link.ply }}
                  className={button}
                >
                  {linkLabel(link)}
                </Link>
              )}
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
