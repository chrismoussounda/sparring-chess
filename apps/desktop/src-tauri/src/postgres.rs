use std::fs;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU16, Ordering};
use std::thread;
use std::time::{Duration, Instant};

use crate::error::{Context, Error, Result};
use crate::logs;
use crate::supervisor::Spec;

pub const USER: &str = "sparring";
pub const DATABASE: &str = "sparring";
const STOP_TIMEOUT_S: u64 = 20;

/// The embedded PostgreSQL: binaries from zonky, one data folder in the app data.
pub struct Postgres {
    pub bin: PathBuf,
    pub data: PathBuf,
    /// Chosen right before the server starts, so no other program takes it in between.
    pub port: AtomicU16,
}

fn exe(bin: &Path, name: &str) -> PathBuf {
    bin.join(format!("{name}{}", std::env::consts::EXE_SUFFIX))
}

fn hidden(program: PathBuf) -> Command {
    #[cfg_attr(not(windows), allow(unused_mut))]
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

fn run(mut command: Command, what: &str, log: &Path) -> Result<()> {
    let out = logs::open(log.parent().unwrap(), "postgres-init")?;
    let err = out
        .try_clone()
        .context(|| format!("cannot open {}", log.display()))?;
    let status = command
        .stdout(out)
        .stderr(err)
        .status()
        .context(|| format!("cannot run {what}"))?;
    if !status.success() {
        return Err(Error::Failed(what.into(), status));
    }
    Ok(())
}

impl Postgres {
    pub fn url(&self, password: &str) -> String {
        format!(
            "postgres://{USER}:{password}@127.0.0.1:{}/{DATABASE}",
            self.port()
        )
    }

    pub fn port(&self) -> u16 {
        self.port.load(Ordering::SeqCst)
    }

    /// A server left running by a crashed app holds the data folder and its old port: it answers
    /// on the port its postmaster.pid names, and is stopped before anything else touches the data.
    pub fn stop_orphan(&self) -> Result<()> {
        let port = fs::read_to_string(self.data.join("postmaster.pid"))
            .ok()
            .and_then(|pid| pid.lines().nth(3)?.trim().parse::<u16>().ok());
        match port {
            Some(port) if probe(port) != Probe::NoAnswer => self.stop(),
            _ => Ok(()),
        }
    }

    /// The server removes postmaster.pid on a clean shutdown; left over, it will recover first.
    pub fn was_stopped_uncleanly(&self) -> bool {
        self.data.join("postmaster.pid").exists()
    }

    pub fn is_initialised(&self) -> bool {
        self.data.join("PG_VERSION").exists()
    }

    /// Creates the cluster and its database on first run. Built next to the data folder and moved
    /// in place at the end, so an interrupted first run starts over instead of leaving half a cluster.
    pub fn init(&self, password: &str, log_dir: &Path) -> Result<()> {
        if self.is_initialised() {
            return Ok(());
        }
        let log = log_dir.join("postgres-init.log");
        logs::rotate(log_dir, "postgres-init")?;
        let building = self.data.with_extension("init");
        let _ = fs::remove_dir_all(&building);
        let pwfile = self.data.with_extension("pw");
        fs::write(&pwfile, password).context(|| format!("cannot write {}", pwfile.display()))?;
        let mut initdb = hidden(exe(&self.bin, "initdb"));
        initdb
            .arg("-D")
            .arg(&building)
            .args(["-U", USER, "-E", "UTF8", "-A", "scram-sha-256"])
            .args([
                "--no-locale",
                "--locale-provider=builtin",
                "--builtin-locale=C.UTF-8",
            ])
            .arg(format!("--pwfile={}", pwfile.display()));
        let result = run(initdb, "initdb", &log);
        let _ = fs::remove_file(&pwfile);
        result?;

        self.single(&building, &format!("CREATE DATABASE {DATABASE};"), log_dir)?;
        fs::rename(&building, &self.data)
            .context(|| format!("cannot move the new cluster to {}", self.data.display()))
    }

    /// Gives the role a new password when the keychain lost the old one: the cluster keeps the
    /// password it was created with, and only the files' owner can still get in.
    pub fn reset_password(&self, password: &str, log_dir: &Path) -> Result<()> {
        logs::rotate(log_dir, "postgres-init")?;
        self.single(
            &self.data,
            &format!("ALTER ROLE {USER} PASSWORD '{password}';"),
            log_dir,
        )
    }

    /// Runs one statement in single-user mode, with the server stopped. Without exit_on_error a
    /// failed statement still exits 0: initdb passes it for the same reason.
    fn single(&self, data: &Path, sql: &str, log_dir: &Path) -> Result<()> {
        let out = logs::open(log_dir, "postgres-init")?;
        let err = out
            .try_clone()
            .context(|| "cannot open the init log".into())?;
        let mut child = hidden(exe(&self.bin, "postgres"))
            .args(["--single", "-c", "exit_on_error=true", "-D"])
            .arg(data)
            .arg("postgres")
            .stdin(Stdio::piped())
            .stdout(out)
            .stderr(err)
            .spawn()
            .context(|| "cannot run postgres --single".into())?;
        child
            .stdin
            .take()
            .unwrap()
            .write_all(format!("{sql}\n").as_bytes())
            .context(|| "cannot write to postgres --single".into())?;
        let status = child
            .wait()
            .context(|| "cannot run postgres --single".into())?;
        if !status.success() {
            return Err(Error::Failed("postgres --single".into(), status));
        }
        Ok(())
    }

    pub fn spec(&self) -> Spec {
        Spec {
            name: "postgres".into(),
            program: exe(&self.bin, "postgres"),
            args: vec![
                "-D".into(),
                self.data.clone().into(),
                "-p".into(),
                self.port().to_string().into(),
                "-c".into(),
                "listen_addresses=127.0.0.1".into(),
            ],
            env: Vec::new(),
            cwd: self.data.clone(),
        }
    }

    #[cfg(test)]
    fn is_ready(&self) -> bool {
        probe(self.port()) == Probe::Ready
    }

    /// Asks the server itself, as pg_isready does: postmaster.pid can still say "ready" from a
    /// killed run, and during crash recovery the server answers but refuses sessions. `timeout`
    /// only counts while the server does not answer: crash recovery can take hours, and
    /// PostgreSQL's own service files start it without a time limit for that reason.
    pub fn wait_ready(&self, timeout: Duration) -> Result<()> {
        let mut silent_since = Instant::now();
        loop {
            match probe(self.port()) {
                Probe::Ready => return Ok(()),
                Probe::Starting => silent_since = Instant::now(),
                Probe::NoAnswer if silent_since.elapsed() > timeout => {
                    return Err(Error::Timeout("the database".into(), timeout.as_secs()));
                }
                Probe::NoAnswer => {}
            }
            thread::sleep(Duration::from_millis(100));
        }
    }

    /// A fast shutdown: open transactions roll back, the data is written out.
    pub fn stop(&self) -> Result<()> {
        let status = hidden(exe(&self.bin, "pg_ctl"))
            .args([
                "stop",
                "-m",
                "fast",
                "-w",
                "-t",
                &STOP_TIMEOUT_S.to_string(),
                "-D",
            ])
            .arg(&self.data)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .context(|| "cannot run pg_ctl stop".into())?;
        if !status.success() {
            return Err(Error::Failed("pg_ctl stop".into(), status));
        }
        Ok(())
    }
}

#[derive(Debug, PartialEq, Eq)]
enum Probe {
    Ready,
    Starting,
    NoAnswer,
}

/// SQLSTATE the server sends while it starts, recovers or shuts down.
const CANNOT_CONNECT_NOW: &str = "57P03";
const PROBE_TIMEOUT: Duration = Duration::from_secs(2);

/// Sends a protocol 3.0 startup message and reads the first reply. An authentication request, or
/// an error other than 57P03 (such as a wrong password), means the server takes sessions; any
/// other reply is not PostgreSQL.
fn probe(port: u16) -> Probe {
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&address, PROBE_TIMEOUT) else {
        return Probe::NoAnswer;
    };
    let _ = stream.set_read_timeout(Some(PROBE_TIMEOUT));
    let _ = stream.set_write_timeout(Some(PROBE_TIMEOUT));
    let mut body = Vec::new();
    body.extend_from_slice(&196_608u32.to_be_bytes());
    for part in ["user", USER, "database", DATABASE] {
        body.extend_from_slice(part.as_bytes());
        body.push(0);
    }
    body.push(0);
    let mut message = ((body.len() + 4) as u32).to_be_bytes().to_vec();
    message.extend_from_slice(&body);
    if stream.write_all(&message).is_err() {
        return Probe::NoAnswer;
    }
    let mut header = [0u8; 5];
    if stream.read_exact(&mut header).is_err() {
        return Probe::NoAnswer;
    }
    match header[0] {
        b'R' => return Probe::Ready,
        b'E' => {}
        _ => return Probe::NoAnswer,
    }
    let length = u32::from_be_bytes([header[1], header[2], header[3], header[4]]) as usize;
    let mut fields = vec![0u8; length.saturating_sub(4).min(64 * 1024)];
    if stream.read_exact(&mut fields).is_err() {
        return Probe::NoAnswer;
    }
    if sqlstate(&fields).as_deref() == Some(CANNOT_CONNECT_NOW) {
        Probe::Starting
    } else {
        Probe::Ready
    }
}

