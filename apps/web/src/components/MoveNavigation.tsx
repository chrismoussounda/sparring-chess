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
    { label: t('play.first'), icon: '⏮', target: 0, disabled: ply === 0 },
    { label: t('play.previous'), icon: '◀', target: ply - 1, disabled: ply === 0 },
    { label: t('play.next'), icon: '▶', target: ply + 1, disabled: ply === last },
    { label: t('play.last'), icon: '⏭', target: last, disabled: ply === last },
  ];

  return (
    <div className="grid grid-cols-4 gap-2" role="group" aria-label={t('play.navigation')}>
      {buttons.map(({ label, icon, target, disabled }) => (
        <button
          key={label}
          type="button"
          className={button}
          onClick={() => onNavigate(target)}
          disabled={disabled}
          aria-label={label}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}
