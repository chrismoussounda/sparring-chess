import type { Side } from '@sparring/shared';
import type { ReactNode } from 'react';
import { Board } from './board/Board.js';
import { BoardPanes } from './BoardLayout.js';
import { Bone } from './Skeleton.js';
import { card } from './ui.js';

const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const NO_DESTS = new Map<string, string[]>();
const ignore = () => undefined;

/**
 * Stands in for a board screen's panes while it loads: the board itself, empty, at its final size,
 * and the panel's lines. Put it in a `BoardScreen`, as the loaded screen is.
 */
export function BoardSkeleton({
  label,
  orientation = 'white',
  fit,
  panel,
}: {
  label: string;
  orientation?: Side;
  fit?: boolean;
  /** What the loaded panel starts with, when it is known before the data. */
  panel?: ReactNode;
}) {
  return (
    <BoardPanes
      fit={fit}
      barLabel={label}
      // The phone bar shows only with content; the loaded screen has one.
      bar={
        <span aria-hidden className="h-12 flex-1">
          &nbsp;
        </span>
      }
      board={
        <Board
          fen={EMPTY_FEN}
          orientation={orientation}
          turn={orientation}
          still
          dests={NO_DESTS}
          check={false}
          onMove={ignore}
        />
      }
    >
      {panel}
      <div role="status" aria-label={label} className="flex flex-col gap-3">
        <section className={card}>
          <Bone className="h-5 w-1/3" />
          <Bone className="h-4 w-5/6" />
        </section>
        <section className={card}>
          <Bone className="h-4 w-2/3" />
          <Bone className="h-4 w-1/2" />
          <Bone className="h-4 w-3/5" />
        </section>
      </div>
    </BoardPanes>
  );
}
