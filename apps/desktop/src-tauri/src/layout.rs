use std::path::PathBuf;

/// Where the pieces the app starts are found. Only the development layout exists so far: the
/// repository's own builds, run with the system's Node.
pub struct Layout {
    pub node: PathBuf,
    pub repo: PathBuf,
    pub postgres_bin: PathBuf,
}

impl Layout {
    pub fn dev() -> Self {
        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let repo = manifest.join("../../..");
        let repo = dunce(repo.canonicalize().unwrap_or(repo));
        Self {
            node: PathBuf::from("node"),
            postgres_bin: dunce(manifest.join("binaries/postgres/bin")),
            repo,
        }
    }

    pub fn api_dir(&self) -> PathBuf {
        self.repo.join("apps/api")
    }

    pub fn worker_dir(&self) -> PathBuf {
        self.repo.join("apps/worker")
    }

    pub fn db_dir(&self) -> PathBuf {
        self.repo.join("packages/db")
    }

    pub fn engine_dir(&self) -> PathBuf {
        self.repo.join("packages/engine")
    }

    pub fn web_dir(&self) -> PathBuf {
        self.repo.join("apps/web/dist")
    }

    pub fn stockfish(&self) -> PathBuf {
        self.repo
            .join(".engines")
            .join(format!("stockfish{}", std::env::consts::EXE_SUFFIX))
    }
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
        assert!(layout.repo.join("pnpm-workspace.yaml").exists());
        assert!(!layout.repo.to_string_lossy().starts_with(r"\\?\"));
    }
}
