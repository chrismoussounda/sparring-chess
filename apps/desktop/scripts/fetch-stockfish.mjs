// Downloads two Stockfish builds into src-tauri/binaries: stockfish-fast-<triple> for CPUs with
// AVX2 and stockfish-<triple> for any other; the app picks one at start.
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TARGET, TRIPLES, download, pick, untar } from './download.mjs';

const VERSION = 'sf_18';

// Digests from `gh api repos/official-stockfish/Stockfish/releases/tags/<VERSION>`: update them
// together with VERSION. Apple silicon has one build for both.
const BUILDS = {
  'win32-x64': {
    fast: [
      'windows-x86-64-avx2.zip',
      '6f6c272ebd6ea594377715235c8a7326f75940ef4f4f856f45106028fe6ae900',
    ],
    base: [
      'windows-x86-64-sse41-popcnt.zip',
      'f25830a4567e2bac843d029d3113e6e34ba0cd2f95b9c0bb49afc871fe722a10',
    ],
  },
  'darwin-x64': {
    fast: [
      'macos-x86-64-avx2.tar',
      '41d30e0860ad924a6ceb422c3a36eba43bbe5ae87d3310840da50e71c53f35d9',
    ],
    base: [
      'macos-x86-64-sse41-popcnt.tar',
      'a2f022af95890bdd1091b11cc7ff2f7f284c7612dca66bf4b9f4c5bd74af99c4',
    ],
  },
  'darwin-arm64': {
    fast: [
      'macos-m1-apple-silicon.tar',
      '4d77c4aa3ad9bd1ea8111f2ac5a4620fe7ebf998d6893bf828d49ccd579c8cb0',
    ],
    base: [
      'macos-m1-apple-silicon.tar',
      '4d77c4aa3ad9bd1ea8111f2ac5a4620fe7ebf998d6893bf828d49ccd579c8cb0',
    ],
  },
  'linux-x64': {
    fast: [
      'ubuntu-x86-64-avx2.tar',
      '536c0c2c0cf06450df0bfb5e876ef0d3119950703a8f143627f990c7b5417964',
    ],
    base: [
      'ubuntu-x86-64-sse41-popcnt.tar',
      'dea5016a6d9ab705e5697b093d882fca4677d84d8828f470ee33e76de33cf962',
    ],
  },
};

const builds = pick(BUILDS, 'Stockfish build');
const exe = process.platform === 'win32' ? '.exe' : '';
const binaries = fileURLToPath(new URL('../src-tauri/binaries', import.meta.url));
const triple = TRIPLES[TARGET];
const outputs = { fast: `stockfish-fast-${triple}${exe}`, base: `stockfish-${triple}${exe}` };
const marker = join(binaries, 'stockfish.VERSION');
if (
  Object.values(outputs).every((name) => existsSync(join(binaries, name))) &&
  existsSync(marker) &&
  readFileSync(marker, 'utf8').trim() === VERSION
) {
  console.log(`Stockfish ${VERSION} is already in ${binaries}`);
  process.exit(0);
}

function findFile(dir, test) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFile(path, test);
      if (found) return found;
    } else if (test(entry.name)) {
      return path;
    }
  }
  return null;
}

for (const [kind, [asset, sha256]] of Object.entries(builds)) {
  const name = `stockfish-${asset}`;
  const data = await download(
    `https://github.com/official-stockfish/Stockfish/releases/download/${VERSION}/${name}`,
    sha256,
  );
  const work = mkdtempSync(join(tmpdir(), 'sparring-stockfish-'));
  try {
    const file = join(work, name);
    writeFileSync(file, data);
    untar(file, work);
    const binary = name.replace(/\.(zip|tar)$/, '') + exe;
    const found = findFile(work, (entry) => entry === binary);
    if (!found) throw new Error(`${name} holds no ${binary}`);
    copyFileSync(found, join(binaries, outputs[kind]));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
writeFileSync(marker, `${VERSION}\n`);
console.log(`Stockfish ${VERSION} is in ${binaries}`);
