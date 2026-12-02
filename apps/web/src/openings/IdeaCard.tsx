import { pickLanguage, type OpeningIdea } from '@sparring/shared';
import { useTranslation } from 'react-i18next';

export function IdeaCard({ idea }: { idea: OpeningIdea }) {
  const { t, i18n } = useTranslation();
  const text = idea.text[pickLanguage([i18n.language])];
  return (
    <section
      aria-label={t('openingIdea.title')}
      className="flex flex-col gap-1 rounded-md border border-sky-300 bg-sky-50 p-3 text-sm dark:border-sky-800 dark:bg-sky-950"
    >
      <h2 className="font-semibold">{text.title}</h2>
      {(['plan', 'structure', 'watch'] as const).map((part) => (
        <p key={part}>
          <span className="font-medium">{t(`openingIdea.${part}`)}</span> {text[part]}
        </p>
      ))}
    </section>
  );
}
