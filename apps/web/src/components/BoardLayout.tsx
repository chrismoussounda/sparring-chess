import type { ReactNode } from 'react';
import { ActionBar } from './ActionBar.js';
import { useHoldBoardScreen } from './boardMode.js';
import { setDesktopMicSlot } from '../voice/micSlot.js';
import { PageHeader } from './PageHeader.js';

interface PanesProps {
  board: ReactNode;
  /** Desktop only: controls under the board that the phone bar replaces. */
  under?: ReactNode;
  /** Phones only: one line kept in view between the board and the scrolling panel. */
  strip?: ReactNode;
  bar?: ReactNode;
  barLabel: string;
  /** Phones: the panel takes its content's height, up to just over half the pane, and the board yields. */
  fit?: boolean;
  /** False on a screen whose board never takes moves: no place is held for the microphone. */
  mic?: boolean;
  children: ReactNode;
}

/** A screen that fits the viewport, for a board screen's panes or what stands in for them. */
export function BoardScreen({
  title,
  keepNav,
  children,
}: {
  title: string;
  /** A page the menu leads to: the navigation stays, so following the menu does not hide it. */
  keepNav?: boolean;
  children: ReactNode;
}) {
  useHoldBoardScreen(!keepNav);
  return (
    <main className="flex h-[calc(100dvh-var(--nav-h)-var(--guide-h,0px))] flex-col gap-2 overflow-hidden px-4 pt-3 md:h-[calc(100dvh-var(--guide-h,0px))] md:gap-3 md:px-8 md:py-4">
      <PageHeader title={title} />
      {children}
    </main>
  );
}

/**
 * On phones the board stays in view, the panel scrolls beneath it and the actions sit in a bar
 * holding the microphone; on desktop the panel sits beside the board.
 */
export function BoardPanes({
  board,
  under,
  strip,
  bar,
  barLabel,
  fit,
  mic = true,
  children,
}: PanesProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 md:flex-row md:gap-6 tall:flex-col tall:gap-3">
      <div className="flex min-h-0 shrink basis-[calc(100vw-2rem)] justify-center [container-type:size] md:block md:w-[min(calc(100dvh-8rem),max(55%,100%-24rem))] md:shrink-0 md:basis-auto md:[container-type:normal] tall:mx-auto tall:w-[min(100%,max(calc(100dvh-30rem),55dvh))]">
        <div className="flex w-[min(100cqw,100cqh)] flex-col gap-2 md:w-full">
          <div className="relative">{board}</div>
          <div className="hidden items-start gap-2 md:flex">
            {mic && <div ref={setDesktopMicSlot} className="shrink-0 empty:hidden" />}
            {under && <div className="flex min-w-0 flex-1 flex-col gap-2">{under}</div>}
          </div>
        </div>
      </div>
      {strip && <div className="shrink-0 md:hidden">{strip}</div>}
      <aside
        className={`flex w-full flex-col gap-3 overflow-y-auto overscroll-contain md:h-auto md:min-h-0 md:min-w-0 md:flex-1 [&>*]:shrink-0 ${fit ? 'flex-none max-md:mb-auto max-md:max-h-[55%] max-md:gap-2' : 'h-32 grow'}`}
      >
        {children}
      </aside>
      <ActionBar label={barLabel} mic={mic}>
        {bar}
      </ActionBar>
    </div>
  );
}

export function BoardLayout({
  title,
  keepNav,
  ...panes
}: PanesProps & { title: string; keepNav?: boolean }) {
  return (
    <BoardScreen title={title} keepNav={keepNav}>
      <BoardPanes {...panes} />
    </BoardScreen>
  );
}
