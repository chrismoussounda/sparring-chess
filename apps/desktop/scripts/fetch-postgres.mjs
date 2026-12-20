// Downloads the zonky PostgreSQL binaries for this machine into src-tauri/binaries/postgres.
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { download, pick, untar } from './download.mjs';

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

const [artifact, sha256] = pick(ARTIFACTS, 'PostgreSQL binaries');

const dest = fileURLToPath(new URL('../src-tauri/binaries/postgres', import.meta.url));
const marker = join(dest, 'VERSION');
if (existsSync(marker) && readFileSync(marker, 'utf8').trim() === `${artifact}-${VERSION}`) {
  console.log(`PostgreSQL ${VERSION} (${artifact}) is already in ${dest}`);
  process.exit(0);
}

const name = `embedded-postgres-binaries-${artifact}`;
const url = `${MAVEN}/${name}/${VERSION}/${name}-${VERSION}.jar`;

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

/**
 * Removes the DLLs in `bin` that the programs the app runs never load (the build carries the
 * tools of a full install). Import names are read as strings, which can only keep too many.
 */
function pruneDlls(bin, programs) {
  const files = new Map(readdirSync(bin).map((name) => [name.toLowerCase(), name]));
  const used = new Set();
  const queue = [...programs];
  while (queue.length > 0) {
    const name = queue.pop().toLowerCase();
    if (used.has(name)) continue;
    used.add(name);
    const text = readFileSync(join(bin, files.get(name))).toString('latin1');
    for (const dll of text.match(/[\w+.-]+\.dll/gi) ?? []) {
      if (files.has(dll.toLowerCase())) queue.push(dll);
    }
  }
  for (const [lower, name] of files) {
    if (lower.endsWith('.dll') && !used.has(lower)) rmSync(join(bin, name));
  }
}

/**
 * Leaves one file per shared library in `lib`, under the soname the programs load: the bundlers
 * copy symlinks as full files, so the ICU data would ship three times. Static and ecpg libraries
 * are for building clients.
 */
function pruneLibs(lib) {
  for (const name of readdirSync(lib)) {
    if (/\.a$|^libecpg|^libpgtypes|^pkgconfig$/.test(name))
      rmSync(join(lib, name), { recursive: true });
  }
  rmSync(join(lib, 'postgresql/pgxs'), { recursive: true, force: true });
  const links = readdirSync(lib).filter((name) => lstatSync(join(lib, name)).isSymbolicLink());
  for (const name of links.filter((name) => name.endsWith('.so'))) rmSync(join(lib, name));
  for (const name of links.filter((name) => !name.endsWith('.so'))) {
    const target = join(lib, readlinkSync(join(lib, name)));
    rmSync(join(lib, name));
    renameSync(target, join(lib, name));
  }
}

const jar = await download(url, sha256);
const txz = join(tmpdir(), `${name}-${VERSION}.txz`);
writeFileSync(
  txz,
  unzipEntry(jar, (entry) => entry.endsWith('.txz')),
);
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
try {
  untar(txz, dest);
} finally {
  rmSync(txz, { force: true });
}
// Server messages stay in English, the app shows its own.
rmSync(join(dest, 'share/locale'), { recursive: true, force: true });
// The app uses no Perl, Python or Tcl functions, and their modules link interpreters a machine may
// lack (the AppImage build fails on them).
for (const entry of readdirSync(dest, { recursive: true })) {
  if (/pl(perl|python|tcl)/i.test(basename(entry))) rmSync(join(dest, entry), { force: true });
}
if (process.platform === 'win32')
  pruneDlls(join(dest, 'bin'), ['initdb.exe', 'pg_ctl.exe', 'postgres.exe']);
if (process.platform === 'linux') pruneLibs(join(dest, 'lib'));
writeFileSync(marker, `${artifact}-${VERSION}\n`);
console.log(`PostgreSQL ${VERSION} (${artifact}) is in ${dest}`);
