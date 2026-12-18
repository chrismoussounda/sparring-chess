use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::error::{Context, Result};

const KEPT: usize = 3;

fn path(dir: &Path, name: &str, generation: usize) -> PathBuf {
    match generation {
        0 => dir.join(format!("{name}.log")),
        n => dir.join(format!("{name}.{n}.log")),
    }
}

/// Moves the last runs' logs aside, keeping the newest `KEPT` files of `name`.
pub fn rotate(dir: &Path, name: &str) -> Result<()> {
    fs::create_dir_all(dir).context(|| format!("cannot create {}", dir.display()))?;
    for generation in (0..KEPT - 1).rev() {
        let from = path(dir, name, generation);
        if from.exists() {
            let to = path(dir, name, generation + 1);
            fs::rename(&from, &to).context(|| format!("cannot rotate {}", from.display()))?;
        }
    }
    Ok(())
}

/// The log of this run, appended to when a process restarts.
pub fn open(dir: &Path, name: &str) -> Result<File> {
    let file = path(dir, name, 0);
    OpenOptions::new()
        .create(true)
        .append(true)
        .open(&file)
        .context(|| format!("cannot open {}", file.display()))
}

pub fn note(dir: &Path, name: &str, line: &str) -> Result<()> {
    fs::create_dir_all(dir).context(|| format!("cannot create {}", dir.display()))?;
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
    writeln!(open(dir, name)?, "{seconds} {line}")
        .context(|| format!("cannot write the {name} log"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_last_three_runs() {
        let dir = std::env::temp_dir().join(format!("sparring-logs-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        for run in 0..5 {
            rotate(&dir, "api").unwrap();
            write!(open(&dir, "api").unwrap(), "run {run}").unwrap();
        }
        let read = |generation| fs::read_to_string(path(&dir, "api", generation)).unwrap();
        assert_eq!(read(0), "run 4");
        assert_eq!(read(1), "run 3");
        assert_eq!(read(2), "run 2");
        assert!(!path(&dir, "api", 3).exists());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn notes_stamped_lines() {
        let dir = std::env::temp_dir().join(format!("sparring-notes-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        note(&dir, "app", "first").unwrap();
        note(&dir, "app", "second").unwrap();
        let text = fs::read_to_string(path(&dir, "app", 0)).unwrap();
        let lines: Vec<_> = text.lines().collect();
        assert_eq!(lines.len(), 2);
        assert!(lines[1].ends_with(" second"));
        assert!(lines[0].split(' ').next().unwrap().parse::<u64>().unwrap() > 0);
        fs::remove_dir_all(&dir).unwrap();
    }
}
