import type { MistakeStatus } from '@sparring/shared';
import { useTranslation } from 'react-i18next';

const STATUS_STYLE: Record<MistakeStatus, string> = {
  new: 'bg-soft text-soft-ink',
  repeated: 'bg-danger/15 text-danger',
  improving: 'bg-warn text-warn-ink',
  fixed: 'bg-accent text-accent-ink',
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
