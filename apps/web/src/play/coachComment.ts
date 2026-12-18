// A comment is on the player's move at ply p; at p + 2 they have moved again.
export const commentShown = <C extends { ply: number | null }>(comments: C[], ply: number) =>
  comments
    .filter((c) => c.ply !== null && c.ply <= ply && ply < c.ply + 2)
    .sort((a, b) => a.ply! - b.ply!)
    .at(-1);
