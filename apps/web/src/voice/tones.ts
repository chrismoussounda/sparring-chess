import { audioContext } from '../audio.js';
import { getPrefs } from '../prefs.js';

const TONES = {
  listen: [660, 880],
  heard: [880],
  missed: [440, 330],
} as const;

/** Short beeps for the microphone: listening, a move understood, nothing understood. */
export function playTone(name: keyof typeof TONES) {
  const { sound, soundVolume } = getPrefs();
  if (!sound || soundVolume <= 0) return;
  const context = audioContext();
  if (!context) return;
  try {
    const start = context.currentTime;
    TONES[name].forEach((frequency, i) => {
      const at = start + i * 0.12;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.15 * soundVolume, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.11);
    });
  } catch {
    // A missing beep is fine.
  }
}
