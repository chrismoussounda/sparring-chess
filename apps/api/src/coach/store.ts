import { MemoryStore, type KeyValueStore } from '@sparring/coach';

/** The database when it answers, memory when it does not: the coach must not stop a game. */
export function fallbackStore(primary: KeyValueStore, backup = new MemoryStore()): KeyValueStore {
  const attempt =
    <A extends unknown[], R>(run: (store: KeyValueStore, ...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await run(primary, ...args);
      } catch {
        return run(backup, ...args);
      }
    };
  return {
    get: attempt((store, key: string) => store.get(key)),
    set: attempt((store, key: string, value: string, mode: 'EX', seconds: number) =>
      store.set(key, value, mode, seconds),
    ),
    incrby: attempt((store, key: string, by: number) => store.incrby(key, by)),
    expire: attempt((store, key: string, seconds: number) => store.expire(key, seconds)),
  };
}
