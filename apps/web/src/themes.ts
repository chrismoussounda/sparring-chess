export const BOARD_THEMES = {
  brown: { light: '#f0d9b5', dark: '#b58863' },
  blue: { light: '#dee3e6', dark: '#8ca2ad' },
  green: { light: '#ffffdd', dark: '#86a666' },
  grey: { light: '#dcdcdc', dark: '#ababab' },
  purple: { light: '#e3dcef', dark: '#9b88b8' },
} as const;

export type BoardTheme = keyof typeof BOARD_THEMES;

export const PIECE_SETS = [
  'cburnett',
  'merida',
  'chessnut',
  'fantasy',
  'pixel',
  'mpchess',
] as const;

export type PieceSet = (typeof PIECE_SETS)[number];

/** Bundled with chessground's CSS; the other sets are served from /piece/. */
export const DEFAULT_PIECE_SET: PieceSet = 'cburnett';

const ROLES = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' } as const;

export function boardTheme(name: string): BoardTheme {
  return name in BOARD_THEMES ? (name as BoardTheme) : 'brown';
}

export function pieceSet(name: string): PieceSet {
  return (PIECE_SETS as readonly string[]).includes(name) ? (name as PieceSet) : DEFAULT_PIECE_SET;
}

export function pieceUrl(set: PieceSet, color: 'white' | 'black', role: keyof typeof ROLES) {
  return `${import.meta.env.BASE_URL}piece/${set}/${color[0]}${ROLES[role]}.svg`;
}

/** Same selectors as chessground's bundled set; rendered after it in the page, so they win. */
export function pieceCss(set: PieceSet): string {
  if (set === DEFAULT_PIECE_SET) return '';
  return (['white', 'black'] as const)
    .flatMap((color) =>
      (Object.keys(ROLES) as (keyof typeof ROLES)[]).map(
        (role) =>
          `.cg-wrap piece.${role}.${color}{background-image:url(${pieceUrl(set, color, role)})}`,
      ),
    )
    .join('\n');
}

/** Board squares drawn by CSS: one conic tile covers a 2×2 block starting with a light top-left square. */
export function boardBackground(theme: BoardTheme): string {
  const { light, dark } = BOARD_THEMES[theme];
  return `repeating-conic-gradient(${dark} 0 25%, ${light} 0 50%) 0 0 / 25% 25%`;
}
