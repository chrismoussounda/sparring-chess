import { lazy, type ComponentType } from 'react';

const RELOADED = 'sparring:chunk-reload';

interface Reloader {
  reloaded: () => boolean;
  mark: (on: boolean) => void;
  reload: () => void;
}

const page: Reloader = {
  reloaded: () => {
    try {
      return sessionStorage.getItem(RELOADED) !== null;
    } catch {
      // Without session storage a reload could loop: fail instead.
      return true;
    }
  },
  mark: (on) => {
    try {
      if (on) sessionStorage.setItem(RELOADED, '1');
      else sessionStorage.removeItem(RELOADED);
    } catch {
      // Unavailable storage already makes reloaded() true.
    }
  },
  reload: () => location.reload(),
};

/**
 * Loads a named component export. A tab opened before a deploy asks for chunks the new build no
 * longer has: it reloads once to get the new build instead of failing.
 */
export async function loadNamed<K extends string, P>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
  reloader: Reloader = page,
): Promise<{ default: ComponentType<P> }> {
  try {
    const component = (await load())[name];
    if (!component) throw new Error(`Chunk has no export ${name}`);
    reloader.mark(false);
    return { default: component };
  } catch (error) {
    if (reloader.reloaded()) throw error;
    reloader.mark(true);
    reloader.reload();
    return new Promise(() => {});
  }
}

export const lazyNamed = <K extends string, P>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
) => lazy(() => loadNamed(load, name));
