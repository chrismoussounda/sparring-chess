import type { Side } from '@sparring/shared';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

const PIECES = [
  { code: 'q', role: 'queen' },
  { code: 'r', role: 'rook' },
  { code: 'b', role: 'bishop' },
  { code: 'n', role: 'knight' },
] as const;

export type PromotionPiece = (typeof PIECES)[number]['code'];

interface Props {
  color: Side;
  onPick: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

function PieceIcon({ color, role }: { color: Side; role: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // chessground piece sets are styled on a <piece> tag, which React doesn't render.
    const piece = document.createElement('piece');
    piece.className = `${color} ${role}`;
    Object.assign(piece.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
    ref.current?.replaceChildren(piece);
  }, [color, role]);
  return <span ref={ref} aria-hidden="true" />;
}

export function PromotionDialog({ color, onPick, onCancel }: Props) {
  const { t } = useTranslation();
  return (
    <div
      className="absolute inset-0 z-10 flex items-center justify-center bg-black/50"
      onClick={onCancel}
      role="presentation"
    >
      <div
        role="dialog"
        aria-label={t('play.promoteTo')}
        className="cg-wrap flex gap-2 rounded-lg bg-stone-100 p-2 shadow-lg dark:bg-stone-800"
        onClick={(e) => e.stopPropagation()}
      >
        {PIECES.map(({ code, role }) => (
          <button
            key={code}
            type="button"
            onClick={() => onPick(code)}
            aria-label={t(`pieces.${role}`)}
            className="relative size-16 rounded-md hover:bg-stone-300 dark:hover:bg-stone-600"
          >
            <PieceIcon color={color} role={role} />
          </button>
        ))}
      </div>
    </div>
  );
}
