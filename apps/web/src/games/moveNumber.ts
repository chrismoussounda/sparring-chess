export const moveNumber = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '...'}`;
