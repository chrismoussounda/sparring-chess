import { useSyncExternalStore } from 'react';
import { readStorage, writeStorage } from './storage.js';
import type { Blindfold } from './voice/blindfold.js';

export interface Prefs {
  /** Show the evaluation bar while a game is in progress. */
  evalBar: boolean;
  sound: boolean;
  soundSet: string;
  /** 0–1, for the game sounds and the microphone beeps. */
  soundVolume: number;
  haptics: boolean;
  appTheme: string;
  boardTheme: string;
  pieceSet: string;
  coordinates: string;
  animation: string;
  moveDots: boolean;
  /** On the free board, arrows on the engine's best moves. */
  engineArrows: boolean;
  coachLevel: string;
  coachTone: string;
  /** 'on', 'off', or 'auto': simple words while the player is new. */
  coachSimple: string;
  /** 'on', 'off', or 'auto': guided questions while the player is new. */
  coachGuide: string;
  voice: boolean;
  voiceRate: number;
  voiceVolume: number;
  voiceEn: string;
  voiceFr: string;
  /** A natural voice sends the text read to Google; empty, the device reads it. */
  voiceNatural: string;
  mic: boolean;
  /** The player agreed once to online speech recognition. */
  micOnline: boolean;
  /** In games, the microphone listens on the player's turn without a tap. */
  handsFree: boolean;
  /** In games, the pieces or the whole board are hidden until the game ends. */
  blindfold: Blindfold;
}

export const DEFAULT_PREFS: Prefs = {
  evalBar: false,
  sound: true,
  soundSet: 'sfx',
  soundVolume: 0.8,
  haptics: true,
  appTheme: 'system',
  boardTheme: 'brown',
  pieceSet: 'cburnett',
  coordinates: 'inside',
  animation: 'normal',
  moveDots: true,
  engineArrows: false,
  coachLevel: 'mistakes',
  coachTone: 'encouraging',
  coachSimple: 'auto',
  coachGuide: 'auto',
  voice: false,
  voiceRate: 1,
  voiceVolume: 1,
  voiceEn: '',
  voiceFr: '',
  voiceNatural: '',
  mic: true,
  micOnline: false,
  handsFree: false,
  blindfold: 'off',
};

const STORAGE_KEY = 'sparring.prefs';
const listeners = new Set<() => void>();

export function parsePrefs(raw: string | null): Prefs {
  try {
    const saved: unknown = JSON.parse(raw ?? 'null');
    if (!saved || typeof saved !== 'object') return DEFAULT_PREFS;
    const known = Object.fromEntries(
      Object.entries(saved).filter(
        ([key, value]) =>
          key in DEFAULT_PREFS && typeof value === typeof DEFAULT_PREFS[key as keyof Prefs],
      ),
    );
    const prefs = { ...DEFAULT_PREFS, ...known };
    for (const key of ['soundVolume', 'voiceVolume'] as const)
      prefs[key] = Math.min(1, Math.max(0, prefs[key]));
    return prefs;
  } catch {
    return DEFAULT_PREFS;
  }
}

let current = parsePrefs(readStorage(STORAGE_KEY));

export function getPrefs(): Prefs {
  return current;
}

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch };
  writeStorage(STORAGE_KEY, JSON.stringify(current));
  for (const listener of listeners) listener();
}

export function subscribePrefs(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribePrefs, getPrefs);
}
