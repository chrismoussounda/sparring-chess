import type { RepertoireColor } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { eyebrow } from '../components/ui.js';
import { fetchBook } from './api.js';

const MAX_OPENINGS = 8;
const SPLIT = ['you', 'opponent', 'end', 'stayed'] as const;

/** Where the player's games leave the repertoire, per opening; `size` refetches it after edits. */
export function BookPanel({ color, size }: { color: RepertoireColor; size: number }) {
  const { t, i18n } = useTranslation();
  const book = useQuery({ queryKey: ['book', size], queryFn: fetchBook, enabled: size > 0 });
  if (size === 0 || !book.data) return null;
  const openings = book.data.openings.filter((o) => o.color === color).slice(0, MAX_OPENINGS);

  return (
    <section
      aria-labelledby="book-games-title"
      className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4"
    >
      <h2 id="book-games-title" className={eyebrow}>
        {t('book.games.title')}
      </h2>
      {openings.length === 0 ? (
        <p className="text-sm text-muted">{t('book.games.none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {openings.map((opening) => (
            <li key={opening.name} className="flex flex-col text-sm">
              <span className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate font-medium">{opening.name}</span>
                <span className="text-xs text-muted">
                  {t('book.games.count', { count: opening.games })}
                </span>
              </span>
              <span>
                {opening.averageMove === null
                  ? t('book.games.allStayed')
                  : t('book.games.average', {
                      move: new Intl.NumberFormat(i18n.language).format(opening.averageMove),
                    })}
              </span>
              <span className="text-xs text-muted">
                {SPLIT.filter((kind) => opening[kind] > 0)
                  .map((kind) => t(`book.games.split.${kind}`, { count: opening[kind] }))
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
