use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};
use std::time::{Duration, Instant};

use crate::elevation::is_elevated;
use crate::error::{Context, Error, Result};
use crate::layout::{Entry, Layout};
use crate::logs;
use crate::ports::{free_port, free_ports, sticky_port};
use crate::postgres::Postgres;
use crate::secrets::{Secrets, random_hex};
use crate::supervisor::{Spec, Supervisor};

/// The API alone took 47 s on a laptop short of memory.
const READY_TIMEOUT: Duration = Duration::from_secs(180);
const STOP_TIMEOUT: Duration = Duration::from_secs(10);

/// Stoppable from the moment it exists, so quitting while it starts still shuts the database
/// down cleanly.
pub struct Stack {
    supervisor: Supervisor,
    postgres: Postgres,
    maia_ports: [u16; 2],
    stopped: AtomicBool,
}

fn node_spec(layout: &Layout, name: &str, entry: &Entry, env: Vec<(String, String)>) -> Spec {
    Spec {
        name: name.into(),
        program: layout.node.clone(),
        args: entry.args.iter().map(Into::into).collect(),
        env,
        cwd: entry.cwd.clone(),
    }
}

fn migrate(layout: &Layout, database_url: &str, log_dir: &Path) -> Result<()> {
    logs::rotate(log_dir, "migrate")?;
    let out = logs::open(log_dir, "migrate")?;
    let err = out
        .try_clone()
        .context(|| "cannot open the migrate log".into())?;
    let mut command = Command::new(&layout.node);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let status = command
        .args(&layout.migrate.args)
        .current_dir(&layout.migrate.cwd)
        .env("DATABASE_URL", database_url)
        .stdout(out)
        .stderr(err)
        .status()
        .context(|| "cannot run the migrations".into())?;
    if !status.success() {
        return Err(Error::Failed("the migrations".into(), status));
    }
    Ok(())
}

