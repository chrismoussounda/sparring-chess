// Writes latest.json, the feed installed apps poll, from the signed bundles of a release:
// node scripts/updater-manifest.mjs <bundles dir> <tag> <owner/repo>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The updater looks for `{os}-{arch}-{installer}` first, so each package type updates itself.
const PLATFORMS = [
  [/-setup\.exe$/, 'windows-x86_64-nsis'],
  [/_aarch64\.app\.tar\.gz$/, 'darwin-aarch64-app'],
  [/_x64\.app\.tar\.gz$/, 'darwin-x86_64-app'],
  [/_amd64\.AppImage$/, 'linux-x86_64-appimage'],
  [/_aarch64\.AppImage$/, 'linux-aarch64-appimage'],
  [/_amd64\.deb$/, 'linux-x86_64-deb'],
  [/_arm64\.deb$/, 'linux-aarch64-deb'],
  [/\.x86_64\.rpm$/, 'linux-x86_64-rpm'],
  [/\.aarch64\.rpm$/, 'linux-aarch64-rpm'],
];

export function platformOf(asset) {
  return PLATFORMS.find(([pattern]) => pattern.test(asset))?.[1];
}

/** `notes` travels as text: installed apps show the news of a version they do not have yet. */
export function manifest(signatures, tag, repo, date, notes) {
  const platforms = {};
  for (const [asset, signature] of signatures) {
    const platform = platformOf(asset);
    if (!platform) throw new Error(`no updater platform for ${asset}`);
    if (platforms[platform]) throw new Error(`two bundles for ${platform}`);
    platforms[platform] = {
      signature: signature.trim(),
      url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(asset)}`,
    };
  }
  if (Object.keys(platforms).length === 0) throw new Error('no signed bundles');
  return {
    version: tag.replace(/^v/, ''),
    notes: JSON.stringify(notes),
    pub_date: date.toISOString(),
    platforms,
  };
}

const NOTES = new URL('../../web/src/whatsNew/notes.json', import.meta.url);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, tag, repo] = process.argv.slice(2);
  const signatures = readdirSync(dir, { recursive: true })
    .filter((path) => path.endsWith('.sig'))
    .map((path) => [basename(path, '.sig'), readFileSync(join(dir, path), 'utf8')]);
  const feed = manifest(signatures, tag, repo, new Date(), JSON.parse(readFileSync(NOTES, 'utf8')));
  writeFileSync(join(dir, 'latest.json'), `${JSON.stringify(feed, null, 2)}\n`);
  console.log(`latest.json: ${Object.keys(feed.platforms).join(', ')}`);
}
