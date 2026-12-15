import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { card, eyebrow, heading, primaryButton, tapArea } from '../components/ui.js';
import { usePlayer } from './usePlayer.js';
import { useProfile } from './useProfile.js';
import { fixedText, weaknessCounts, weaknessTitle } from './weakness.js';

/** The costliest weakness, so Home says what to work on and where to train it. */
export function WeaknessCard({ username }: { username: string }) {
  const { t } = useTranslation();
  const player = usePlayer(username).data;
  const weakness = useProfile(username, player?.games.analysed).data?.profile?.weaknesses[0];
  if (!weakness) return null;
  return (
    <section aria-labelledby="main-weakness" className={`${card} gap-2 p-5`}>
      <div className="flex items-baseline gap-2">
        <span className={eyebrow}>{t('home.weakness.eyebrow')}</span>
        <Link
          to="/u/$handle"
          params={{ handle: username }}
          className={`${tapArea} ml-auto text-sm font-semibold text-accent hover:underline`}
        >
          {t('home.weakness.all')}
        </Link>
      </div>
      <div className="flex items-baseline gap-3">
        <h2
          id="main-weakness"
          className={`${heading} min-w-0 flex-1 text-xl break-words first-letter:uppercase`}
        >
          {weaknessTitle(t, weakness.kind, weakness.key)}
        </h2>
        <abbr
          title={t('profile.costHelp')}
          className="shrink-0 text-sm font-semibold text-danger no-underline"
        >
          {t('profile.cost', { cost: Math.round(weakness.cost) })}
        </abbr>
      </div>
      <p className="text-xs text-muted">
        {weaknessCounts(t, weakness)} · {fixedText(t, weakness)}
      </p>
      <Link
        to="/puzzles"
        search={{ kind: weakness.kind, key: weakness.key }}
        className={`${primaryButton} text-center`}
      >
        {t('home.weakness.train')}
      </Link>
    </section>
  );
}
