import { describe, expect, it } from 'vitest';
import { argon2Passwords } from './passwords.js';

describe('argon2Passwords', () => {
  const passwords = argon2Passwords();

  it('hashes with argon2id and checks the password against its hash', async () => {
    const hash = await passwords.hash('correct horse');
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await passwords.verify(hash, 'correct horse')).toBe(true);
    expect(await passwords.verify(hash, 'wrong horse')).toBe(false);
  });

  it('refuses an account without a password and a broken hash', async () => {
    expect(await passwords.verify(null, 'sparring-dummy-password')).toBe(false);
    expect(await passwords.verify('not a hash', 'anything')).toBe(false);
  });
});
