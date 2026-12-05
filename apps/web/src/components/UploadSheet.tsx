import { MAX_PGN_UPLOAD_BYTES, type Side } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer } from 'vaul';
import { ApiError, uploadGames } from '../players/api.js';
import { FilePicker } from './controls/FilePicker.js';
import { button, choice, primaryButton } from './ui.js';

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
    <Drawer.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[96dvh] w-full max-w-md flex-col rounded-t-xl bg-stone-50 outline-none dark:bg-stone-900">
          <Drawer.Handle className="mt-3 mb-1 !bg-stone-300 dark:!bg-stone-700" />
          <form
            className="flex flex-col gap-4 overflow-y-auto p-5 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              upload.mutate();
            }}
          >
            <Drawer.Title className="text-xl font-bold">{t('upload.title')}</Drawer.Title>
            <Drawer.Description className="text-sm text-stone-500">
              {t('upload.help')}
            </Drawer.Description>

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
                className="rounded-md border border-stone-300 bg-transparent p-2 tabular-nums text-xs dark:border-stone-700"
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
                    <p className="text-stone-500">
                      {t('upload.skipped', { count: upload.data.skipped })}
                    </p>
                  )}
                </>
              )}
              {(tooBig || upload.error) && (
                <p role="alert" className="text-red-600 dark:text-red-400">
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
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
