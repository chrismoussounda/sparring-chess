import type { PlayedMove, Side } from '@sparring/shared';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PreviewBoard } from '../components/PreviewBoard.js';

export interface Shown {
  id: string;
  move: PlayedMove;
  rect: DOMRect;
  touch: boolean;
}

export interface MovePreview {
  shown: Shown | null;
  show: (shown: Shown) => void;
  hide: (id?: string) => void;
}

/** One small board shared by every quoted move of a panel. */
export function useMovePreview(orientation: Side): { preview: MovePreview; board: ReactNode } {
  const [shown, setShown] = useState<Shown | null>(null);
  const hide = useCallback(
    (id?: string) =>
      setShown((current) => (id === undefined || current?.id === id ? null : current)),
    [],
  );
  useEffect(() => {
    if (!shown) return;
    const close = () => setShown(null);
    window.addEventListener('scroll', close, { passive: true, capture: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [shown]);

  const board = shown
    ? createPortal(<PreviewBoard shown={shown} orientation={orientation} />, document.body)
    : null;
  return { preview: { shown, show: setShown, hide }, board };
}
