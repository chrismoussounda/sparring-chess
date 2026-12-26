use std::ffi::OsString;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use process_wrap::std::*;

use crate::error::{Context, Error, Result};
use crate::logs;

/// More crashes than this within `CRASH_WINDOW` and the process stays down.
const MAX_CRASHES: usize = 3;
const CRASH_WINDOW: Duration = Duration::from_secs(120);
const POLL: Duration = Duration::from_millis(250);

#[derive(Clone, Debug)]
pub struct Spec {
    pub name: String,
    pub program: PathBuf,
    pub args: Vec<OsString>,
    pub env: Vec<(String, String)>,
    pub cwd: PathBuf,
}

struct Proc {
    spec: Spec,
    child: Option<Box<dyn ChildWrapper>>,
    crashes: Vec<Instant>,
    restart_at: Option<Instant>,
    given_up: bool,
}

type GiveUp = Arc<dyn Fn(&str) + Send + Sync>;

/// Starts child processes with their output in a log each, restarts them when they crash, and
/// takes their whole process tree down with it: a Windows job object or a Unix process group.
pub struct Supervisor {
    procs: Arc<Mutex<Vec<Proc>>>,
    stopping: Arc<AtomicBool>,
    log_dir: PathBuf,
}

pub fn backoff(crashes: usize) -> Duration {
    Duration::from_secs(1 << crashes.saturating_sub(1).min(5))
}

fn spawn(spec: &Spec, log_dir: &std::path::Path) -> Result<Box<dyn ChildWrapper>> {
    let out = logs::open(log_dir, &spec.name)?;
    let err = out
        .try_clone()
        .context(|| format!("cannot open the {} log", spec.name))?;
    let mut command = CommandWrap::with_new(&spec.program, |command| {
        command
            .args(&spec.args)
            .envs(spec.env.iter().map(|(k, v)| (k, v)))
            .current_dir(&spec.cwd)
            .stdin(Stdio::null())
            .stdout(out)
            .stderr(err);
    });
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.wrap(CreationFlags(CREATE_NO_WINDOW));
        command.wrap(JobObject);
    }
    #[cfg(unix)]
    command.wrap(ProcessGroup::leader());
    command.wrap(KillOnDrop);
    command
        .spawn()
        .context(|| format!("cannot start {} ({})", spec.name, spec.program.display()))
}

impl Supervisor {
    pub fn new(log_dir: PathBuf, on_give_up: impl Fn(&str) + Send + Sync + 'static) -> Self {
        let supervisor = Self {
            procs: Arc::default(),
            stopping: Arc::default(),
            log_dir,
        };
        let procs = supervisor.procs.clone();
        let stopping = supervisor.stopping.clone();
        let log_dir = supervisor.log_dir.clone();
        let on_give_up: GiveUp = Arc::new(on_give_up);
        thread::spawn(move || watch(procs, stopping, log_dir, on_give_up));
        supervisor
    }

    /// Refused once stopping began: under the same lock as `kill_all`, so nothing started then
    /// outlives it.
    pub fn start(&self, spec: Spec) -> Result<()> {
        let mut procs = self.procs.lock().unwrap();
        if self.stopping.load(Ordering::SeqCst) {
            return Err(Error::Stopping(spec.name));
        }
        logs::rotate(&self.log_dir, &spec.name)?;
        let child = spawn(&spec, &self.log_dir)?;
        procs.push(Proc {
            spec,
            child: Some(child),
            crashes: Vec::new(),
            restart_at: None,
            given_up: false,
        });
        Ok(())
    }

    /// The first process that stays down after too many crashes.
    pub fn given_up(&self) -> Option<String> {
        let procs = self.procs.lock().unwrap();
        procs
            .iter()
            .find(|proc| proc.given_up)
            .map(|proc| proc.spec.name.clone())
    }

    pub fn is_running(&self, name: &str) -> bool {
        let mut procs = self.procs.lock().unwrap();
        procs.iter_mut().any(|proc| {
            proc.spec.name == name
                && proc
                    .child
                    .as_mut()
                    .is_some_and(|child| matches!(child.try_wait(), Ok(None)))
        })
    }

    pub fn stop_restarts(&self) {
        self.stopping.store(true, Ordering::SeqCst);
    }

    pub fn kill(&self, name: &str) {
        let mut procs = self.procs.lock().unwrap();
        for proc in procs.iter_mut().filter(|proc| proc.spec.name == name) {
            if let Some(mut child) = proc.child.take() {
                let _ = child.kill();
            }
        }
    }

    /// Waits for a process that was asked to stop some other way, then kills it if it did not.
    pub fn wait_or_kill(&self, name: &str, timeout: Duration) {
        let deadline = Instant::now() + timeout;
        while Instant::now() < deadline && self.is_running(name) {
            thread::sleep(POLL);
        }
        self.kill(name);
    }

