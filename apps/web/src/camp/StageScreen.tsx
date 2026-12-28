import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadError } from '../components/LoadError.js';
import { PageHeader } from '../components/PageHeader.js';
import { Spinner } from '../components/Spinner.js';
import { button } from '../components/ui.js';

export function BackToCamp({ className = button }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <Link to="/camp" search={{}} className={`${className} text-center`}>
      {t('drill.program.back')}
    </Link>
  );
}

export function StageScreen({
  title,
  loading,
  failed,
  empty,
  onRetry,
}: {
  title: string;
  loading: string | null;
  failed: string | null;
  empty: ReactNode;
  onRetry: () => void;
}) {
  return (
    <main className="flex flex-col items-start gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={title} />
      {loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <Spinner /> {loading}
        </p>
      ) : failed ? (
        <LoadError text={failed} onRetry={onRetry} />
      ) : (
        <p className="text-sm">{empty}</p>
      )}
      <BackToCamp />
    </main>
  );
}
