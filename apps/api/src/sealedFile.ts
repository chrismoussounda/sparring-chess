import { readFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import type { z } from 'zod';
import { seal, unseal } from './sealed.js';

export interface SealedFile<T> {
  current(): T | null;
  save(value: T): Promise<void>;
  clear(): Promise<void>;
}

/** A value kept sealed in a file: the desktop app holds the key in the system keychain. */
export function sealedFile<T>(
  path: string,
  key: Buffer,
  owner: string,
  schema: z.ZodType<T>,
): SealedFile<T> {
  let current: T | null = null;
  try {
    current = schema.parse(JSON.parse(unseal(readFileSync(path, 'utf8'), key, owner) ?? ''));
  } catch {
    current = null;
  }
  // One file operation at a time: a late delete must not take the value saved after it.
  let last: Promise<void> = Promise.resolve();
  const inOrder = (operation: () => Promise<void>) => (last = last.then(operation, operation));
  return {
    current: () => current,
    async save(value) {
      const before = current;
      current = value;
      try {
        await inOrder(() =>
          writeFile(path, seal(JSON.stringify(value), key, owner), { mode: 0o600 }),
        );
      } catch (err) {
        if (current === value) current = before;
        throw err;
      }
    },
    clear() {
      current = null;
      return inOrder(() => rm(path, { force: true }));
    },
  };
}
