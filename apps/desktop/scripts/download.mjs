import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const TARGET = `${process.platform}-${process.arch}`;

export const TRIPLES = {
  'win32-x64': 'x86_64-pc-windows-msvc',
  'darwin-x64': 'x86_64-apple-darwin',
  'darwin-arm64': 'aarch64-apple-darwin',
  'linux-x64': 'x86_64-unknown-linux-gnu',
  'linux-arm64': 'aarch64-unknown-linux-gnu',
};

export function pick(table, what) {
  const entry = table[TARGET];
  if (!entry) {
    console.error(`No ${what} for ${TARGET}`);
    process.exit(1);
  }
  return entry;
}

export async function download(url, sha256) {
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(data).digest('hex') !== sha256) {
    throw new Error(`${url}: checksum mismatch`);
  }
  return data;
}

export function untar(archive, dest) {
  // GNU tar from Git for Windows may come first in PATH and reads neither zip nor always xz.
  const tar =
    process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  const result = spawnSync(tar, ['-xf', archive, '-C', dest], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`tar exited with ${result.status}`);
}
