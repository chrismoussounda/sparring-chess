import { formatClock } from '@sparring/shared';
import { useEffect, useRef, useState } from 'react';

interface Props {
  name: string;
  /** Remaining time for this side, computed for a given performance.now(). */
  timeAt: ((now: number) => number) | null;
  running: boolean;
  active: boolean;
  lowTimeMs: number;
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

export function PlayerBar({ name, timeAt, running, active, lowTimeMs, onLowTime }: Props) {
  const now = useNow(running);
  const time = timeAt?.(now);
  const low = time !== undefined && time < lowTimeMs;
  const wasLow = useRef(low);

  useEffect(() => {
    if (low && !wasLow.current && running) onLowTime?.();
    wasLow.current = low;
  }, [low, running, onLowTime]);

  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <span className={`truncate text-sm ${active ? 'font-semibold' : 'text-stone-500'}`}>
        {name}
      </span>
      {time !== undefined && (
        <span
          role="timer"
          className={`rounded px-2 py-0.5 tabular-nums text-lg tabular-nums ${
            running
              ? low
                ? 'bg-red-600 text-white'
                : 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
              : 'bg-stone-200 text-stone-600 dark:bg-stone-800 dark:text-stone-400'
          }`}
        >
          {formatClock(time)}
        </span>
      )}
    </div>
  );
}
