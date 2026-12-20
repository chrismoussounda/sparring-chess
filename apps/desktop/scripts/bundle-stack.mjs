// Builds src-tauri/stack, what the installer ships besides Node, Stockfish and PostgreSQL: one
// bundle per service, the migrations, the web build, the Maia model and the native modules the
// bundles leave out, for this machine's platform.
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const stack = fileURLToPath(new URL('../src-tauri/stack', import.meta.url));
const web = join(repo, 'apps/web/dist');
if (!existsSync(join(web, 'index.html'))) {
  console.error(`No web build in ${web}: run pnpm --filter @sparring/web build first`);
  process.exit(1);
}

// Native addons load their .node files relative to their own package, so they stay packages.
// GPU inference only: the models run on the CPU.
const DIRECTML = ['DirectML.dll', 'dxcompiler.dll'];
const NATIVE = ['onnxruntime-node', 'onnxruntime-common', '@node-rs/argon2'];

rmSync(stack, { recursive: true, force: true });
await build({
  entryPoints: {
    api: join(repo, 'apps/api/src/server.ts'),
    worker: join(repo, 'apps/worker/src/index.ts'),
    migrate: join(repo, 'packages/db/src/migrate.ts'),
    maia3: join(repo, 'packages/engine/src/maia3Serve.ts'),
  },
  outdir: join(stack, 'app'),
  outExtension: { '.js': '.mjs' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node24',
  external: NATIVE,
  // CommonJS dependencies inside an ESM bundle still call require.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: 'warning',
});

// migrate.ts reads ../migrations next to its own file.
cpSync(join(repo, 'packages/db/migrations'), join(stack, 'migrations'), { recursive: true });
cpSync(web, join(stack, 'web'), { recursive: true });

// Node's own lookup, without require.resolve: some packages do not export their package.json.
function packageDir(from, name) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate);
    if (dirname(dir) === dir) return null;
  }
}

const engine = join(repo, 'packages/engine');
mkdirSync(join(stack, 'models'));
cpSync(
  join(packageDir(engine, 'maia3-js'), 'models/maia3_5m.onnx'),
  join(stack, 'models/maia3_5m.onnx'),
);

function copyPackage(from, name, keep = () => true) {
  const dir = packageDir(from, name);
  if (!dir) throw new Error(`${name} is not installed`);
  cpSync(dir, join(stack, 'node_modules', name), {
    recursive: true,
    filter: (path) => {
      const parts = path.slice(dir.length + 1).split(sep);
      return !parts.includes('node_modules') && (path === dir || keep(parts));
    },
  });
  return dir;
}

const onnx = copyPackage(engine, 'onnxruntime-node', (parts) =>
  parts[0] === 'bin'
    ? !DIRECTML.includes(parts.at(-1)) &&
      [undefined, 'napi-v6', process.platform, process.arch].every(
        (want, i) => i >= parts.length || want === undefined || parts[i] === want,
      )
    : ['package.json', 'LICENSE', 'dist'].includes(parts[0]),
);
copyPackage(onnx, 'onnxruntime-common');

const argon2 = copyPackage(join(repo, 'apps/api'), '@node-rs/argon2');
const { optionalDependencies } = JSON.parse(readFileSync(join(argon2, 'package.json'), 'utf8'));
// The bundled Node is a glibc build, and linuxdeploy fails on musl binaries it cannot ldd.
const builds = Object.keys(optionalDependencies).filter(
  (name) => !name.endsWith('-musl') && packageDir(argon2, name),
);
if (builds.length === 0) throw new Error('no @node-rs/argon2 build for this platform');
for (const name of builds) copyPackage(argon2, name);

console.log(`Stack is in ${stack}`);
