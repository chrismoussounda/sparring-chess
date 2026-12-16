import { whyIllegal, type IllegalMove, type Side } from '@sparring/shared';
import { Chess, type PieceSymbol } from 'chess.js';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Dests, Key } from 'chessground/types';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { clearPreview, usePreviewedMove } from '../../game/movePreview.js';
import { usePrefs } from '../../prefs.js';
import { ANIMATION_SPEEDS, animationSpeed, coordinates } from '../../boardOptions.js';
import { boardBackground, boardTheme, pieceCss, pieceSet } from '../../themes.js';
import type { Blindfold } from '../../voice/blindfold.js';
import { useVoiceBoard, type VoiceCommands } from '../../voice/voiceBoard.js';
import { premoveDests } from './premove.js';
import { refusedMove } from './refused.js';
import { arrow, candidateBrushes, circle } from './shapes.js';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';

export interface BoardProps {
  fen: string;
  orientation: Side;
  turn: Side;
  /** Side allowed to move pieces; undefined locks the board. */
  movable?: Side | 'both';
  /** Side that may prepare its next move while the other one thinks. */
  premove?: Side;
  /** Keeps showing `fen` while the player points at a quoted move. */
  still?: boolean;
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
const NOTE_MS = 6000;

interface Refusal extends IllegalMove {
  fen: string;
  to: string;
}

export function Board({
  fen,
  orientation,
  turn,
  movable,
  premove,
  still = false,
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
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const shown = refusal?.fen === fen ? refusal : null;
  const latest = useRef({ fen, turn, movable, dests });

  useEffect(() => {
    onMoveRef.current = onMove;
    onSelectRef.current = onSelect;
    latest.current = { fen, turn, movable, dests };
  });

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setRefusal(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  const previewed = usePreviewedMove();
  const preview = blindfold === 'off' && !still ? previewed?.move : undefined;
  useEffect(() => clearPreview, [fen]);

  const premoves = useMemo(
    () => (premove ? premoveDests(fen, premove) : new Map<string, string[]>()),
    [fen, premove],
  );

  const prefs = usePrefs();
  const coords = coordinates(prefs.coordinates);
  const duration = ANIMATION_SPEEDS[animationSpeed(prefs.animation)];
  const config: Config = {
    fen: preview?.fenAfter ?? fen,
    coordinates: coords !== 'off',
    animation: { enabled: duration > 0, duration },
    orientation,
    turnColor: turn,
    check: check && !preview ? turn : false,
    lastMove: preview
      ? ([preview.from, preview.to] as Key[])
      : lastMove
        ? ([...lastMove] as Key[])
        : undefined,
    movable: {
      free: false,
      color: preview ? undefined : (movable ?? premove),
      dests: (movable && !preview ? dests : new Map()) as Dests,
      showDests: prefs.moveDots,
    },
    premovable: { enabled: !!premove && !preview, customDests: premoves as Dests },
    drawable: {
      brushes: candidateBrushes,
      autoShapes: preview
        ? [arrow(preview.from + preview.to, 'paleBlue')]
        : shown?.by
          ? [...shapes, circle(shown.by, 'red')]
          : shapes,
    },
  };

  useEffect(() => {
    if (!element.current) return;
    const cg = Chessground(element.current, {
      ...config,
      highlight: { lastMove: true, check: true },
      events: { select: (square) => onSelectRef.current?.(square) },
      movable: {
        ...config.movable,
        events: { after: (from, to) => onMoveRef.current(from, to) },
      },
    });
    api.current = cg;
    const keyAt = (e: PointerEvent) => cg.getKeyAtDomPos([e.clientX, e.clientY]) ?? null;
    let press: { down: string | null; selected: string | null } | null = null;
    const onDown = (e: PointerEvent) => {
      press = { down: keyAt(e), selected: cg.state.selected ?? null };
    };
    const onUp = (e: PointerEvent) => {
      if (!press) return;
      const { fen, turn, movable, dests } = latest.current;
      const squares = { ...press, up: keyAt(e) };
      press = null;
      if (movable !== 'both' && movable !== turn) return;
      const movableAt = (square: string) => cg.state.pieces.get(square as Key)?.color === turn;
      const tried = refusedMove(squares, dests, movableAt);
      const why = tried && whyIllegal(fen, tried[0], tried[1]);
      if (why) setRefusal({ ...why, fen, to: tried[1] });
    };
    const board = element.current;
    board.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointerup', onUp, true);
    // Chessground moves pieces on resize by itself but leaves arrows where they were. A full
    // redrawAll here would rebuild the board under a frame already scheduled for the old one.
    const observer = new ResizeObserver(() => cg.state.dom.redraw());
    observer.observe(element.current);
    return () => {
      board.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointerup', onUp, true);
      observer.disconnect();
      cg.destroy();
      api.current = null;
    };
    // Created once; later prop changes go through api.set below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const premovedOn = useRef<string | null>(null);
  useEffect(() => {
    const cg = api.current;
    if (!cg) return;
    cg.set(config);
    if (preview) return;
    if (premove) {
      premovedOn.current = fen;
      return;
    }
    // A takeback or a refused move also gives the turn back, and must not set the premove off.
    if (movable === turn && premovedOn.current && follows(premovedOn.current, fen))
      cg.playPremove();
    else cg.cancelPremove();
    premovedOn.current = null;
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
      <div
        className={`relative ${preview ? 'rounded-sm ring-3 ring-accent' : ''} ${blindfold === 'pieces' ? 'blindfold-pieces' : ''}`}
      >
        <div ref={element} inert={blindfold === 'board'} className="aspect-square w-full" />
        {shown && (
          <p
            role="status"
            className={`pointer-events-none absolute inset-x-2 z-20 rounded-lg border border-line bg-surface/95 px-3 py-2 text-sm text-ink shadow-md ${
              lowerHalf(shown.to, orientation) ? 'top-2' : 'bottom-2'
            }`}
          >
            {shown.reason === 'piece-move'
              ? t(`illegal.piece-move.${shown.piece}`)
              : t(`illegal.${shown.reason}`, { square: shown.by })}
          </p>
        )}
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

/** Whether one move leads from `before` to `after`. */
const follows = (before: string, after: string) =>
  new Chess(before).moves({ verbose: true }).some((move) => move.after === after);

/** Whether `square` is drawn in the bottom half of the board, where the note would cover it. */
const lowerHalf = (square: string, orientation: Side) =>
  orientation === 'white' ? Number(square[1]) <= 4 : Number(square[1]) >= 5;
