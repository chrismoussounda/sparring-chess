import type { Side } from '@sparring/shared';
import type { PieceSymbol } from 'chess.js';
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

/** What the screen does for a spoken command; a command it cannot do now is left out. */
export type VoiceCommands = Partial<Record<'hint' | 'takeback' | 'flip' | 'resign', () => void>>;

export interface VoiceBoard {
  fen: string;
  /** The player's side, for "my" in spoken questions. */
  color: Side;
  /** False while the player cannot move (the opponent's turn, a finished step). */
  movable: boolean;
  dests: ReadonlyMap<string, readonly string[]>;
  onMove: (from: string, to: string, promotion?: PieceSymbol) => void;
  commands: VoiceCommands;
  /** A game, where hands-free listening starts on the player's turn. */
  handsFree: boolean;
}

// Boards in mount order. A board in a modal dialog takes the voice even while it cannot move:
// the page's board behind it must not get moves the player cannot see.
let boards: { id: number; board: VoiceBoard; modal: boolean }[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The board a spoken move goes to: a dialog's, else the newest one that can move, else the newest. */
export function activeVoiceBoard(): VoiceBoard | null {
  const modal = boards.findLast((entry) => entry.modal);
  if (modal) return modal.board;
  const movable = boards.findLast((entry) => entry.board.movable);
  return (movable ?? boards.at(-1))?.board ?? null;
}

let snapshot: VoiceBoard | null = null;
let inModal = false;
const getSnapshot = () => snapshot;
function update() {
  snapshot = activeVoiceBoard();
  inModal = boards.some((entry) => entry.modal);
  notify();
}

export function useActiveVoiceBoard(): VoiceBoard | null {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/** Whether the voice goes to a board in a modal dialog, which covers the page's action bar. */
export function useVoiceInModal(): boolean {
  return useSyncExternalStore(subscribe, () => inModal);
}

/**
 * Offers a board to voice moves, once it has let the player move: boards that only show a
 * position never get a microphone. A board in a modal dialog is offered at once.
 */
export function useVoiceBoard(board: VoiceBoard, element: RefObject<HTMLElement | null>) {
  const id = useRef(0);
  const [wasMovable, setWasMovable] = useState(board.movable);
  if (board.movable && !wasMovable) setWasMovable(true);
  const offered = board.movable || wasMovable;
  useEffect(() => {
    const modal = !!element.current?.closest('[aria-modal="true"]');
    if (!offered && !modal) return;
    const own = nextId++;
    id.current = own;
    boards.push({ id: own, board, modal });
    update();
    return () => {
      boards = boards.filter((entry) => entry.id !== own);
      id.current = 0;
      update();
    };
    // Registered once; the latest props are copied in below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offered]);
  useEffect(() => {
    const entry = boards.find((e) => e.id === id.current);
    if (!entry) return;
    entry.board = board;
    update();
  });
}
