import type { Side } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { Board } from './board/Board.js';
import type { Shown } from './useMovePreview.js';

const SIZE = 176;
const GAP = 6;
const MARGIN = 8;

export function PreviewBoard({ shown, orientation }: { shown: Shown; orientation: Side }) {
  const { t } = useTranslation();
  const { rect, move } = shown;
  const width = document.documentElement.clientWidth;
  const left = Math.min(
    Math.max(rect.left + rect.width / 2 - SIZE / 2, MARGIN),
    width - SIZE - MARGIN,
  );
  const above = rect.top > SIZE + GAP + 40;
  const style = above
    ? { left, bottom: window.innerHeight - rect.top + GAP }
    : { left, top: rect.bottom + GAP };
  const turn: Side = move.fenAfter.split(' ')[1] === 'w' ? 'white' : 'black';
  return (
    <div
      aria-hidden="true"
      style={{ ...style, width: SIZE }}
      className="pointer-events-none fixed z-50 flex flex-col gap-1 rounded-md border border-stone-300 bg-stone-50 p-1 shadow-lg dark:border-stone-700 dark:bg-stone-900"
    >
      <Board
        fen={move.fenAfter}
        orientation={orientation}
        turn={turn}
        dests={new Map()}
        check={false}
        lastMove={[move.from, move.to]}
        onMove={() => {}}
      />
      {shown.touch && (
        <p className="px-1 text-center text-xs text-stone-600 dark:text-stone-300">
          {t('review.preview.tapAgain')}
        </p>
      )}
    </div>
  );
}
