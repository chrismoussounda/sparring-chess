// Downloads the Node.js runtime the packaged app runs its services with into
// src-tauri/binaries/sparring-node-<target triple>, the name Tauri's externalBin expects. The
// prefix matters on Linux, where the packages install sidecars into /usr/bin.
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TARGET, TRIPLES, download, pick, untar } from './download.mjs';

const VERSION = 'v24.24.0';

// SHA-256 from https://nodejs.org/dist/<VERSION>/SHASUMS256.txt: update them together with VERSION.
const ARCHIVES = {
  'win32-x64': ['win-x64.zip', '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'],
  'darwin-x64': [
    'darwin-x64.tar.gz',
    '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272',
  ],
  'darwin-arm64': [
    'darwin-arm64.tar.gz',
    'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
  ],
  'linux-x64': [
    'linux-x64.tar.xz',
    'e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17',
  ],
  'linux-arm64': [
    'linux-arm64.tar.xz',
    '1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31',
  ],
};

const [archive, sha256] = pick(ARCHIVES, 'Node.js build');
const exe = process.platform === 'win32' ? '.exe' : '';
const binaries = fileURLToPath(new URL('../src-tauri/binaries', import.meta.url));
const dest = join(binaries, `sparring-node-${TRIPLES[TARGET]}${exe}`);
const marker = join(binaries, 'node.VERSION');
if (existsSync(dest) && existsSync(marker) && readFileSync(marker, 'utf8').trim() === VERSION) {
  console.log(`Node.js ${VERSION} is already at ${dest}`);
  process.exit(0);
}

const name = `node-${VERSION}-${archive}`;
const data = await download(`https://nodejs.org/dist/${VERSION}/${name}`, sha256);
const work = mkdtempSync(join(tmpdir(), 'sparring-node-'));
try {
  const file = join(work, name);
  writeFileSync(file, data);
  untar(file, work);
  const root = join(work, name.replace(/\.(zip|tar\.gz|tar\.xz)$/, ''));
  copyFileSync(
    process.platform === 'win32' ? join(root, 'node.exe') : join(root, 'bin/node'),
    dest,
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
writeFileSync(marker, `${VERSION}\n`);
console.log(`Node.js ${VERSION} is at ${dest}`);
