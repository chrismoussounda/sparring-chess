export const COORDINATES = ['off', 'inside', 'outside'] as const;

export type Coordinates = (typeof COORDINATES)[number];

export const ANIMATION_SPEEDS = { off: 0, fast: 120, normal: 200, slow: 400 } as const;

export type AnimationSpeed = keyof typeof ANIMATION_SPEEDS;

export function coordinates(name: string): Coordinates {
  return (COORDINATES as readonly string[]).includes(name) ? (name as Coordinates) : 'inside';
}

export function animationSpeed(name: string): AnimationSpeed {
  return Object.hasOwn(ANIMATION_SPEEDS, name) ? (name as AnimationSpeed) : 'normal';
}
