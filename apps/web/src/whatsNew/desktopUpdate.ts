export interface ReadyUpdate {
  version: string;
  /** The notes.json of the new version, as text. */
  notes: string | null;
  /** The player chose to install it when the app closes. */
  onExit: boolean;
}

interface Tauri {
  core: { invoke: <T>(command: string) => Promise<T> };
}

const tauri = () => (globalThis as { __TAURI__?: Tauri }).__TAURI__;

export const isDesktopApp = () => tauri() !== undefined;

/** Sent by the app to its window once an update is downloaded. */
export const UPDATE_READY_EVENT = 'sparring-update';

async function invoke<T>(command: string): Promise<T> {
  const app = tauri();
  if (!app) throw new Error('Not in the desktop app');
  return app.core.invoke<T>(command);
}

export const desktopUpdate = {
  ready: () => invoke<ReadyUpdate | null>('ready_update'),
  /** Ends with the app closing: it only resolves or rejects when the install failed to start. */
  install: () => invoke<void>('install_update'),
  installOnExit: () => invoke<void>('install_update_on_exit'),
};
