export const BOARD_THEMES = {
  brown: { light: '#f0d9b5', dark: '#b58863' },
  blue: { light: '#dee3e6', dark: '#8ca2ad' },
  green: { light: '#ffffdd', dark: '#86a666' },
  grey: { light: '#dcdcdc', dark: '#ababab' },
  purple: { light: '#e3dcef', dark: '#9b88b8' },
} as const;

export const BOARD_TEXTURES = {
  wood: 'wood.jpg',
  walnut: 'walnut.jpg',
  maple: 'maple.jpg',
  marble: 'marble.jpg',
  blueMarble: 'blue-marble.jpg',
  metal: 'metal.jpg',
} as const;

export type BoardTheme = keyof typeof BOARD_THEMES | keyof typeof BOARD_TEXTURES;

export const BOARD_THEME_NAMES = [
  ...Object.keys(BOARD_THEMES),
  ...Object.keys(BOARD_TEXTURES),
] as BoardTheme[];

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
  return Object.hasOwn(BOARD_THEMES, name) || Object.hasOwn(BOARD_TEXTURES, name)
    ? (name as BoardTheme)
    : 'brown';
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

/**
 * The board's squares as a CSS background, showing only the top-left `files` × `ranks` squares
 * (the whole board by default). Flat boards repeat one conic tile per 2×2 block, light square
 * first; textures are 8×8 images that also start with a light square.
 */
export function boardBackground(theme: BoardTheme, files = 8, ranks = 8): string {
  if (Object.hasOwn(BOARD_TEXTURES, theme)) {
    const file = BOARD_TEXTURES[theme as keyof typeof BOARD_TEXTURES];
    return `url(${import.meta.env.BASE_URL}board/${file}) 0 0 / ${800 / files}% ${800 / ranks}%`;
  }
  const { light, dark } = BOARD_THEMES[theme as keyof typeof BOARD_THEMES];
  return `repeating-conic-gradient(${dark} 0 25%, ${light} 0 50%) 0 0 / ${200 / files}% ${200 / ranks}%`;
}
