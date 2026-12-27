import { APP_VERSION } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { Sheet } from '../components/Sheet.js';
import { button, primaryButton } from '../components/ui.js';
import type { ReadyUpdate } from './desktopUpdate.js';
import { notesBetween, parseNotes } from './notes.js';
import { NotesList } from './NotesList.js';
import { useDesktopUpdate } from './useDesktopUpdate.js';

export function UpdateSheet({ update, onClose }: { update: ReadyUpdate; onClose: () => void }) {
  const { t } = useTranslation();
  const { install, installOnExit } = useDesktopUpdate();
  const busy = install.isPending || installOnExit.isPending;
  return (
    <Sheet
      title={t('whatsNew.updateTitle', { version: update.version })}
      onClose={busy ? undefined : onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => installOnExit.mutate(undefined, { onSuccess: onClose })}
          >
            {t('whatsNew.installOnExit')}
          </button>
          <button
            type="button"
            className={primaryButton}
            disabled={busy}
            onClick={() => install.mutate()}
          >
            {t(install.isPending ? 'whatsNew.installing' : 'whatsNew.install')}
          </button>
        </div>
      }
    >
      <NotesList notes={notesBetween(parseNotes(update.notes), APP_VERSION, update.version)} />
      <p className="text-sm text-muted">{t('whatsNew.installBody')}</p>
      {(install.isError || installOnExit.isError) && (
        <p role="alert" className="text-sm text-danger">
          {t('whatsNew.installFailed')}
        </p>
      )}
    </Sheet>
  );
}
