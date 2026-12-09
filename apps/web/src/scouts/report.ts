import type { ScoutReportItem } from '@sparring/shared';
import type { TFunction } from 'i18next';

const percent = (share: number) => Math.round(share * 100);

/** One prep-card line for a report fact, in the interface language. */
export function scoutItemText(
  t: TFunction,
  item: ScoutReportItem,
  name: string,
  san: (san: string) => string,
  language: string,
): string {
  const base = { name };
  switch (item.kind) {
    case 'first-move':
      return t('scout.items.firstMove', {
        ...base,
        san: `1.${san(item.san)}`,
        share: percent(item.share),
        score: percent(item.score),
      });
    case 'reply':
      return t(item.opening ? 'scout.items.replyNamed' : 'scout.items.reply', {
        ...base,
        against: `1.${san(item.against)}`,
        san: `1…${san(item.san)}`,
        share: percent(item.share),
        opening: item.opening,
      });
    case 'weak-opening':
    case 'strong-opening':
      return t(
        item.kind === 'weak-opening' ? 'scout.items.weakOpening' : 'scout.items.strongOpening',
        {
          ...base,
          opening: item.opening,
          with: t(`scout.with.${item.color}`),
          score: percent(item.score),
          games: item.games,
        },
      );
    case 'loses-in':
      return t(`scout.items.losesIn.${item.phase}`, { ...base, share: percent(item.share) });
    case 'blunders': {
      const perGame = Math.round(item.perGame * 10) / 10;
      return t('scout.items.blunders', {
        ...base,
        perGame: t('profile.perGameBlunders', {
          count: perGame,
          value: new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(perGame),
        }),
        count: item.games,
      });
    }
    case 'clock':
      return t('scout.items.clock', {
        ...base,
        opening: percent(item.phaseShare.opening),
        middlegame: percent(item.phaseShare.middlegame),
        endgame: percent(item.phaseShare.endgame),
      });
    case 'time-trouble':
      return t('scout.items.timeTrouble', { ...base, share: percent(item.share) });
    case 'timeouts':
      return t('scout.items.timeouts', { ...base, share: percent(item.share), count: item.count });
    case 'captures':
      return t(item.bias > 0 ? 'scout.items.capturesMore' : 'scout.items.capturesLess', base);
    case 'queens-off':
      return t('scout.items.queensOff', { ...base, share: percent(item.share) });
    case 'trades':
      return t(item.bias > 0 ? 'scout.items.tradesMore' : 'scout.items.tradesLess', base);
    case 'castling':
      return t(`scout.items.castling.${item.side}`, { ...base, share: percent(item.share) });
    case 'record':
      return t('scout.items.record', {
        ...base,
        wins: item.wins,
        draws: item.draws,
        losses: item.losses,
      });
  }
}
