import { pickLanguage } from '@sparring/shared';
import { Fragment, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { quotedMoves } from '../games/quotedMoves.js';
import { MoveButton } from './MoveButton.js';

/** What the coach says, each move it quotes showing its position on the board. */
export function CoachText({ text, fens }: { text: string; fens: readonly string[] }) {
  const { i18n } = useTranslation();
  const lang = pickLanguage([i18n.language]);
  const key = fens.join('|');
  const parts = useMemo(
    () => quotedMoves(text, key ? key.split('|') : [], lang),
    [text, key, lang],
  );
  return parts.map((part, i) => (
    <Fragment key={i}>
      {typeof part === 'string' ? part : <MoveButton move={part.move} label={part.label} />}
    </Fragment>
  ));
}
