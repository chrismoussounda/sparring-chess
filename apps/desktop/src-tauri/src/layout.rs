use std::path::{Path, PathBuf};

pub struct Entry {
    pub cwd: PathBuf,
    pub args: Vec<String>,
}

impl Entry {
    fn new(cwd: PathBuf, args: &[&str]) -> Self {
        Self {
            cwd,
            args: args.iter().map(|arg| arg.to_string()).collect(),
        }
    }
}

/// Where the pieces the app starts are found: the repository's own builds in development, the
/// installed stack and sidecars in a release.
pub struct Layout {
    pub node: PathBuf,
    pub postgres_bin: PathBuf,
    pub stockfish: PathBuf,
    pub web_dir: PathBuf,
    pub maia_model: Option<PathBuf>,
    pub api: Entry,
    pub worker: Entry,
    pub migrate: Entry,
    pub maia: Entry,
}

impl Layout {
    pub fn dev() -> Self {
        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let repo = manifest.join("../../..");
        let repo = dunce(repo.canonicalize().unwrap_or(repo));
        Self {
            node: PathBuf::from("node"),
            postgres_bin: dunce(manifest.join("binaries/postgres/bin")),
            stockfish: repo
                .join(".engines")
                .join(format!("stockfish{}", std::env::consts::EXE_SUFFIX)),
            web_dir: repo.join("apps/web/dist"),
            maia_model: None,
            api: Entry::new(repo.join("apps/api"), &["dist/server.js"]),
            worker: Entry::new(repo.join("apps/worker"), &["dist/index.js"]),
            migrate: Entry::new(
                repo.join("packages/db"),
                &["--import", "tsx", "src/migrate.ts"],
            ),
            maia: Entry::new(
                repo.join("packages/engine"),
                &["--import", "tsx", "src/maia3Serve.ts"],
            ),
        }
    }

    /// Tauri puts the sidecars beside the executable, without their target triple, and the
    /// resources under `resources`.
    pub fn packaged(resources: &Path, exe_dir: &Path) -> Self {
        let resources = dunce(resources.to_path_buf());
        let exe_dir = dunce(exe_dir.to_path_buf());
        let stack = resources.join("stack");
        let app = |name: &str| Entry::new(stack.clone(), &[&format!("app/{name}.mjs")]);
        Self {
            node: exe_dir.join(format!("sparring-node{}", std::env::consts::EXE_SUFFIX)),
            postgres_bin: resources.join("postgres/bin"),
            stockfish: exe_dir.join(format!(
                "{}{}",
                stockfish_build(),
                std::env::consts::EXE_SUFFIX
            )),
            web_dir: stack.join("web"),
            maia_model: Some(stack.join("models/maia3_5m.onnx")),
            api: app("api"),
            worker: app("worker"),
            migrate: app("migrate"),
            maia: app("maia3"),
        }
    }
}

/// The AVX2 (Arm: dot product) build crashes on CPUs without it; the other one runs anywhere,
/// slower.
fn stockfish_build() -> &'static str {
    #[cfg(target_arch = "x86_64")]
    if !std::is_x86_feature_detected!("avx2") {
        return "sparring-stockfish";
    }
    #[cfg(target_arch = "aarch64")]
    if !std::arch::is_aarch64_feature_detected!("dotprod") {
        return "sparring-stockfish";
    }
    "sparring-stockfish-fast"
}

/// Node and PostgreSQL do not take Windows' `\\?\` verbatim paths that canonicalize returns.
fn dunce(path: PathBuf) -> PathBuf {
    match path.to_str().and_then(|p| p.strip_prefix(r"\\?\")) {
        Some(plain) => PathBuf::from(plain),
        None => path,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_repository() {
        let layout = Layout::dev();
        assert!(layout.api.cwd.join("../../pnpm-workspace.yaml").exists());
        assert!(!layout.api.cwd.to_string_lossy().starts_with(r"\\?\"));
    }

    #[test]
    fn places_the_installed_pieces() {
        let layout = Layout::packaged(Path::new("/opt/sparring"), Path::new("/usr/bin"));
        assert_eq!(layout.api.cwd, Path::new("/opt/sparring/stack"));
        assert_eq!(layout.migrate.args, ["app/migrate.mjs"]);
        assert_eq!(layout.postgres_bin, Path::new("/opt/sparring/postgres/bin"));
        assert!(layout.stockfish.starts_with("/usr/bin"));
    }
}
