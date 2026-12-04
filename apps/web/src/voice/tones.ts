import { getPrefs } from '../prefs.js';

const TONES = {
  listen: [660, 880],
  heard: [880],
  missed: [440, 330],
} as const;

let context: AudioContext | null = null;

const resume = () => void context?.resume().catch(() => {});

// Created outside a tap (hands-free starts on a timer), the context starts suspended and stays
// silent: the next tap or key wakes it.
function wake(audio: AudioContext) {
  if (audio.state !== 'suspended') return;
  resume();
  for (const type of ['pointerdown', 'keydown'])
    globalThis.window?.addEventListener(type, resume, { once: true, capture: true });
}

/** Short beeps for the microphone: listening, a move understood, nothing understood. */
export function playTone(name: keyof typeof TONES) {
  if (!getPrefs().sound || typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    wake(context);
    const start = context.currentTime;
    TONES[name].forEach((frequency, i) => {
      const at = start + i * 0.12;
      const oscillator = context!.createOscillator();
      const gain = context!.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.15, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
      oscillator.connect(gain).connect(context!.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.11);
    });
  } catch {
    // A missing beep is fine.
  }
}
