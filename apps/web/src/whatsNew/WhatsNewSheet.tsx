import { APP_VERSION } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { Sheet } from '../components/Sheet.js';
import { primaryButton } from '../components/ui.js';
import { notesBetween, type ReleaseNotes } from './notes.js';
import notes from './notes.json';
import { NotesList } from './NotesList.js';

const RELEASES_URL = 'https://github.com/chrismoussounda/sparring-chess/releases';

interface WhatsNewSheetProps {
  /** Every version so far when left out. */
  news?: readonly ReleaseNotes[];
  onClose: () => void;
}

export function WhatsNewSheet({
  news = notesBetween(notes, '0.0.0', APP_VERSION),
  onClose,
}: WhatsNewSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet
      title={t('whatsNew.title')}
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-muted underline underline-offset-4 hover:text-ink"
          >
            {t('whatsNew.releases')}
          </a>
          <button type="button" className={primaryButton} onClick={onClose}>
            {t('whatsNew.close')}
          </button>
        </div>
      }
    >
      <NotesList notes={news} />
    </Sheet>
  );
}
