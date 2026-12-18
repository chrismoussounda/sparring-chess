// Downloads the zonky PostgreSQL binaries for this machine into src-tauri/binaries/postgres.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const VERSION = '17.12.0';
const MAVEN = 'https://repo1.maven.org/maven2/io/zonky/test/postgres';

// SHA-256 of each jar for VERSION: update them together with VERSION.
const ARTIFACTS = {
  'win32-x64': [
    'windows-amd64',
    'bebadbe868ed53adb1c12033a381e41005915205ea9fedaa2349f5467fa7016b',
  ],
  'darwin-x64': [
    'darwin-amd64',
    'aa639f96ffc1358a6191364835d93a8739289cee01d95ff1eab54ffe365625a8',
  ],
  'darwin-arm64': [
    'darwin-arm64v8',
    '31fcf0b329fa909e050c1bc615bdb0fd6180add1043c2612f5acd5a086449c0b',
  ],
  'linux-x64': ['linux-amd64', '7a8951dc117490f2d4161600836c8b1055306aff86e0a472aad55457651e5cbd'],
  'linux-arm64': [
    'linux-arm64v8',
    'b1b880df7027b711852b6fb64d8ceb4d149e1d02bc5fc7665b6af881c64d0fdc',
  ],
};

const target = `${process.platform}-${process.arch}`;
const [artifact, sha256] = ARTIFACTS[target] ?? [];
if (!artifact) {
  console.error(`No PostgreSQL binaries for ${target}`);
  process.exit(1);
}

const dest = fileURLToPath(new URL('../src-tauri/binaries/postgres', import.meta.url));
const marker = join(dest, 'VERSION');
if (existsSync(marker) && readFileSync(marker, 'utf8').trim() === `${artifact}-${VERSION}`) {
  console.log(`PostgreSQL ${VERSION} (${artifact}) is already in ${dest}`);
  process.exit(0);
}

const name = `embedded-postgres-binaries-${artifact}`;
const url = `${MAVEN}/${name}/${VERSION}/${name}-${VERSION}.jar`;

async function download(link) {
  const response = await fetch(link);
  if (!response.ok) throw new Error(`${link}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Reads one entry of a zip file (the jar) through its central directory. */
function unzipEntry(zip, wanted) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error('not a zip file');
  let offset = zip.readUInt32LE(end + 16);
  const count = zip.readUInt16LE(end + 10);
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(offset + 10);
    const size = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const local = zip.readUInt32LE(offset + 42);
    const entry = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (wanted(entry)) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new Error(`unsupported zip method ${method}`);
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error('no .txz in the jar');
}

console.log(`Downloading ${url}`);
const jar = await download(url);
if (createHash('sha256').update(jar).digest('hex') !== sha256) {
  throw new Error(`${url}: checksum mismatch`);
}

const txz = join(tmpdir(), `${name}-${VERSION}.txz`);
writeFileSync(
  txz,
  unzipEntry(jar, (entry) => entry.endsWith('.txz')),
);
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
// GNU tar from Git for Windows may come first in PATH and cannot always read xz.
const tar =
  process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
const result = spawnSync(tar, ['-xJf', txz, '-C', dest], { stdio: 'inherit' });
rmSync(txz, { force: true });
if (result.status !== 0) throw new Error(`tar exited with ${result.status}`);
writeFileSync(marker, `${artifact}-${VERSION}\n`);
console.log(`PostgreSQL ${VERSION} (${artifact}) is in ${dest}`);
