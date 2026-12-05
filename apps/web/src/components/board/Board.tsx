import type { Side } from '@sparring/shared';
import type { PieceSymbol } from 'chess.js';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Dests, Key } from 'chessground/types';
import { useEffect, useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { usePrefs } from '../../prefs.js';
import { ANIMATION_SPEEDS, animationSpeed, coordinates } from '../../boardOptions.js';
import { boardBackground, boardTheme, pieceCss, pieceSet } from '../../themes.js';
import type { Blindfold } from '../../voice/blindfold.js';
import { useVoiceBoard, type VoiceCommands } from '../../voice/voiceBoard.js';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';

export interface BoardProps {
  fen: string;
  orientation: Side;
  turn: Side;
  /** Side allowed to move pieces; undefined locks the board. */
  movable?: Side | 'both';
  dests: Map<string, string[]>;
  lastMove?: readonly [string, string];
  check: boolean;
  shapes?: DrawShape[];
  /** `promotion` comes with a spoken move that names the piece. */
  onMove: (from: string, to: string, promotion?: PieceSymbol) => void;
  /** Called with each tapped square, for steps that ask the player to point at squares. */
  onSelect?: (square: string) => void;
  voiceCommands?: VoiceCommands;
  handsFree?: boolean;
  /** The player's side when it is not the one at the bottom (a flipped game board). */
  player?: Side;
  blindfold?: Blindfold;
}

const NO_COMMANDS: VoiceCommands = {};

export function Board({
  fen,
  orientation,
  turn,
  movable,
  dests,
  lastMove,
  check,
  shapes = [],
  onMove,
  onSelect,
  voiceCommands = NO_COMMANDS,
  handsFree = false,
  player,
  blindfold = 'off',
}: BoardProps) {
  const { t } = useTranslation();
  const element = useRef<HTMLDivElement>(null);
  const api = useRef<Api>(null);
  const onMoveRef = useRef(onMove);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    onMoveRef.current = onMove;
    onSelectRef.current = onSelect;
  });

  const prefs = usePrefs();
  const coords = coordinates(prefs.coordinates);
  const duration = ANIMATION_SPEEDS[animationSpeed(prefs.animation)];
  const config: Config = {
    fen,
    coordinates: coords !== 'off',
    animation: { enabled: duration > 0, duration },
    orientation,
    turnColor: turn,
    check: check ? turn : false,
    lastMove: lastMove ? ([...lastMove] as Key[]) : undefined,
    movable: {
      free: false,
      color: movable,
      dests: (movable ? dests : new Map()) as Dests,
      showDests: prefs.moveDots,
    },
    drawable: { autoShapes: shapes },
  };

  useEffect(() => {
    if (!element.current) return;
    const cg = Chessground(element.current, {
      ...config,
      highlight: { lastMove: true, check: true },
      premovable: { enabled: false },
      events: { select: (square) => onSelectRef.current?.(square) },
      movable: {
        ...config.movable,
        events: { after: (from, to) => onMoveRef.current(from, to) },
      },
    });
    api.current = cg;
    // Chessground moves pieces on resize by itself but leaves arrows where they were. A full
    // redrawAll here would rebuild the board under a frame already scheduled for the old one.
    const observer = new ResizeObserver(() => cg.state.dom.redraw());
    observer.observe(element.current);
    return () => {
      observer.disconnect();
      cg.destroy();
      api.current = null;
    };
    // Created once; later prop changes go through api.set below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.current?.set(config);
  });

  const drawnCoords = useRef(coords);
  useEffect(() => {
    if (drawnCoords.current === coords) return;
    drawnCoords.current = coords;
    // Chessground draws the coordinates only when it builds the board.
    api.current?.redrawAll();
  }, [coords]);

  useVoiceBoard(
    {
      fen,
      color: player ?? (movable === 'both' ? turn : orientation),
      movable: movable === 'both' || movable === turn,
      dests,
      onMove: (from, to, promotion) => onMoveRef.current(from, to, promotion),
      commands: voiceCommands,
      handsFree,
    },
    element,
  );

  const pieces = pieceSet(prefs.pieceSet);
  return (
    <div
      className={`board-skin w-full ${coords === 'outside' ? 'coords-outside' : ''}`}
      style={{ '--board-bg': boardBackground(boardTheme(prefs.boardTheme)) } as CSSProperties}
    >
      <style>{pieceCss(pieces)}</style>
      {/* Not on the board element: chessground keeps its own classes there. */}
      <div className={`relative ${blindfold === 'pieces' ? 'blindfold-pieces' : ''}`}>
        <div ref={element} inert={blindfold === 'board'} className="aspect-square w-full" />
        {blindfold === 'board' && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black-side p-6 text-center text-white-side">
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="size-10 text-draw-side"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 12s4-7 10-7c2 0 3.8.8 5.3 1.8M22 12s-4 7-10 7c-2 0-3.8-.8-5.3-1.8M3 3l18 18" />
            </svg>
            <p className="text-lg font-semibold">{t('voice.blind.cover')}</p>
            <p className="max-w-xs text-sm text-white-side/80">{t('voice.blind.coverText')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
