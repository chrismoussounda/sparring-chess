import type { RevengeTarget } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { primaryButton } from './ui.js';

export function RevengeLeft({ target, onJump }: { target: RevengeTarget; onJump: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2 rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700">
      <p>{t('revenge.left', { opponent: target.opponent })}</p>
      <p className="text-stone-500">{t('revenge.jumpHint')}</p>
      <button type="button" className={primaryButton} onClick={onJump}>
        {t('revenge.jump')}
      </button>
    </div>
  );
}
