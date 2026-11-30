import { getPrefs } from './prefs.js';

const FILES = {
  move: 'Move.mp3',
  capture: 'Capture.mp3',
  notify: 'GenericNotify.mp3',
  lowTime: 'LowTime.mp3',
} as const;

export type SoundName = keyof typeof FILES;

const players = new Map<SoundName, HTMLAudioElement>();

export function playSound(name: SoundName) {
  if (!getPrefs().sound || typeof Audio === 'undefined') return;
  let audio = players.get(name);
  if (!audio) {
    audio = new Audio(`${import.meta.env.BASE_URL}sound/${FILES[name]}`);
    players.set(name, audio);
  }
  audio.currentTime = 0;
  // Browsers refuse playback before the first user gesture; a missed sound is fine.
  audio.play().catch(() => undefined);
}
