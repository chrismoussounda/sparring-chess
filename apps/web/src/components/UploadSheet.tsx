import { MAX_PGN_UPLOAD_BYTES, type Side } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from './Sheet.js';
import { ApiError, uploadGames } from '../players/api.js';
import { FilePicker } from './controls/FilePicker.js';
import { button, choice, field, primaryButton } from './ui.js';

const COLORS = ['auto', 'white', 'black'] as const;
type ColorChoice = (typeof COLORS)[number];

export function UploadSheet({ username, onClose }: { username: string; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [pgn, setPgn] = useState('');
  const [color, setColor] = useState<ColorChoice>('auto');
  const upload = useMutation({
    mutationFn: () => uploadGames(pgn, color === 'auto' ? undefined : (color as Side)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['player', username] });
      void queryClient.invalidateQueries({ queryKey: ['games', username] });
    },
  });
  const tooBig = new Blob([pgn]).size > MAX_PGN_UPLOAD_BYTES;

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setPgn(await file.text());
    upload.reset();
  };

  return (
    <Sheet title={t('upload.title')} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          upload.mutate();
        }}
      >
        <p className="text-sm text-muted">{t('upload.help')}</p>

        <div className="flex flex-col gap-1 text-sm">
          {t('upload.file')}
          <FilePicker
            label={t('upload.pick')}
            empty={t('upload.noFile')}
            accept=".pgn,application/x-chess-pgn,text/plain"
            onFile={(file) => void readFile(file)}
          />
        </div>

        <label className="flex flex-col gap-1 text-sm">
          {t('upload.pgn')}
          <textarea
            value={pgn}
            rows={6}
            spellCheck={false}
            className={`${field} text-xs`}
            onChange={(e) => {
              setPgn(e.target.value);
              upload.reset();
            }}
          />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm">{t('upload.color')}</legend>
          <div className="grid grid-cols-3 gap-2">
            {COLORS.map((value) => (
              <button
                key={value}
                type="button"
                className={choice}
                aria-pressed={color === value}
                onClick={() => setColor(value)}
              >
                {value === 'auto' ? t('upload.auto') : t(`colors.${value}`)}
              </button>
            ))}
          </div>
        </fieldset>

        <div aria-live="polite" className="text-sm">
          {upload.data && (
            <>
              <p>{t('upload.done', { ...upload.data })}</p>
              {upload.data.skipped > 0 && (
                <p className="text-muted">{t('upload.skipped', { count: upload.data.skipped })}</p>
              )}
            </>
          )}
          {(tooBig || upload.error) && (
            <p role="alert" className="text-danger">
              {tooBig
                ? t('upload.tooBig')
                : upload.error instanceof ApiError && upload.error.status === 413
                  ? t('upload.tooMany')
                  : t('upload.failed')}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={button} onClick={onClose}>
            {t('upload.close')}
          </button>
          <button
            type="submit"
            className={primaryButton}
            disabled={!pgn.trim() || tooBig || upload.isPending}
          >
            {upload.isPending ? t('upload.adding') : t('upload.submit')}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
