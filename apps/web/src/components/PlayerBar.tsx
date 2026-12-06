import { formatClock } from '@sparring/shared';
import { useEffect, useRef, useState } from 'react';
import type { MaterialPiece, SideMaterial } from '../game/material.js';

// U+FE0E keeps phones from drawing the pawn as an emoji.
const GLYPHS: Record<MaterialPiece, string> = {
  q: '\u265B\uFE0E',
  r: '\u265C\uFE0E',
  b: '\u265D\uFE0E',
  n: '\u265E\uFE0E',
  p: '\u265F\uFE0E',
};

interface Props {
  name: string;
  /** Remaining time for this side, computed for a given performance.now(). */
  timeAt: ((now: number) => number) | null;
  running: boolean;
  active: boolean;
  lowTimeMs: number;
  material?: SideMaterial;
  /** Called once each time the running clock drops under `lowTimeMs`. */
  onLowTime?: () => void;
}

function useNow(enabled: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(performance.now());
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [enabled]);
  return now;
}

export function PlayerBar({
  name,
  timeAt,
  running,
  active,
  lowTimeMs,
  material,
  onLowTime,
}: Props) {
  const now = useNow(running);
  const time = timeAt?.(now);
  const low = time !== undefined && time < lowTimeMs;
  const wasLow = useRef(low);

  useEffect(() => {
    if (low && !wasLow.current && running) onLowTime?.();
    wasLow.current = low;
  }, [low, running, onLowTime]);

  return (
    <div className="flex h-9 items-center gap-2">
      <span className={`truncate text-sm font-semibold ${active ? 'text-ink' : 'text-muted'}`}>
        {name}
      </span>
      {material && material.extra.length > 0 && (
        <span className="flex min-w-0 items-baseline truncate text-sm leading-none text-muted">
          <span aria-hidden className="text-lg tracking-[-0.1em]">
            {material.extra.map((p) => GLYPHS[p]).join('')}
          </span>
          {material.lead > 0 && (
            <span className="ml-1.5 text-xs font-semibold tabular-nums">+{material.lead}</span>
          )}
        </span>
      )}
      {time !== undefined && (
        <span
          role="timer"
          className={`ml-auto rounded-lg border px-2 py-0.5 text-base font-semibold tabular-nums ${
            running
              ? low
                ? 'border-danger bg-danger text-white'
                : 'border-accent bg-accent text-accent-ink'
              : 'border-line bg-surface text-muted'
          }`}
        >
          {formatClock(time)}
        </span>
      )}
    </div>
  );
}
