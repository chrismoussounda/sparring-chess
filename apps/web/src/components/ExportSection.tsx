import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { saveFile } from '../download.js';
import { fetchExport, type ExportFormat } from '../players/api.js';
import { button, card, heading } from './ui.js';

const FORMATS: ExportFormat[] = ['pgn', 'json'];

export function ExportSection({ username }: { username: string }) {
  const { t } = useTranslation();
  const download = useMutation({
    mutationFn: async (format: ExportFormat) => {
      const day = new Date().toISOString().slice(0, 10);
      saveFile(await fetchExport(username, format), `sparring-${username}-${day}.${format}`);
    },
  });

  return (
    <section aria-labelledby="export-title" className={card}>
      <h2 id="export-title" className={heading}>
        {t('export.title')}
      </h2>
      <p className="text-sm text-muted">{t('export.text')}</p>
      <div className="grid grid-cols-2 gap-2">
        {FORMATS.map((format) => (
          <button
            key={format}
            type="button"
            className={button}
            disabled={download.isPending}
            onClick={() => download.mutate(format)}
          >
            {download.isPending && download.variables === format
              ? t('export.preparing')
              : t(`export.${format}`)}
          </button>
        ))}
      </div>
      {download.isError && (
        <p role="alert" className="text-sm text-danger">
          {t('export.failed')}
        </p>
      )}
    </section>
  );
}
