import { hash, verify } from '@node-rs/argon2';

export interface Passwords {
  hash(password: string): Promise<string>;
  verify(hash: string | null, password: string): Promise<boolean>;
}

/** argon2id with the library's defaults (19 MiB, 2 passes), OWASP's minimum. */
export function argon2Passwords(): Passwords {
  // Checked when the account is unknown or has no password, so the answer takes as long.
  let dummy: Promise<string> | null = null;
  return {
    hash: (password) => hash(password),
    async verify(stored, password) {
      dummy ??= hash('sparring-dummy-password');
      const target = stored ?? (await dummy);
      const ok = await verify(target, password).catch(() => false);
      return ok && stored !== null;
    },
  };
}
