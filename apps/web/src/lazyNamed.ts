import { lazy, type ComponentType } from 'react';

const RELOADED = 'sparring:chunk-reload';
// The entry chunk's URL changes with each build: one reload per chunk and build, so a later
// deploy in the same tab can reload again.
const BUILD = import.meta.url;

interface Reloader {
  reloaded: (name: string) => boolean;
  /** False when the mark could not be stored. */
  mark: (name: string, on: boolean) => boolean;
  online: () => boolean;
  reload: () => void;
}

const page: Reloader = {
  reloaded: (name) => {
    try {
      return sessionStorage.getItem(`${RELOADED}:${name}`) === BUILD;
    } catch {
      return true;
    }
  },
  mark: (name, on) => {
    try {
      if (on) sessionStorage.setItem(`${RELOADED}:${name}`, BUILD);
      else sessionStorage.removeItem(`${RELOADED}:${name}`);
      return true;
    } catch {
      return false;
    }
  },
  online: () => navigator.onLine,
  reload: () => location.reload(),
};

/**
 * Loads a named component export. A tab opened before a deploy asks for chunks the new build no
 * longer has: it reloads once to get the new build instead of failing. Without a stored mark or
 * offline, a reload could loop or lose the page: it fails instead.
 */
export async function loadNamed<K extends string, P>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
  reloader: Reloader = page,
): Promise<{ default: ComponentType<P> }> {
  try {
    const component = (await load())[name];
    if (!component) throw new Error(`Chunk has no export ${name}`);
    reloader.mark(name, false);
    return { default: component };
  } catch (error) {
    if (!reloader.online() || reloader.reloaded(name) || !reloader.mark(name, true)) throw error;
    reloader.reload();
    return new Promise(() => {});
  }
}

export const lazyNamed = <K extends string, P>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
) => lazy(() => loadNamed(load, name));
