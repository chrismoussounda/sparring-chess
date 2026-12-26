import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { button } from './ui.js';

interface Props {
  ply: number;
  last: number;
  onNavigate: (ply: number) => void;
}

export function MoveNavigation({ ply, last, onNavigate }: Props) {
  const { t } = useTranslation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable ||
          e.target.closest('input, textarea, select, [role="dialog"]') !== null);
      if (typing) return;
      const targets: Record<string, number> = {
        ArrowLeft: ply - 1,
        ArrowRight: ply + 1,
        ArrowUp: 0,
        ArrowDown: last,
      };
      const target = targets[e.key];
      if (target === undefined) return;
      e.preventDefault();
      onNavigate(target);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ply, last, onNavigate]);

  const buttons = [
    {
      label: t('play.first'),
      icon: 'M11 17l-5-5 5-5M18 17l-5-5 5-5',
      target: 0,
      disabled: ply === 0,
    },
    { label: t('play.previous'), icon: 'M15 18l-6-6 6-6', target: ply - 1, disabled: ply === 0 },
    { label: t('play.next'), icon: 'M9 18l6-6-6-6', target: ply + 1, disabled: ply === last },
    {
      label: t('play.last'),
      icon: 'M13 17l5-5-5-5M6 17l5-5-5-5',
      target: last,
      disabled: ply === last,
    },
  ];

  return (
    <div className="grid grid-cols-4 gap-2" role="group" aria-label={t('play.navigation')}>
      {buttons.map(({ label, icon, target, disabled }) => (
        <button
          key={label}
          type="button"
          className={`${button} flex h-10 items-center justify-center px-0`}
          onClick={() => onNavigate(target)}
          disabled={disabled}
          aria-label={label}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden
            className="size-5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={icon} />
          </svg>
        </button>
      ))}
    </div>
  );
}
