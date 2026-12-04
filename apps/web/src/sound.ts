import type { GameResult, RepertoireColor } from '@sparring/shared';
import { Chess } from 'chess.js';
import { audioContext } from './audio.js';
import { getPrefs } from './prefs.js';

/** Enigmahack's sets from Lichess, the only ones there under a free licence (AGPLv3+). */
export const SOUND_SETS = ['sfx', 'piano', 'nes', 'futuristic'] as const;
export type SoundSet = (typeof SOUND_SETS)[number];

export const soundSet = (name: string): SoundSet =>
  SOUND_SETS.find((set) => set === name) ?? SOUND_SETS[0];

const FILES = {
  move: 'Move',
  capture: 'Capture',
  check: 'Check',
  promotion: 'Berserk',
  notify: 'GenericNotify',
  lowTime: 'LowTime',
  win: 'Victory',
  loss: 'Defeat',
  draw: 'Draw',
  right: 'GenericNotify',
  wrong: 'Defeat',
  planDone: 'Victory',
} as const;

export type SoundName = keyof typeof FILES | 'castle';

/** Seconds before a sound fades out: some sets' defeat runs for 4 s, too long after a slip. */
const LONGEST: Partial<Record<SoundName, number>> = { wrong: 0.9 };

export const HAPTICS: Record<SoundName, number | number[] | null> = {
  move: 15,
  capture: 25,
  castle: [15, 60, 15],
  promotion: 40,
  check: 40,
  notify: null,
  lowTime: [100, 60, 100],
  win: [60, 80, 120],
  loss: 120,
  draw: 80,
  right: 30,
  wrong: [50, 50, 50],
  planDone: [40, 60, 40, 60, 120],
};

export function soundForSan(san: string): SoundName {
  if (/[+#]$/.test(san)) return 'check';
  if (san.includes('=')) return 'promotion';
  if (san.startsWith('O-O')) return 'castle';
  return san.includes('x') ? 'capture' : 'move';
}

/** The one legal move from `before` to `after`, or null (a jump, a takeback, a new position). */
export function moveBetween(before: string, after: string): string | null {
  const target = after.split(' ')[0];
  try {
    const chess = new Chess(before);
    for (const move of chess.moves({ verbose: true }))
      if (move.after.split(' ')[0] === target) return move.san;
  } catch {
    // Not a position chess.js accepts: no sound.
  }
  return null;
}

export function gameEndSound(result: GameResult, color: RepertoireColor): SoundName {
  if (result === '1/2-1/2') return 'draw';
  return (result === '1-0') === (color === 'white') ? 'win' : 'loss';
}

const url = (set: SoundSet, file: string) => `${import.meta.env.BASE_URL}sound/${set}/${file}.mp3`;

const buffers = new Map<string, Promise<AudioBuffer | null>>();

function buffer(context: AudioContext, src: string) {
  let loaded = buffers.get(src);
  if (!loaded) {
    loaded = fetch(src)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject()))
      .then((data) => context.decodeAudioData(data))
      .catch(() => {
        buffers.delete(src);
        return null;
      });
    buffers.set(src, loaded);
  }
  return loaded;
}

/** A sound that arrives this late (first load on a slow line) is skipped. */
const STALE_MS = 600;

function playFile(set: SoundSet, name: keyof typeof FILES, volume: number, delay = 0) {
  const src = url(set, FILES[name]);
  const context = audioContext();
  if (!context) {
    if (typeof Audio === 'undefined') return;
    const audio = new Audio(src);
    audio.volume = volume;
    setTimeout(() => void audio.play().catch(() => undefined), delay * 1000);
    return;
  }
  const asked = performance.now();
  void buffer(context, src).then((data) => {
    if (!data || performance.now() - asked > STALE_MS) return;
    const at = context.currentTime + delay;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = data;
    gain.gain.value = volume;
    const longest = LONGEST[name];
    if (longest && data.duration > longest) {
      gain.gain.setValueAtTime(volume, at + longest - 0.2);
      gain.gain.linearRampToValueAtTime(0, at + longest);
      source.stop(at + longest);
    }
    source.connect(gain).connect(context.destination);
    source.start(at);
  });
}

const FIRST = new Set<string>([FILES.move, FILES.capture]);

/**
 * Fetches the chosen set ahead of the first move, so that one is not silent or late.
 * Only the move sounds load at once: the rest would compete with the page's code on a slow line.
 */
export function preloadSounds() {
  const prefs = getPrefs();
  const context = audioContext();
  if (!context || !prefs.sound) return;
  const set = soundSet(prefs.soundSet);
  const files = [...new Set<string>(Object.values(FILES))];
  const load = (list: string[]) => list.forEach((file) => void buffer(context, url(set, file)));
  load(files.filter((file) => FIRST.has(file)));
  const rest = () => load(files.filter((file) => !FIRST.has(file)));
  if (typeof requestIdleCallback === 'function') requestIdleCallback(rest, { timeout: 5000 });
  else setTimeout(rest, 2000);
}

/** `vibrate` is off for the settings samples: a slider would buzz at every step. */
export function playSound(name: SoundName, vibrate = true) {
  const prefs = getPrefs();
  const pattern = HAPTICS[name];
  if (
    vibrate &&
    prefs.haptics &&
    pattern !== null &&
    typeof navigator !== 'undefined' &&
    navigator.vibrate
  )
    navigator.vibrate(pattern);
  if (!prefs.sound || prefs.soundVolume <= 0) return;
  const set = soundSet(prefs.soundSet);
  // Browsers refuse playback before the first user gesture; a missed sound is fine.
  if (name === 'castle') {
    playFile(set, 'move', prefs.soundVolume);
    playFile(set, 'move', prefs.soundVolume, 0.09);
  } else playFile(set, name, prefs.soundVolume);
}

export const hapticsSupported = typeof navigator !== 'undefined' && 'vibrate' in navigator;
