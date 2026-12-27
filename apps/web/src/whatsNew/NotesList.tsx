import { pickLanguage } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { eyebrow } from '../components/ui.js';
import { frenchSpaces } from '../i18n/frenchSpaces.js';
import type { ReleaseNotes } from './notes.js';

export function NotesList({ notes }: { notes: readonly ReleaseNotes[] }) {
  const { t, i18n } = useTranslation();
  const language = pickLanguage([i18n.language]);
  return notes.map((release) => {
    const lines = release[language];
    return (
      <section key={release.version} className="flex flex-col gap-2">
        <h3 className={eyebrow}>{t('home.version', { version: release.version })}</h3>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm marker:text-muted">
          {lines.map((line) => (
            <li key={line}>{language === 'fr' ? frenchSpaces(line) : line}</li>
          ))}
        </ul>
      </section>
    );
  });
}