/// The C field of an ErrorResponse body: (code byte, NUL-terminated text) pairs, then a NUL.
fn sqlstate(fields: &[u8]) -> Option<String> {
    let mut rest = fields;
    while let Some((&code, tail)) = rest.split_first() {
        if code == 0 {
            break;
        }
        let end = tail.iter().position(|&b| b == 0)?;
        if code == b'C' {
            return Some(String::from_utf8_lossy(&tail[..end]).into_owned());
        }
        rest = &tail[end + 1..];
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ports::free_port;
    use crate::supervisor::Supervisor;
    use std::net::TcpListener;

    /// The binaries come from `pnpm postgres:fetch`; without them there is nothing to test.
    fn binaries() -> Option<PathBuf> {
        let bin = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries/postgres/bin");
        exe(&bin, "postgres").exists().then_some(bin)
    }

    fn answering(reply: Vec<u8>) -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut length = [0u8; 4];
            stream.read_exact(&mut length).unwrap();
            let mut rest = vec![0u8; u32::from_be_bytes(length) as usize - 4];
            stream.read_exact(&mut rest).unwrap();
            stream.write_all(&reply).unwrap();
        });
        port
    }

    fn error_response(code: &str) -> Vec<u8> {
        let mut fields = Vec::new();
        for (kind, text) in [(b'S', "FATAL"), (b'C', code), (b'M', "message")] {
            fields.push(kind);
            fields.extend_from_slice(text.as_bytes());
            fields.push(0);
        }
        fields.push(0);
        let mut reply = vec![b'E'];
        reply.extend_from_slice(&((fields.len() + 4) as u32).to_be_bytes());
        reply.extend_from_slice(&fields);
        reply
    }

    #[test]
    fn a_server_in_recovery_is_not_ready() {
        assert_eq!(probe(answering(error_response("57P03"))), Probe::Starting);
    }

    #[test]
    fn a_server_asking_for_a_password_is_ready() {
        let sasl = vec![b'R', 0, 0, 0, 8, 0, 0, 0, 10];
        assert_eq!(probe(answering(sasl)), Probe::Ready);
    }

    #[test]
    fn another_program_on_the_port_is_not_ready() {
        assert_eq!(
            probe(answering(b"HTTP/1.1 400 Bad Request\r\n\r\n".to_vec())),
            Probe::NoAnswer
        );
    }

    #[test]
    fn a_server_refusing_the_login_is_ready() {
        assert_eq!(probe(answering(error_response("28P01"))), Probe::Ready);
    }

    #[test]
    fn a_stale_pid_file_is_not_ready() {
        let root = std::env::temp_dir().join(format!("sparring-pg-stale-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        fs::write(
            root.join("postmaster.pid"),
            "1\n/data\n0\n5432\n\n127.0.0.1\n0 0\nready   \n",
        )
        .unwrap();
        let postgres = Postgres {
            bin: PathBuf::new(),
            data: root.clone(),
            port: AtomicU16::new(free_port().unwrap()),
        };
        assert!(!postgres.is_ready());
        assert!(postgres.was_stopped_uncleanly());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn creates_starts_and_stops_a_cluster() {
        let Some(bin) = binaries() else {
            eprintln!("skipped: run pnpm postgres:fetch");
            return;
        };
        let root = std::env::temp_dir().join(format!("sparring-pg-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let logs = root.join("logs");
        let postgres = Postgres {
            bin,
            data: root.join("pg"),
            port: AtomicU16::new(free_port().unwrap()),
        };

        postgres.init("secret", &logs).unwrap();
        assert!(postgres.is_initialised());
        assert!(!root.join("pg.pw").exists());
        postgres.init("secret", &logs).unwrap();

        let supervisor = Supervisor::new(logs.clone(), |_| {});
        supervisor.start(postgres.spec()).unwrap();
        postgres.wait_ready(Duration::from_secs(60)).unwrap();
        TcpStream::connect(("127.0.0.1", postgres.port())).unwrap();
        assert_eq!(
            postgres.url("secret"),
            format!(
                "postgres://sparring:secret@127.0.0.1:{}/sparring",
                postgres.port()
            )
        );

        supervisor.stop_restarts();
        let next_launch = Postgres {
            bin: postgres.bin.clone(),
            data: postgres.data.clone(),
            port: AtomicU16::new(0),
        };
        next_launch.stop_orphan().unwrap();
        supervisor.wait_or_kill("postgres", Duration::from_secs(10));
        next_launch.stop_orphan().unwrap();
        assert!(!postgres.is_ready());
        assert!(!postgres.was_stopped_uncleanly());
        assert!(TcpStream::connect(("127.0.0.1", postgres.port())).is_err());
        drop(supervisor);

        let verifier = |logs: &Path| {
            logs::rotate(logs, "postgres-init").unwrap();
            postgres
                .single(
                    &postgres.data,
                    &format!("SELECT rolpassword FROM pg_authid WHERE rolname = '{USER}';"),
                    logs,
                )
                .unwrap();
            let log = fs::read_to_string(logs.join("postgres-init.log")).unwrap();
            let start = log.find("SCRAM-SHA-256$").expect("a SCRAM verifier");
            log[start..start + 80].to_string()
        };
        let before = verifier(&logs);
        postgres.reset_password("changed", &logs).unwrap();
        assert_ne!(verifier(&logs), before);
        assert!(
            postgres
                .single(&postgres.data, "SELECT * FROM missing;", &logs)
                .is_err()
        );
        fs::remove_dir_all(&root).unwrap();
    }
}