/// Any answer, even 503 for a missing engine, means the service is listening. Fails at once when
/// the supervisor gave up on a process.
fn wait_http(supervisor: &Supervisor, name: &str, url: &str, timeout: Duration) -> Result<()> {
    let agent = ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(2)))
        .build()
        .new_agent();
    let started = Instant::now();
    while agent.get(url).call().is_err() {
        if let Some(name) = supervisor.given_up() {
            return Err(Error::GaveUp(name));
        }
        if started.elapsed() > timeout {
            return Err(Error::Timeout(name.into(), timeout.as_secs()));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Ok(())
}

/// Measured on a 22-thread laptop: 8 engines analyse 88% as fast as 21, which only heat the CPU
/// once it hits its power limit.
fn batch_engines(threads: usize) -> usize {
    (threads / 2).clamp(1, 8)
}

/// The website whose accounts the app connects to, set when the app is built. Without it the app
/// stays on this computer only.
fn site_url() -> Option<String> {
    let built = option_env!("SPARRING_SITE_URL").map(String::from);
    let site = if cfg!(debug_assertions) {
        std::env::var("SPARRING_SITE_URL").ok().or(built)
    } else {
        built
    };
    site.filter(|url| !url.is_empty())
}

fn start_maia(supervisor: &Supervisor, layout: &Layout, name: &str, port: u16) -> Result<String> {
    let mut env = vec![("MAIA3_PORT".into(), port.to_string())];
    if let Some(model) = &layout.maia_model {
        env.push(("MAIA3_MODEL_PATH".into(), model.display().to_string()));
    }
    supervisor.start(node_spec(layout, name, &layout.maia, env))?;
    Ok(format!("http://127.0.0.1:{port}"))
}

impl Stack {
    pub fn new(
        layout: &Layout,
        data_dir: &Path,
        on_give_up: impl Fn(&str) + Send + Sync + 'static,
    ) -> Result<Self> {
        let log_dir = data_dir.join("logs");
        std::fs::create_dir_all(&log_dir)
            .context(|| format!("cannot create {}", log_dir.display()))?;
        let [live, batch] = free_ports()?;
        Ok(Self {
            supervisor: Supervisor::new(log_dir, on_give_up),
            postgres: Postgres {
                bin: layout.postgres_bin.clone(),
                data: data_dir.join("postgres"),
                port: AtomicU16::new(0),
            },
            maia_ports: [live, batch],
            stopped: AtomicBool::new(false),
        })
    }

    pub fn start(
        &self,
        layout: &Layout,
        data_dir: &Path,
        keychain: &str,
        status: &dyn Fn(&str, f32),
    ) -> Result<String> {
        let log_dir = data_dir.join("logs");
        if is_elevated() {
            return Err(Error::Elevated);
        }
        let secrets = Secrets::new(data_dir.join("secrets"), keychain);
        let session_secret = secrets.get_or_create("session")?;
        let lichess_key = secrets.get_or_create("lichess")?;
        let (supervisor, postgres) = (&self.supervisor, &self.postgres);

        // One process each for the API and the worker: with a shared model, or two models in one
        // process, a live move waited up to ~2.6 s behind analysis batches; the API allows 3 s.
        let [live, batch] = self.maia_ports;
        let maia_live = start_maia(supervisor, layout, "maia3-live", live)?;
        let maia_batch = start_maia(supervisor, layout, "maia3-batch", batch)?;

        status(
            if !postgres.is_initialised() {
                "database-create"
            } else if postgres.was_stopped_uncleanly() {
                "database-recover"
            } else {
                "database-start"
            },
            0.1,
        );
        postgres.stop_orphan()?;
        // Stored only once the cluster has it: a password stored first and never applied would
        // lock the app out of its own data for good.
        let password = match secrets.get("postgres")? {
            Some(password) => password,
            None => {
                let password = random_hex(32);
                if postgres.is_initialised() {
                    postgres.reset_password(&password, &log_dir)?;
                } else {
                    postgres.init(&password, &log_dir)?;
                }
                secrets.store("postgres", &password)?;
                password
            }
        };
        postgres.init(&password, &log_dir)?;
        let port = loop {
            let port = free_port()?;
            if !self.maia_ports.contains(&port) {
                break port;
            }
        };
        postgres.port.store(port, Ordering::SeqCst);
        supervisor.start(postgres.spec())?;
        postgres.wait_ready(READY_TIMEOUT)?;
        let database_url = postgres.url(&password);

        status("migrate", 0.4);
        migrate(layout, &database_url, &log_dir)?;

        status("server", 0.6);
        wait_http(
            supervisor,
            "maia3-live",
            &format!("{maia_live}/health"),
            READY_TIMEOUT,
        )?;
        wait_http(
            supervisor,
            "maia3-batch",
            &format!("{maia_batch}/health"),
            READY_TIMEOUT,
        )?;
        let api_port = sticky_port(&data_dir.join("api-port"))?;
        let origin = format!("http://127.0.0.1:{api_port}");
        let stockfish = layout.stockfish.display().to_string();
        let shared = [
            ("NODE_ENV", "production".to_string()),
            ("DATABASE_URL", database_url),
            ("STOCKFISH_PATH", stockfish),
        ];
        let env = |extra: Vec<(&str, String)>| {
            shared
                .iter()
                .cloned()
                .chain(extra)
                .map(|(k, v)| (k.to_string(), v))
                .collect::<Vec<_>>()
        };
        let mut entry = format!("{origin}/");
        let mut online = Vec::new();
        if let Some(site) = site_url() {
            let window_key = random_hex(32);
            entry = format!("{origin}/api/online/enter?key={window_key}");
            online = vec![
                ("ONLINE_URL", site),
                (
                    "ONLINE_TOKEN_FILE",
                    data_dir.join("online.token").display().to_string(),
                ),
                ("ONLINE_TOKEN_KEY", secrets.get_or_create("online")?),
                ("WINDOW_KEY", window_key),
            ];
        }
        let mut api_env = vec![
            ("API_HOST", "127.0.0.1".into()),
            ("API_PORT", api_port.to_string()),
            ("WEB_ORIGIN", origin.clone()),
            ("WEB_DIR", layout.web_dir.display().to_string()),
            ("SESSION_SECRET", session_secret),
            ("TRUST_PROXY", "false".into()),
            ("MAIA3_URL", maia_live),
            (
                "LICHESS_TOKEN_FILE",
                data_dir.join("lichess.token").display().to_string(),
            ),
            ("LICHESS_TOKEN_KEY", lichess_key),
        ];
        api_env.extend(online);
        supervisor.start(node_spec(layout, "api", &layout.api, env(api_env)))?;
        wait_http(
            supervisor,
            "the API",
            &format!("{origin}/api/health"),
            READY_TIMEOUT,
        )?;
        status("worker", 0.9);

        let threads = std::thread::available_parallelism().map_or(2, |n| n.get());
        supervisor.start(node_spec(
            layout,
            "worker",
            &layout.worker,
            env(vec![
                ("ENGINE_POOL_BATCH", batch_engines(threads).to_string()),
                ("MAIA3_URL", maia_batch),
            ]),
        ))?;

        Ok(entry)
    }

    /// Worker, API, then the database, which gets the time to write its data out.
    pub fn stop(&self) {
        if self.stopped.swap(true, Ordering::SeqCst) {
            return;
        }
        self.supervisor.stop_restarts();
        self.supervisor.kill("worker");
        self.supervisor.kill("api");
        let _ = self.postgres.stop();
        self.supervisor.wait_or_kill("postgres", STOP_TIMEOUT);
        self.supervisor.kill_all();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waiting_ends_when_a_process_was_given_up() {
        let dir = std::env::temp_dir().join(format!("sparring-wait-{}", std::process::id()));
        let supervisor = Supervisor::new(dir.clone(), |_| {});
        #[cfg(windows)]
        let (program, flag) = ("cmd", "/C");
        #[cfg(unix)]
        let (program, flag) = ("sh", "-c");
        let spec = Spec {
            name: "crasher".into(),
            program: program.into(),
            args: vec![flag.into(), "exit 1".into()],
            env: Vec::new(),
            cwd: std::env::temp_dir(),
        };
        supervisor.start(spec).unwrap();
        let url = format!("http://127.0.0.1:{}/", free_port().unwrap());
        let waited = wait_http(&supervisor, "nothing", &url, Duration::from_secs(60));
        assert!(matches!(waited, Err(Error::GaveUp(name)) if name == "crasher"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn batch_engines_use_half_the_threads_up_to_eight() {
        assert_eq!(batch_engines(1), 1);
        assert_eq!(batch_engines(4), 2);
        assert_eq!(batch_engines(8), 4);
        assert_eq!(batch_engines(22), 8);
    }
}
