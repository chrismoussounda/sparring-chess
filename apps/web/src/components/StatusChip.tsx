import type { MistakeStatus } from '@sparring/shared';
import { useTranslation } from 'react-i18next';

const STATUS_STYLE: Record<MistakeStatus, string> = {
  new: 'bg-stone-200 dark:bg-stone-800',
  repeated: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  improving: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  fixed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
};

export function StatusChip({ status, count }: { status: MistakeStatus; count?: number }) {
  const { t } = useTranslation();
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${STATUS_STYLE[status]}`}
    >
      {t(`weakness.status.${status}`)}
      {count !== undefined && <span className="ml-1 font-semibold tabular-nums">{count}</span>}
    </span>
  );
}
