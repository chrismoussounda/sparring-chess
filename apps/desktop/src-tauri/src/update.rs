use std::error::Error;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::Ordering;

use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::{Running, logs};

/// An update whose installer is on disk, waiting for the player to choose when to install it.
pub struct Pending {
    update: Update,
    installer: PathBuf,
    on_exit: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadyUpdate {
    version: String,
    notes: Option<String>,
    on_exit: bool,
}

fn note(app: &AppHandle, line: &str) {
    if let Some(dir) = app.state::<Running>().log_dir.lock().unwrap().as_ref() {
        let _ = logs::note(dir, "app", line);
    }
}

pub fn stop_stack(app: &AppHandle) {
    if let Some(stack) = app.state::<Running>().stack.lock().unwrap().take() {
        stack.stop();
    }
}

/// Downloads a newer release in the background, then tells the page, which asks the player: they
/// may be in a game, and installing stops the local stack.
pub fn check(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        if let Err(err) = check_inner(&app).await {
            note(&app, &format!("update: {err}"));
        }
    });
}

async fn check_inner(app: &AppHandle) -> Result<(), Box<dyn Error + Send + Sync>> {
    let stopper = app.clone();
    // Windows runs the installer and exits the process right away, skipping RunEvent::Exit.
    let updater = app
        .updater_builder()
        .on_before_exit(move || stop_stack(&stopper))
        .build()?;
    let update = updater.check().await?;
    let dir = app.path().app_data_dir()?.join("updates");
    let Some(update) = update else {
        let _ = fs::remove_dir_all(&dir);
        return Ok(());
    };
    // Kept on disk: a player who waits does not download the installer again at each start.
    let installer = dir.join(&update.version);
    let kept = fs::read(&installer).is_ok_and(|bytes| update.verify(&bytes).is_ok());
    if !kept {
        let bytes = update.download(|_, _| {}, || {}).await?;
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir)?;
        fs::write(&installer, bytes)?;
    }
    note(app, &format!("update: {} is ready", update.version));
    *app.state::<Running>().update.lock().unwrap() = Some(Pending {
        update,
        installer,
        on_exit: false,
    });
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval("window.dispatchEvent(new Event('sparring-update'))");
    }
    Ok(())
}

#[tauri::command]
pub fn ready_update(running: State<Running>) -> Option<ReadyUpdate> {
    let pending = running.update.lock().unwrap();
    pending.as_ref().map(|pending| ReadyUpdate {
        version: pending.update.version.clone(),
        notes: pending.update.body.clone(),
        on_exit: pending.on_exit,
    })
}

#[tauri::command]
pub fn install_update_on_exit(running: State<Running>) {
    if let Some(pending) = running.update.lock().unwrap().as_mut() {
        pending.on_exit = true;
    }
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    let handle = app.clone();
    // Off the async runtime: installing waits for the local stack to stop.
    let installed = tauri::async_runtime::spawn_blocking(move || install(&handle, true))
        .await
        .map_err(|err| err.to_string())
        .and_then(|result| result.map_err(|err| err.to_string()));
    if let Err(err) = installed {
        note(&app, &format!("update: {err}"));
        return Err(err);
    }
    app.restart();
}

/// Only returns on Windows when it failed: the installer closes the app.
fn install(app: &AppHandle, restart: bool) -> Result<(), Box<dyn Error + Send + Sync>> {
    let running = app.state::<Running>();
    // Taken, so a second request or the exit of the app cannot install it at the same time.
    let pending = running.update.lock().unwrap().take();
    let pending = pending.ok_or("no update is ready")?;
    note(
        app,
        &format!("update: installing {}", pending.update.version),
    );
    let installed = fs::read(&pending.installer)
        .map_err(Into::into)
        .and_then(|bytes| {
            let update = pending.update.clone().restart_after_install(restart);
            update.install(bytes)
        });
    if let Err(err) = installed {
        *running.update.lock().unwrap() = Some(pending);
        return Err(err.into());
    }
    Ok(())
}

/// Installs the update the player asked to have once the app closes. Windows also ends the app
/// when the session does, without asking it to close first: an installer started then would be
/// killed halfway, so the update waits for the next start.
pub fn install_on_exit(app: &AppHandle) {
    let running = app.state::<Running>();
    let session_ends = cfg!(windows) && !running.closing.load(Ordering::SeqCst);
    let pending = running.update.lock().unwrap();
    let chosen = pending.as_ref().is_some_and(|pending| pending.on_exit);
    drop(pending);
    if chosen
        && !session_ends
        && let Err(err) = install(app, false)
    {
        note(app, &format!("update: {err}"));
    }
}
