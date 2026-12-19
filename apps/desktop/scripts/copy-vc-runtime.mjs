// PostgreSQL, onnxruntime and argon2 link the Visual C++ runtime, which a fresh Windows may lack
// and an offline install cannot fetch. Microsoft allows these DLLs beside the programs that use
// them: they go to src-tauri/binaries/vc-runtime (installed beside the app's node.exe) and PostgreSQL's bin.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') process.exit(0);

const DLLS = ['vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll', 'msvcp140_1.dll'];

const vswhere = join(
  process.env['ProgramFiles(x86)'],
  'Microsoft Visual Studio/Installer/vswhere.exe',
);
const found = spawnSync(
  vswhere,
  [
    '-latest',
    '-products',
    '*',
    '-requires',
    'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
    '-property',
    'installationPath',
  ],
  { encoding: 'utf8' },
);
const vs = found.stdout?.trim();
if (!vs) throw new Error('No Visual Studio with the C++ tools: install the VS Build Tools');
const redist = join(vs, 'VC/Redist/MSVC');
const version = readdirSync(redist)
  .filter((name) => /^\d+\.\d+\.\d+$/.test(name))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  .at(-1);
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
const crt = readdirSync(join(redist, version, arch)).find((name) =>
  /^Microsoft\.VC\d+\.CRT$/.test(name),
);
const from = join(redist, version, arch, crt);

const binaries = fileURLToPath(new URL('../src-tauri/binaries', import.meta.url));
const targets = [join(binaries, 'vc-runtime'), join(binaries, 'postgres/bin')];
if (!existsSync(targets[1])) throw new Error('Run fetch-postgres.mjs first');
for (const dir of targets) {
  mkdirSync(dir, { recursive: true });
  for (const dll of DLLS) copyFileSync(join(from, dll), join(dir, dll));
}
console.log(`Visual C++ runtime ${version} copied from ${from}`);
