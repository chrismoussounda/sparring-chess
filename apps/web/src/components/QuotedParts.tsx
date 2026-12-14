import type { PlayedMove } from '@sparring/shared';
import { Fragment } from 'react';
import { lineText, type ExplanationPart, type QuotedLine } from '../games/explain.js';
import { sanLine } from '../games/explore.js';
import { useSan } from '../i18n/useSan.js';
import { MoveButton } from './MoveButton.js';

/** Text with its quoted lines as moves the board previews on hover, played from `startFen`. */
export function QuotedParts({
  parts,
  startFen,
  describedBy,
  shown,
  onPlay,
}: {
  parts: readonly ExplanationPart[];
  startFen: string;
  describedBy?: string;
  /** How many moves of the quote's line the board shows, to mark the last one. */
  shown: (part: QuotedLine, moves: PlayedMove[]) => number | null;
  /** Without a handler for a move, it only previews. */
  onPlay: (part: QuotedLine, moves: PlayedMove[], index: number) => (() => void) | undefined;
}) {
  const san = useSan();
  // Punctuation right after a line stays on the line's last move instead of wrapping alone.
  const glue = (p: number) => {
    const next = parts[p + 1];
    return typeof next === 'string' ? (/^[^\s]+/.exec(next)?.[0] ?? '') : '';
  };
  return parts.map((part, p) => {
    if (typeof part === 'string') {
      return <Fragment key={p}>{p > 0 ? part.slice(glue(p - 1).length) : part}</Fragment>;
    }
    const moves = sanLine(startFen, part.moves);
    const active = shown(part, moves);
    const quoted = moves.slice(part.from, part.to);
    return (
      <Fragment key={p}>
        {quoted.map((move, i) => {
          const index = part.from + i;
          const button = (
            <MoveButton
              move={move}
              label={lineText([move.san], part.firstPly + index, san, i === 0)}
              active={active === index + 1}
              describedBy={describedBy}
              onPlay={onPlay(part, moves, index + 1)}
            />
          );
          const tail = i === quoted.length - 1 ? glue(p) : '';
          return (
            <Fragment key={index}>
              {i > 0 && ' '}
              {tail ? (
                <span className="whitespace-nowrap">
                  {button}
                  {tail}
                </span>
              ) : (
                button
              )}
            </Fragment>
          );
        })}
      </Fragment>
    );
  });
}
