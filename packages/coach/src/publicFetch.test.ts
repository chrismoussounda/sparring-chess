import { describe, expect, it } from 'vitest';
import { isPrivateAddressError, isPublicAddress, publicFetch } from './publicFetch.js';

describe('isPublicAddress', () => {
  it('accepts public addresses only', () => {
    for (const address of ['1.1.1.1', '160.79.104.10', '2606:4700::1111']) {
      expect(isPublicAddress(address), address).toBe(true);
    }
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.5',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      'localhost',
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });
});

describe('publicFetch', () => {
  it('refuses plain http, private IP literals and names that resolve to private hosts', async () => {
    for (const url of [
      'http://api.openai.com/v1/models',
      'https://127.0.0.1/v1',
      'https://[::1]/v1',
      'https://169.254.169.254/latest',
      'https://localhost/v1',
    ]) {
      const err = await publicFetch(url).then(
        () => null,
        (e: unknown) => e,
      );
      expect(isPrivateAddressError(err), url).toBe(true);
    }
  });
});
