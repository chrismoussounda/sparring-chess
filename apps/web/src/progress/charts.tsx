import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { nearest, niceTicks } from './scale.js';

export interface ChartPoint {
  x: number;
  y: number;
  tip: string;
}

const HEIGHT = 168;
const PAD = { top: 10, bottom: 22, left: 40 };
const END_LABEL = 44;

function useWidth<T extends Element>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

interface LineChartProps {
  label: string;
  /** Sorted by x. */
  line: ChartPoint[];
  dots?: ChartPoint[];
  /** A value the y axis always reaches, such as 0. */
  yFloor?: number;
  format: (y: number) => string;
  formatX: (x: number) => string;
}

/** One series as a 2px line, with a crosshair and tooltip on hover, touch or arrow keys. */
export function LineChart({ label, line, dots = [], yFloor, format, formatX }: LineChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const all = [...line, ...dots];
  const ys = all.map((p) => p.y).concat(yFloor ?? []);
  const ticks = niceTicks(Math.min(...ys), Math.max(...ys));
  const [yLo, yHi] = [ticks[0]!, ticks.at(-1)!];
  const xs = line.map((p) => p.x);
  const xLo = Math.min(...all.map((p) => p.x));
  const xHi = Math.max(...all.map((p) => p.x));
  const right = width - END_LABEL;
  const x = (v: number) =>
    PAD.left + (xHi > xLo ? ((v - xLo) / (xHi - xLo)) * (right - PAD.left) : 0);
  const y = (v: number) =>
    PAD.top + (1 - (v - yLo) / (yHi - yLo)) * (HEIGHT - PAD.top - PAD.bottom);
  const path = line.map((p, i) => `${i ? 'L' : 'M'}${x(p.x)},${y(p.y)}`).join('');
  const last = line.at(-1);
  const shown = active === null ? null : line[active];
  const xLabels = width > 320 ? [xLo, (xLo + xHi) / 2, xHi] : [xLo, xHi];

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - box.left;
    const value = xLo + ((px - PAD.left) / Math.max(1, right - PAD.left)) * (xHi - xLo);
    setActive(nearest(xs, value));
  };
  const step = (event: KeyboardEvent<SVGSVGElement>) => {
    const moves: Record<string, number> = {
      ArrowLeft: (active ?? line.length) - 1,
      ArrowRight: (active ?? -1) + 1,
      Home: 0,
      End: line.length - 1,
    };
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setActive(Math.min(line.length - 1, Math.max(0, target)));
  };

  return (
    <div ref={ref} className="relative">
      {width > 0 && line.length > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={label}
          tabIndex={0}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={() => setActive(null)}
          onKeyDown={step}
          onBlur={() => setActive(null)}
          className="block touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={right}
                y1={y(tick)}
                y2={y(tick)}
                stroke="var(--viz-grid)"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 6}
                y={y(tick)}
                dy="0.32em"
                textAnchor="end"
                className="fill-stone-500 text-[10px] tabular-nums"
              >
                {format(tick)}
              </text>
            </g>
          ))}
          {xLabels.map((v, i) => (
            <text
              key={i}
              x={x(v)}
              y={HEIGHT - 6}
              textAnchor={i === 0 ? 'start' : i === xLabels.length - 1 ? 'end' : 'middle'}
              className="fill-stone-500 text-[10px]"
            >
              {formatX(v)}
            </text>
          ))}
          {dots.map((p, i) => (
            <circle key={i} cx={x(p.x)} cy={y(p.y)} r={2.5} fill="var(--viz-dot)" />
          ))}
          <path
            d={path}
            fill="none"
            stroke="var(--viz-line)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {last && (
            <>
              <circle
                cx={x(last.x)}
                cy={y(last.y)}
                r={4}
                fill="var(--viz-line)"
                stroke="var(--viz-surface)"
                strokeWidth={2}
              />
              <text
                x={x(last.x) + 8}
                y={y(last.y)}
                dy="0.32em"
                className="fill-current text-[11px] font-semibold tabular-nums"
              >
                {format(last.y)}
              </text>
            </>
          )}
          {shown && (
            <>
              <line
                x1={x(shown.x)}
                x2={x(shown.x)}
                y1={PAD.top}
                y2={HEIGHT - PAD.bottom}
                className="stroke-stone-400"
                strokeWidth={1}
              />
              <circle
                cx={x(shown.x)}
                cy={y(shown.y)}
                r={5}
                fill="var(--viz-line)"
                stroke="var(--viz-surface)"
                strokeWidth={2}
              />
            </>
          )}
        </svg>
      )}
      {shown && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 rounded-md border border-stone-300 bg-white px-2 py-1 text-xs whitespace-nowrap shadow-sm dark:border-stone-700 dark:bg-stone-900"
          style={{
            left: Math.min(Math.max(0, x(shown.x) - 70), Math.max(0, width - 140)),
          }}
        >
          {shown.tip}
        </div>
      )}
    </div>
  );
}

/** A small line with no axes; the numbers beside it carry the values. */
export function Sparkline({ values }: { values: number[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const height = 32;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const x = (i: number) => 4 + (values.length > 1 ? (i / (values.length - 1)) * (width - 8) : 0);
  const y = (v: number) =>
    4 + (hi > lo ? (1 - (v - lo) / (hi - lo)) * (height - 8) : (height - 8) / 2);
  return (
    <div ref={ref} aria-hidden className="h-8">
      {width > 0 && values.length > 0 && (
        <svg width={width} height={height} className="block">
          <polyline
            points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
            fill="none"
            stroke="var(--viz-line)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle
            cx={x(values.length - 1)}
            cy={y(values.at(-1)!)}
            r={4}
            fill="var(--viz-line)"
            stroke="var(--viz-surface)"
            strokeWidth={2}
          />
        </svg>
      )}
    </div>
  );
}

export function Swatch({ color }: { color: string }) {
  return (
    <span aria-hidden className="inline-block size-2.5 rounded-sm" style={{ background: color }} />
  );
}

/** One whole split into parts, 2px apart, its outer ends rounded. */
export function SegmentedBar({
  parts,
  label,
}: {
  parts: { key: string; value: number; color: string; tip: string }[];
  label: string;
}) {
  return (
    <div role="img" aria-label={label} className="flex h-3 gap-0.5 overflow-hidden rounded">
      {parts
        .filter((p) => p.value > 0)
        .map((p) => (
          <div
            key={p.key}
            title={p.tip}
            className="h-full"
            style={{ flexGrow: p.value, background: p.color }}
          />
        ))}
    </div>
  );
}

export function ChartCard({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700">
      <h2 className="text-sm font-semibold">{title}</h2>
      {note && <p className="text-xs text-stone-500">{note}</p>}
      {children}
    </section>
  );
}
