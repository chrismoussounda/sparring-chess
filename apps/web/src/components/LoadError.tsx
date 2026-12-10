import { useTranslation } from 'react-i18next';
import { button } from './ui.js';

export function LoadError({
  text,
  onRetry,
  className = '',
}: {
  text: string;
  onRetry: () => unknown;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className={`flex flex-col items-start gap-2 text-sm ${className}`}>
      <p role="alert" className="text-danger">
        {text}
      </p>
      <button type="button" className={button} onClick={() => void onRetry()}>
        {t('common.retry')}
      </button>
    </div>
  );
}
