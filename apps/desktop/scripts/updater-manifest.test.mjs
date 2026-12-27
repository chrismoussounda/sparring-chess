import assert from 'node:assert/strict';
import { test } from 'node:test';

import { manifest, platformOf } from './updater-manifest.mjs';

test('maps every bundle the release builds to its updater platform', () => {
  assert.deepEqual(
    [
      'Sparring_1.2.0_x64-setup.exe',
      'Sparring_1.2.0_aarch64.app.tar.gz',
      'Sparring_1.2.0_x64.app.tar.gz',
      'Sparring_1.2.0_amd64.AppImage',
      'Sparring_1.2.0_aarch64.AppImage',
      'Sparring_1.2.0_amd64.deb',
      'Sparring_1.2.0_arm64.deb',
      'Sparring-1.2.0-1.x86_64.rpm',
      'Sparring-1.2.0-1.aarch64.rpm',
    ].map(platformOf),
    [
      'windows-x86_64-nsis',
      'darwin-aarch64-app',
      'darwin-x86_64-app',
      'linux-x86_64-appimage',
      'linux-aarch64-appimage',
      'linux-x86_64-deb',
      'linux-aarch64-deb',
      'linux-x86_64-rpm',
      'linux-aarch64-rpm',
    ],
  );
});

test('points each platform at its release asset with its signature', () => {
  const date = new Date('2027-01-02T03:04:05Z');
  const notes = [{ version: '1.2.0', en: ['New'], fr: ['Nouveau'] }];
  const feed = manifest(
    [['Sparring_1.2.0_x64-setup.exe', 'c2lnbmF0dXJl\n']],
    'v1.2.0',
    'owner/repo',
    date,
    notes,
  );
  assert.deepEqual(feed, {
    version: '1.2.0',
    notes: JSON.stringify(notes),
    pub_date: '2027-01-02T03:04:05.000Z',
    platforms: {
      'windows-x86_64-nsis': {
        signature: 'c2lnbmF0dXJl',
        url: 'https://github.com/owner/repo/releases/download/v1.2.0/Sparring_1.2.0_x64-setup.exe',
      },
    },
  });
});

test('refuses a bundle it cannot place or a platform signed twice', () => {
  const date = new Date();
  assert.throws(() => manifest([['Sparring.msi', 's']], 'v1.0.0', 'o/r', date), /no updater/);
  assert.throws(
    () =>
      manifest(
        [
          ['a_amd64.deb', 's'],
          ['b_amd64.deb', 's'],
        ],
        'v1.0.0',
        'o/r',
        date,
      ),
    /two bundles/,
  );
  assert.throws(() => manifest([], 'v1.0.0', 'o/r', date), /no signed/);
});
