use std::fs;
use std::io::Write;
use std::path::PathBuf;

use rand::RngExt;

use crate::error::{Context, Error, Result};

/// Secrets live in the system keychain. Where there is none (a Linux session without a Secret
/// Service), or it refuses access, they go to files only the user can read, and stay there.
pub struct Secrets {
    dir: PathBuf,
    service: String,
}

fn unavailable(err: &keyring::Error) -> bool {
    matches!(
        err,
        keyring::Error::NoDefaultStore
            | keyring::Error::NoStorageAccess(_)
            | keyring::Error::PlatformFailure(_)
    )
}

impl Secrets {
    pub fn new(dir: PathBuf, service: &str) -> Self {
        Self {
            dir,
            service: service.into(),
        }
    }

    pub fn get(&self, name: &'static str) -> Result<Option<String>> {
        let file = self.dir.join(name);
        if file.exists() {
            let value =
                fs::read_to_string(&file).context(|| format!("cannot read {}", file.display()))?;
            return Ok(Some(value.trim().to_string()));
        }
        let found = keyring::Entry::new(&self.service, name).and_then(|entry| entry.get_password());
        match found {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(err) if unavailable(&err) => Ok(None),
            Err(err) => Err(Error::Keychain(name, err)),
        }
    }

    pub fn store(&self, name: &'static str, value: &str) -> Result<()> {
        let stored =
            keyring::Entry::new(&self.service, name).and_then(|entry| entry.set_password(value));
        match stored {
            Ok(()) => Ok(()),
            Err(err) if unavailable(&err) => self.store_file(name, value),
            Err(err) => Err(Error::Keychain(name, err)),
        }
    }

    pub fn get_or_create(&self, name: &'static str) -> Result<String> {
        if let Some(value) = self.get(name)? {
            return Ok(value);
        }
        let value = random_hex(32);
        self.store(name, &value)?;
        Ok(value)
    }

    fn store_file(&self, name: &str, value: &str) -> Result<()> {
        fs::create_dir_all(&self.dir)
            .context(|| format!("cannot create {}", self.dir.display()))?;
        let file = self.dir.join(name);
        let mut options = fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        options
            .open(&file)
            .and_then(|mut out| out.write_all(value.as_bytes()))
            .context(|| format!("cannot write {}", file.display()))
    }
}

pub fn random_hex(bytes: usize) -> String {
    let mut rng = rand::rng();
    (0..bytes)
        .map(|_| format!("{:02x}", rng.random::<u8>()))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn makes_hex_of_the_asked_length() {
        let hex = random_hex(32);
        assert_eq!(hex.len(), 64);
        assert!(hex.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(hex, random_hex(32));
    }

    #[test]
    fn a_secret_in_a_file_wins_over_the_keychain() {
        let dir = std::env::temp_dir().join(format!("sparring-secrets-{}", random_hex(4)));
        let secrets = Secrets::new(dir.clone(), "app.sparring.desktop.test");
        secrets.store_file("test-file-secret", "from-file").unwrap();
        assert_eq!(
            secrets.get("test-file-secret").unwrap().as_deref(),
            Some("from-file")
        );
        fs::remove_dir_all(dir).unwrap();
    }
}