    pub fn kill_all(&self) {
        self.stop_restarts();
        let mut procs = self.procs.lock().unwrap();
        for proc in procs.iter_mut().rev() {
            if let Some(mut child) = proc.child.take() {
                let _ = child.kill();
            }
        }
    }
}

impl Drop for Supervisor {
    fn drop(&mut self) {
        self.kill_all();
    }
}

fn watch(
    procs: Arc<Mutex<Vec<Proc>>>,
    stopping: Arc<AtomicBool>,
    log_dir: PathBuf,
    on_give_up: GiveUp,
) {
    while !stopping.load(Ordering::SeqCst) {
        thread::sleep(POLL);
        let mut given_up = Vec::new();
        {
            let mut procs = procs.lock().unwrap();
            if stopping.load(Ordering::SeqCst) {
                break;
            }
            let now = Instant::now();
            for proc in procs.iter_mut() {
                if let Some(child) = proc.child.as_mut() {
                    if let Ok(Some(_)) = child.try_wait() {
                        proc.child = None;
                        proc.crashes
                            .retain(|at| now.duration_since(*at) < CRASH_WINDOW);
                        proc.crashes.push(now);
                        if proc.crashes.len() > MAX_CRASHES {
                            proc.given_up = true;
                            given_up.push(proc.spec.name.clone());
                        } else {
                            proc.restart_at = Some(now + backoff(proc.crashes.len()));
                        }
                    }
                } else if proc.restart_at.is_some_and(|at| at <= now) {
                    proc.restart_at = None;
                    match spawn(&proc.spec, &log_dir) {
                        Ok(child) => proc.child = Some(child),
                        Err(_) => {
                            proc.given_up = true;
                            given_up.push(proc.spec.name.clone());
                        }
                    }
                }
            }
        }
        for name in given_up {
            on_give_up(&Error::GaveUp(name).to_string());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    fn shell(name: &str, script: &str) -> Spec {
        #[cfg(windows)]
        let (program, flag) = ("cmd", "/C");
        #[cfg(unix)]
        let (program, flag) = ("sh", "-c");
        Spec {
            name: name.into(),
            program: program.into(),
            args: vec![flag.into(), script.into()],
            env: vec![("SPARRING_TEST".into(), "yes".into())],
            cwd: std::env::temp_dir(),
        }
    }

    fn log_dir(test: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("sparring-sup-{test}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn backs_off_after_each_crash() {
        assert_eq!(backoff(1), Duration::from_secs(1));
        assert_eq!(backoff(2), Duration::from_secs(2));
        assert_eq!(backoff(3), Duration::from_secs(4));
        assert_eq!(backoff(20), Duration::from_secs(32));
    }

    #[test]
    fn writes_the_output_and_env_to_the_log() {
        let dir = log_dir("log");
        let supervisor = Supervisor::new(dir.clone(), |_| {});
        #[cfg(windows)]
        let script = "echo hello %SPARRING_TEST%";
        #[cfg(unix)]
        let script = "echo hello $SPARRING_TEST";
        supervisor.start(shell("echo", script)).unwrap();
        thread::sleep(Duration::from_millis(500));
        supervisor.kill_all();
        let log = std::fs::read_to_string(dir.join("echo.log")).unwrap();
        assert!(log.contains("hello yes"), "{log}");
    }

    #[test]
    fn restarts_a_crashing_process_then_gives_up() {
        let dir = log_dir("crash");
        let gave_up = Arc::new(AtomicUsize::new(0));
        let counter = gave_up.clone();
        let supervisor = Supervisor::new(dir.clone(), move |message| {
            assert!(message.contains("crasher"));
            counter.fetch_add(1, Ordering::SeqCst);
        });
        supervisor.start(shell("crasher", "echo run")).unwrap();
        // Runs at 0, 1, 1+2 and 1+2+4 s, then stays down; spawning is slow beside other tests.
        let deadline = Instant::now() + Duration::from_secs(30);
        while gave_up.load(Ordering::SeqCst) == 0 && Instant::now() < deadline {
            thread::sleep(POLL);
        }
        thread::sleep(Duration::from_secs(2));
        assert_eq!(gave_up.load(Ordering::SeqCst), 1);
        let log = std::fs::read_to_string(dir.join("crasher.log")).unwrap();
        assert_eq!(log.matches("run").count(), 4, "{log}");
        assert!(!supervisor.is_running("crasher"));
        assert_eq!(supervisor.given_up().as_deref(), Some("crasher"));
    }

    #[test]
    fn kills_a_long_running_process() {
        let dir = log_dir("kill");
        let supervisor = Supervisor::new(dir, |_| {});
        #[cfg(windows)]
        let script = "ping -n 30 127.0.0.1";
        #[cfg(unix)]
        let script = "sleep 30";
        supervisor.start(shell("sleeper", script)).unwrap();
        assert!(supervisor.is_running("sleeper"));
        let started = Instant::now();
        supervisor.kill("sleeper");
        assert!(!supervisor.is_running("sleeper"));
        assert!(started.elapsed() < Duration::from_secs(5));
    }
}
