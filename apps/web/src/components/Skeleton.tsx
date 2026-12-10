import type { ReactNode } from 'react';
import { card, heading } from './ui.js';

/** A pulsing bar standing in for one line of text or one control. */
export function Bone({ className = 'h-4 w-2/3' }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-md bg-soft ${className}`} />;
}

/** Stands in for a list's rows while they load: a line and a shorter one under it per row. */
export function SkeletonRows({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 py-3">
          <Bone className={`h-4 ${i % 2 ? 'w-1/2' : 'w-2/3'}`} />
          <Bone className="h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}

/** A card whose content is loading: its real title when known, and lines where the data goes. */
export function SkeletonCard({
  label,
  title,
  rows = 3,
  className = '',
  children,
}: {
  label: string;
  title?: string;
  rows?: number;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section className={`${card} ${className}`}>
      {title ? <h2 className={`${heading} text-lg`}>{title}</h2> : <Bone className="h-5 w-1/3" />}
      {children ?? <SkeletonRows label={label} rows={rows} />}
    </section>
  );
}

/** Stands in for a few cards whose layout is not known yet. */
export function Skeleton({ label, cards = 2 }: { label: string; cards?: number }) {
  return (
    <div role="status" aria-label={label} className="grid gap-4 lg:grid-cols-2">
      {Array.from({ length: cards }, (_, i) => (
        <section key={i} className={card}>
          <Bone className="h-5 w-1/3" />
          <Bone className="h-4 w-5/6" />
          <Bone className="h-4 w-2/3" />
        </section>
      ))}
    </div>
  );
}

/** Stands in for a board screen that is loading, at the size the board will have. */
export function BoardSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row md:gap-6 tall:flex-col tall:gap-3"
    >
      <div className="aspect-square w-full shrink-0 animate-pulse rounded-sm bg-soft md:w-[min(calc(100dvh-8rem),max(55%,100%-24rem))] tall:mx-auto tall:w-[min(100%,calc(100dvh-30rem))]" />
      <div className="flex flex-1 flex-col gap-4">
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
    </div>
  );
}

/** Stands in for a row of number tiles. */
export function TilesSkeleton({ className, count = 4 }: { className: string; count?: number }) {
  return (
    <div aria-hidden className={className}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`${card} gap-2 p-4`}>
          <Bone className="h-3 w-1/2" />
          <Bone className="h-8 w-2/3" />
          <Bone className="h-3 w-3/4" />
        </div>
      ))}
    </div>
  );
}

/** Stands in for a chart card: its title, and the plot area at the chart's height. */
export function ChartSkeleton({ title }: { title: string }) {
  return (
    <section className={`${card} gap-2 p-5`}>
      <h2 className={`${heading} text-lg`}>{title}</h2>
      <Bone className="h-48 w-full rounded-xl" />
    </section>
  );
}
