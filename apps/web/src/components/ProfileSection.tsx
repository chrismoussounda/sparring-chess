import { PHASES, type PlayerProfile, type Weakness } from '@sparring/shared';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { motifName } from '../i18n/motifs.js';

const WEAKNESSES_SHOWN = 5;
const OPENINGS_SHOWN = 5;

function describe(t: TFunction, weakness: Weakness): { title: string; detail: string } {
  const { kind, key, count } = weakness;
  switch (kind) {
    case 'missed':
    case 'allowed':
      return { title: motifName(t, key), detail: t(`profile.${kind}`, { count }) };
    case 'endgame':
      return { title: motifName(t, key), detail: t('profile.endgameDetail', { count }) };
    case 'family': {
      const [motif = '', phase = 'middlegame'] = key.split('|');
      return {
        title: t('profile.family', { motif: motifName(t, motif), phase: t(`phases.${phase}`) }),
        detail: t('profile.familyDetail', { count }),
      };
    }
    case 'opening': {
      const [color = 'white', ...name] = key.split('|');
      return {
        title: name.join('|'),
        detail: t('profile.openingDetail', { color: t(`colors.${color}`), count }),
      };
    }
    case 'time-trouble':
      return { title: t('profile.timeTrouble'), detail: t('profile.timeTroubleDetail', { count }) };
  }
}

const card = 'flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700';

export function ProfileSection({ profile }: { profile: PlayerProfile | null }) {
  const { t, i18n } = useTranslation();
  if (!profile || profile.results.games === 0) {
    return (
      <section className={card}>
        <h2 className="font-semibold">{t('profile.title')}</h2>
        <p className="text-sm text-stone-500">{t('profile.empty')}</p>
      </section>
    );
  }
  const { results, perGame, mistakesByPhase } = profile;
  const totalPhase = PHASES.reduce((sum, phase) => sum + mistakesByPhase[phase], 0);
  const oneDecimal = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const openings = [...profile.openings].sort((a, b) => b.games - a.games).slice(0, OPENINGS_SHOWN);

  return (
    <section aria-labelledby="profile-title" className={card}>
      <h2 id="profile-title" className="font-semibold">
        {t('profile.title')}
      </h2>
      <p className="text-sm">
        {t('profile.results', { ...results })}
        {profile.accuracy !== null &&
          ` · ${t('profile.accuracy', { value: Math.round(profile.accuracy) })}`}
      </p>
      <p className="text-sm text-stone-500">
        {t('profile.perGame', {
          mistakes: oneDecimal.format(perGame.mistakes),
          blunders: oneDecimal.format(perGame.blunders),
        })}
      </p>
      {profile.notes && profile.notes.won + profile.notes.lost > 0 && (
        <p className="text-sm text-stone-500">
          {t('profile.notes', {
            count: profile.notes.won + profile.notes.lost,
            won: profile.notes.won,
            lost: profile.notes.lost,
          })}
        </p>
      )}

      {profile.weaknesses.length > 0 && (
        <>
          <h3 className="mt-2 text-sm font-semibold">{t('profile.weaknesses')}</h3>
          <ol className="flex flex-col gap-2">
            {profile.weaknesses.slice(0, WEAKNESSES_SHOWN).map((weakness) => {
              const { title, detail } = describe(t, weakness);
              return (
                <li
                  key={`${weakness.kind}:${weakness.key}`}
                  className="flex items-center gap-3 rounded-md bg-stone-100 px-3 py-2 dark:bg-stone-900"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium first-letter:uppercase">{title}</p>
                    <p className="text-xs text-stone-500">{detail}</p>
                  </div>
                  <abbr
                    title={t('profile.costHelp')}
                    className="shrink-0 text-sm font-semibold text-red-600 no-underline dark:text-red-400"
                  >
                    {t('profile.cost', { cost: Math.round(weakness.cost) })}
                  </abbr>
                </li>
              );
            })}
          </ol>
        </>
      )}

      {totalPhase > 0 && (
        <>
          <h3 className="mt-2 text-sm font-semibold">{t('profile.phases')}</h3>
          <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
            {PHASES.map((phase) => (
              <div key={phase} className="contents">
                <dt className="first-letter:uppercase">{t(`phases.${phase}`)}</dt>
                <dd className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                  <div
                    className="h-full bg-orange-500"
                    style={{ width: `${(mistakesByPhase[phase] / totalPhase) * 100}%` }}
                  />
                </dd>
                <dd className="text-right tabular-nums">{mistakesByPhase[phase]}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      {openings.length > 0 && (
        <>
          <h3 className="mt-2 text-sm font-semibold">{t('profile.openings')}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {openings.map((opening) => (
              <li key={`${opening.color}|${opening.name}`} className="flex items-center gap-2">
                <span
                  aria-label={t(`colors.${opening.color}`)}
                  className={`size-3 shrink-0 rounded-full border border-stone-500 ${opening.color === 'white' ? 'bg-white' : 'bg-stone-900'}`}
                />
                <span className="min-w-0 flex-1 truncate">{opening.name}</span>
                <span className="shrink-0 text-xs text-stone-500">
                  {t('profile.openingScore', {
                    count: opening.games,
                    score: Math.round(opening.score * 100),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
