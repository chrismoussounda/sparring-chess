/** Runs `run` when the device is back online or the app comes back to the screen. */
export function onReturn(run: () => void) {
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') run();
  });
}
