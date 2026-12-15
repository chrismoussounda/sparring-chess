import { Fragment } from 'react';
import { sanLine } from '../games/explore.js';
import { useSan } from '../i18n/useSan.js';
import { numberedTokens } from '../openings/numbered.js';
import { MoveButton } from './MoveButton.js';

export function PreviewLine({ fen, sans }: { fen: string; sans: readonly string[] }) {
  const san = useSan();
  const moves = sanLine(fen, sans);
  const labels = numberedTokens(
    fen,
    moves.map((m) => san(m.san)),
  );
  return moves.map((move, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      <MoveButton move={move} label={labels[i]!} plain />
    </Fragment>
  ));
}
