let context: AudioContext | null = null;

const resume = () => void context?.resume().catch(() => {});

/** Chrome refuses sound and vibration, with a console warning, until the page's first tap or key. */
export const beforeFirstTap = () => globalThis.navigator?.userActivation?.hasBeenActive === false;

export function afterFirstTap(run: () => void) {
  for (const type of ['pointerdown', 'keydown'])
    globalThis.window?.addEventListener(type, run, { once: true, capture: true });
}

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
    if (!beforeFirstTap()) resume();
    afterFirstTap(resume);
  }
  return context;
}
