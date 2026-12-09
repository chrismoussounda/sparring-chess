import type { PlanItemView } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { motifName } from '../i18n/motifs.js';
import { useIsNewPlayer } from '../players/usePlayer.js';

function BuildText() {
  const { t } = useTranslation();
  return useIsNewPlayer() ? t('plan.items.firstOpenings') : t('plan.items.build');
}

export function StepText({ item }: { item: PlanItemView }) {
  const { t, i18n } = useTranslation();
  switch (item.kind) {
    case 'build-repertoire':
      return <BuildText />;
    case 'drill':
      return t('plan.items.drill', {
        color: t(`repertoire.colors.${item.color}`),
        count: item.target,
      });
    case 'puzzles':
      return t('plan.items.puzzles', { count: item.target });
    case 'endgames':
      return t('plan.items.endgames', { count: item.target });
    case 'lesson':
      return t('plan.items.lesson', {
        title: item.title[i18n.language.startsWith('fr') ? 'fr' : 'en'],
      });
    case 'vision':
      return t('plan.items.vision', { game: t(`vision.games.${item.game}.title`) });
    case 'game':
      return item.revenge
        ? t('plan.items.revenge')
        : item.adaptive
          ? t('plan.items.gameAdaptive')
          : item.theme
            ? t('plan.items.gameTheme', { theme: motifName(t, item.theme) })
            : t('plan.items.game');
    case 'review':
      return t('plan.items.review', {
        opponent: item.opponent,
        date: new Date(item.playedAt).toLocaleDateString(i18n.language, {
          day: 'numeric',
          month: 'short',
        }),
      });
  }
}
