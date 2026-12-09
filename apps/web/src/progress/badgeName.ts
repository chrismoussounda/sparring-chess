import { badgeParts, SKILLS } from '@sparring/shared';
import type { TFunction } from 'i18next';

export const skillName = (t: TFunction, key: string) => {
  const unit = SKILLS.find((s) => s.key === key)?.unit;
  return unit ? t(`placement.units.${unit}`) : key;
};

export function badgeName(t: TFunction, key: string): string {
  const parts = badgeParts(key);
  switch (parts?.kind) {
    case 'skill':
      return skillName(t, parts.skill);
    case 'first-mate':
      return t('progress.badges.firstMate');
    case 'clean-game':
      return t('progress.badges.cleanGame');
    case 'win':
      return t('progress.badges.win', { rating: parts.value });
    case 'puzzle':
      return t('progress.badges.puzzle', { rating: parts.value });
    default:
      return key;
  }
}
