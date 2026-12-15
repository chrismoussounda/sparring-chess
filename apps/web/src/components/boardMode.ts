import { useLayoutEffect } from 'react';
import { create } from 'zustand';

interface BoardMode {
  /** Screens built around a board that are on; the navigation gives them its room. */
  screens: number;
  menuOpen: boolean;
}

export const useBoardMode = create<BoardMode>()(() => ({ screens: 0, menuOpen: false }));

export const setMenuOpen = (menuOpen: boolean) => useBoardMode.setState({ menuOpen });

export const useBoardScreen = () => useBoardMode((s) => s.screens > 0);

export function holdBoardScreen(): () => void {
  useBoardMode.setState((s) => ({ screens: s.screens + 1 }));
  return () => useBoardMode.setState((s) => ({ screens: s.screens - 1 }));
}

/** Layout effect, so the navigation is gone before the screen is first painted. */
export function useHoldBoardScreen(on = true) {
  useLayoutEffect(() => (on ? holdBoardScreen() : undefined), [on]);
}
