import { squareColour, type VisionGameId } from '@sparring/shared';
import type { TFunction } from 'i18next';
import type { RoundResult, VisionRun } from './run.js';

export function visionPrompt(t: TFunction, run: VisionRun): string {
  const { round } = run;
  switch (round.kind) {
    case 'find':
      return t('vision.prompt.find', { square: round.square });
    case 'name':
      return t('vision.prompt.name');
    case 'colour':
      return t('vision.prompt.colour', { square: round.square });
    case 'route':
      return t('vision.prompt.route', { square: round.to, count: round.fewest });
    case 'capture':
      return t(`vision.prompt.capture.${round.piece}`, { count: round.fewest });
    case 'checks':
    case 'attacked':
      return t(`vision.prompt.${round.kind}`, {
        found: run.found.length,
        total: round.answers.length,
      });
  }
}

export function visionFeedback(t: TFunction, last: RoundResult): string {
  if (last.right) return t('vision.feedback.right');
  const { round } = last;
  switch (round.kind) {
    case 'find':
    case 'name':
      return t('vision.feedback.square', { square: round.square });
    case 'colour':
      return t(`vision.feedback.colour.${squareColour(round.square)}`, { square: round.square });
    case 'route':
    case 'capture':
      return t('vision.feedback.moves', { count: last.moves, fewest: round.fewest });
    case 'checks':
    case 'attacked':
      return t('vision.feedback.wrongPicks');
  }
}

export const visionTitle = (t: TFunction, game: VisionGameId) => t(`vision.games.${game}.title`);

/** The answers to pick from in name and colour rounds; none in the others. */
export function visionChoices(t: TFunction, run: VisionRun | null) {
  const round = run?.round;
  if (round?.kind === 'name')
    return round.choices.map((square) => ({ value: square, label: square }));
  if (round?.kind === 'colour')
    return (['light', 'dark'] as const).map((c) => ({ value: c, label: t(`vision.colour.${c}`) }));
  return [];
}
