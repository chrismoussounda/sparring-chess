import { squareColour, type VisionGameId, type VisionRound } from '@sparring/shared';
import type { TFunction } from 'i18next';
import type { RoundResult, VisionRun } from './run.js';

/** `san` writes a move in the player's language (French piece letters in French). */
type Writer = (san: string) => string;
const asIs: Writer = (san) => san;

export function visionPrompt(t: TFunction, run: VisionRun, san: Writer = asIs): string {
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
    case 'read':
      return t('vision.prompt.read', { move: san(round.san) });
    case 'write':
      return t('vision.prompt.write');
  }
}

export function visionFeedback(t: TFunction, last: RoundResult, san: Writer = asIs): string {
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
    case 'read':
    case 'write':
      return t('vision.feedback.move', { move: san(round.san) });
  }
}

export const visionTitle = (t: TFunction, game: VisionGameId) => t(`vision.games.${game}.title`);

/** The answers to pick from in name, colour and write rounds; none in the others. */
export function visionChoices(t: TFunction, run: VisionRun | null, san: Writer = asIs) {
  const round = run?.round;
  if (round?.kind === 'write')
    return round.choices.map((choice) => ({ value: choice, label: san(choice) }));
  if (round?.kind === 'name')
    return round.choices.map((square) => ({ value: square, label: square }));
  if (round?.kind === 'colour')
    return (['light', 'dark'] as const).map((c) => ({ value: c, label: t(`vision.colour.${c}`) }));
  return [];
}

/** What a finished round asked, short enough for the run log; position rounds have no short name. */
export function visionRoundLabel(round: VisionRound, san: Writer = asIs): string | null {
  switch (round.kind) {
    case 'find':
    case 'name':
    case 'colour':
      return round.square;
    case 'route':
      return `${round.from}–${round.to}`;
    case 'capture':
      return san(`${round.piece.toUpperCase()}${round.from}`);
    case 'read':
    case 'write':
      return san(round.san);
    default:
      return null;
  }
}
