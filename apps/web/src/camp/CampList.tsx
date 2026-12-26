import { openingById, type SavedCampView } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { button, card, heading } from '../components/ui.js';

/** The player's camps, in progress or finished, the last played first. */
export function CampList({
  camps,
  onResume,
  onDrop,
}: {
  camps: readonly SavedCampView[];
  onResume: (camp: SavedCampView) => void;
  onDrop: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <section className={`${card} p-5`} aria-labelledby="saved-camps">
      <h2 id="saved-camps" className={`${heading} text-sm`}>
        {t('camp.saved.title')}
      </h2>
      <ul className="flex flex-col gap-3">
        {camps.map((camp) => {
          const opening = camp.opening ? openingById(camp.opening) : undefined;
          const name = opening
            ? `${opening.eco} · ${t(`openings.${opening.id}`)}`
            : t('camp.setup.free');
          return (
            <li
              key={camp.id}
              className="flex flex-col gap-2 border-t border-line pt-3 first:border-t-0 first:pt-0"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium break-words">{name}</p>
                <p className="text-xs text-muted">
                  {[
                    t(`camp.setup.colors.${camp.color}`),
                    `${t(`camp.saved.opponents.${camp.personality}`)} ${camp.elo}`,
                    t('camp.saved.moves', { count: camp.judged.length }),
                    ...(camp.over ? [t('camp.saved.over')] : []),
                    t('camp.saved.lastPlayed', {
                      date: new Date(camp.updatedAt).toLocaleDateString(i18n.language, {
                        dateStyle: 'medium',
                      }),
                    }),
                  ].join(' · ')}
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" className={button} onClick={() => onResume(camp)}>
                  {t(camp.over ? 'camp.saved.view' : 'camp.saved.resume')}
                </button>
                <button
                  type="button"
                  className={button}
                  aria-label={t('camp.saved.dropLabel', { name })}
                  onClick={() => onDrop(camp.id)}
                >
                  {t('camp.saved.drop')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
