import type { BadgeView } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { badgeName } from './badgeName.js';

const SHOWN_MS = 6000;

export function NewBadges({ badges }: { badges: readonly BadgeView[] }) {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState<readonly BadgeView[] | null>(null);
  useEffect(() => {
    if (badges.length === 0) return;
    const timer = setTimeout(() => setHidden(badges), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [badges]);
  if (badges.length === 0 || hidden === badges) return null;
  return (
    <ul
      role="status"
      className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-4"
    >
      {badges.map((badge) => (
        <li
          key={badge.key}
          className="flex items-center gap-2 rounded-full bg-soft px-4 py-2 text-sm font-semibold text-soft-ink shadow-lg motion-safe:animate-badge-pop"
        >
          <span aria-hidden>🏅</span>
          {t('progress.badges.new', { name: badgeName(t, badge.key) })}
        </li>
      ))}
    </ul>
  );
}
