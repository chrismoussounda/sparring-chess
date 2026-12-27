/** The pages where news may show: never one where the player may be in a game or an exercise. */
export const isCalmPath = (path: string) => /^\/(account|u\/[^/]+(\/progress)?)?\/?$/.test(path);
