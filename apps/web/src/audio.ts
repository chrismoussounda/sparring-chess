let context: AudioContext | null = null;

const resume = () => void context?.resume().catch(() => {});

/** One context for the game sounds and the microphone beeps; null where Web Audio is missing. */
export function audioContext(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  try {
    context ??= new AudioContext();
  } catch {
    return null;
  }
  // Created outside a tap (hands-free starts on a timer), the context starts suspended and stays
  // silent: the next tap or key wakes it.
  if (context.state === 'suspended') {
    resume();
    for (const type of ['pointerdown', 'keydown'])
      globalThis.window?.addEventListener(type, resume, { once: true, capture: true });
  }
  return context;
}
