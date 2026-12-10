/** Stands in for cards that are loading. */
export function Skeleton({ label, cards = 4 }: { label: string; cards?: number }) {
  return (
    <div role="status" aria-label={label} className="grid animate-pulse gap-4 lg:grid-cols-2">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="h-40 rounded-2xl bg-soft" />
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
      className="flex min-h-0 flex-1 animate-pulse flex-col gap-4 md:flex-row md:gap-6 tall:flex-col tall:gap-3"
    >
      <div className="aspect-square w-full shrink-0 rounded-sm bg-soft md:w-[min(calc(100dvh-8rem),max(55%,100%-24rem))] tall:mx-auto tall:w-[min(100%,calc(100dvh-30rem))]" />
      <div className="flex flex-1 flex-col gap-4">
        <div className="h-32 rounded-2xl bg-soft" />
        <div className="h-56 rounded-2xl bg-soft" />
      </div>
    </div>
  );
}
