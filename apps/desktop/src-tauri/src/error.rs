use std::io;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{context}: {source}")]
    Io {
        context: String,
        #[source]
        source: io::Error,
    },
    #[error("the system keychain refused {0}: {1}")]
    Keychain(&'static str, keyring::Error),
    #[error("{0} exited with {1}")]
    Failed(String, std::process::ExitStatus),
    #[error("{0} was not ready after {1} s")]
    Timeout(String, u64),
    #[error("{0} was not started: the app is closing")]
    Stopping(String),
    #[error("PostgreSQL does not run with administrator rights")]
    Elevated,
    #[error("{0} stopped and will not restart: see its log")]
    GaveUp(String),
}

pub type Result<T> = std::result::Result<T, Error>;

pub trait Context<T> {
    fn context(self, context: impl FnOnce() -> String) -> Result<T>;
}

impl<T> Context<T> for io::Result<T> {
    fn context(self, context: impl FnOnce() -> String) -> Result<T> {
        self.map_err(|source| Error::Io {
            context: context(),
            source,
        })
    }
}
