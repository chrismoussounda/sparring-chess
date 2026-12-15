import { afterEach, describe, expect, it, vi } from 'vitest';
import { gameEndSound, playSound, soundForSan, soundSet } from './sound.js';
import { moveBetween } from './hooks/useMoveSound.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('soundForSan', () => {
  it('names the sound of each kind of move, check first', () => {
    expect(soundForSan('e4')).toBe('move');
    expect(soundForSan('Nxe5')).toBe('capture');
    expect(soundForSan('O-O')).toBe('castle');
    expect(soundForSan('O-O-O')).toBe('castle');
    expect(soundForSan('e8=Q')).toBe('promotion');
    expect(soundForSan('dxe8=Q')).toBe('promotion');
    expect(soundForSan('Qh5+')).toBe('check');
    expect(soundForSan('O-O+')).toBe('check');
    expect(soundForSan('Qxf7#')).toBe('check');
  });
});

describe('moveBetween', () => {
  it('finds the one move between two positions', () => {
    expect(moveBetween(START, AFTER_E4)).toBe('e4');
  });

  it('is null for a takeback, a jump, the same position or a broken one', () => {
    expect(moveBetween(AFTER_E4, START)).toBeNull();
    expect(
      moveBetween(START, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'),
    ).toBeNull();
    expect(moveBetween(START, START)).toBeNull();
    expect(moveBetween('oops', START)).toBeNull();
  });
});

describe('gameEndSound', () => {
  it('is a win, a loss or a draw for the player', () => {
    expect(gameEndSound('1-0', 'white')).toBe('win');
    expect(gameEndSound('1-0', 'black')).toBe('loss');
    expect(gameEndSound('0-1', 'black')).toBe('win');
    expect(gameEndSound('1/2-1/2', 'white')).toBe('draw');
  });
});

describe('soundSet', () => {
  it('falls back to the first set for an unknown name', () => {
    expect(soundSet('piano')).toBe('piano');
    expect(soundSet('standard')).toBe('sfx');
    expect(soundSet('toString')).toBe('sfx');
  });
});

describe('playSound', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'vibrate');
    Reflect.deleteProperty(navigator, 'userActivation');
  });

  it('vibrates with the sound unless asked not to', () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });
    playSound('capture');
    playSound('move', false);
    playSound('notify');
    expect(vibrate.mock.calls).toEqual([[25]]);
  });

  it('waits for the first tap before vibrating', () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });
    const userActivation = { hasBeenActive: false };
    Object.defineProperty(navigator, 'userActivation', {
      configurable: true,
      value: userActivation,
    });
    playSound('capture');
    userActivation.hasBeenActive = true;
    playSound('capture');
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});
