import { lessonById, pickLanguage, type ThreeLink } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { motifName } from '../i18n/motifs.js';
import { button } from './ui.js';

/** Where to practise a mistake: its lesson, puzzles of its idea, or the move in the review. */
export function LearnLink({ link, gameId }: { link: ThreeLink; gameId: string }) {
  const { t, i18n } = useTranslation();
  const lang = pickLanguage([i18n.language]);

  if (link.kind === 'lesson') {
    return (
      <Link to="/learn/$id" params={{ id: link.id }} className={button}>
        {t('threeThings.lesson', { title: lessonById(link.id)?.title[lang] ?? link.id })}
      </Link>
    );
  }
  if (link.kind === 'puzzles') {
    return (
      <Link to="/puzzles" search={{ theme: link.theme }} className={button}>
        {t('threeThings.puzzles', { theme: motifName(t, link.theme) })}
      </Link>
    );
  }
  return (
    <Link to="/games/$id" params={{ id: gameId }} search={{ ply: link.ply }} className={button}>
      {t('threeThings.move')}
    </Link>
  );
}
