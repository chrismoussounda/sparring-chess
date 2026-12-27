mod elevation;
mod error;
mod layout;
mod logs;
mod ports;
mod postgres;
mod secrets;
mod stack;
mod supervisor;
mod update;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, RunEvent, Url, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

use error::Error;
use layout::Layout;
use stack::Stack;

const SPLASH_OUTRO: Duration = Duration::from_millis(450);

#[derive(Default)]
struct Running {
    stack: Mutex<Option<Arc<Stack>>>,
    /// Shown again when the splash page finishes loading, in case it was set before.
    status: Mutex<(String, f32, bool)>,
    log_dir: Mutex<Option<PathBuf>>,
    /// Taken from the first page load: at setup the window is still on about:blank.
    splash: Mutex<Option<Url>>,
    update: Mutex<Option<update::Pending>>,
    /// The app was asked to close, as opposed to ended with the Windows session.
    closing: AtomicBool,
}

fn set_status(window: &WebviewWindow, key: &str, progress: f32, failed: bool) {
    let running = window.state::<Running>();
    *running.status.lock().unwrap() = (key.to_string(), progress, failed);
    show_status(window, key, progress, failed);
}

/// Shows the `key` message on the splash page; the detail is for the log only.
fn fail(window: &WebviewWindow, key: &str, detail: &str) {
    let running = window.state::<Running>();
    if let Some(dir) = running.log_dir.lock().unwrap().as_ref() {
        let _ = logs::note(dir, "app", &format!("{key}: {detail}"));
    }
    let progress = running.status.lock().unwrap().1;
    set_status(window, key, progress, true);
}

fn show_status(window: &WebviewWindow, text: &str, progress: f32, failed: bool) {
    let text = serde_json::to_string(text).unwrap();
    let _ = window.eval(format!("window.setStatus?.({text}, {progress}, {failed})"));
}

fn stopped_working(window: &WebviewWindow, detail: &str) {
    if let Some(splash) = window.state::<Running>().splash.lock().unwrap().clone() {
        let _ = window.navigate(splash);
    }
    fail(window, "stopped-working", detail);
}

#[tauri::command]
fn open_logs(app: AppHandle) {
    if let Some(dir) = app.state::<Running>().log_dir.lock().unwrap().as_ref() {
        let _ = app
            .opener()
            .open_path(dir.display().to_string(), None::<&str>);
    }
}

fn open_link(app: &AppHandle, url: Url) {
    let window = app.get_webview_window("main").expect("the main window");
    if window
        .url()
        .is_ok_and(|current| current.origin() == url.origin())
    {
        let _ = window.navigate(url);
    } else if matches!(url.scheme(), "http" | "https") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

fn layout(app: &AppHandle) -> std::result::Result<Layout, String> {
    if cfg!(debug_assertions) {
        return Ok(Layout::dev());
    }
    let resources = app.path().resource_dir().map_err(|err| err.to_string())?;
    let exe = std::env::current_exe().map_err(|err| err.to_string())?;
    let exe_dir = exe.parent().ok_or("the executable has no folder")?;
    Ok(Layout::packaged(&resources, exe_dir))
}

fn boot(app: AppHandle) {
    let window = app.get_webview_window("main").expect("the main window");
    let identifier = app.config().identifier.clone();
    // A dev build on the installed app's data would migrate it ahead of the release it belongs to.
    if cfg!(debug_assertions) && !identifier.ends_with(".dev") {
        return fail(
            &window,
            "start-failed",
            "dev builds run with tauri.dev.conf.json: pnpm --filter @sparring/desktop dev",
        );
    }
    let data_dir = match app.path().app_data_dir() {
        Ok(dir) => dir,
        Err(err) => return fail(&window, "start-failed", &err.to_string()),
    };
    let log_dir = data_dir.join("logs");
    let _ = logs::rotate(&log_dir, "app");
    *app.state::<Running>().log_dir.lock().unwrap() = Some(log_dir);
    let crashed = window.clone();
    let layout = match layout(&app) {
        Ok(layout) => layout,
        Err(err) => return fail(&window, "start-failed", &err),
    };
    let stack = match Stack::new(&layout, &data_dir, move |message| {
        stopped_working(&crashed, message)
    }) {
        Ok(stack) => Arc::new(stack),
        Err(err) => return fail(&window, "start-failed", &err.to_string()),
    };
    *app.state::<Running>().stack.lock().unwrap() = Some(stack.clone());
    let started = stack.start(&layout, &data_dir, &identifier, &|text, progress| {
        set_status(&window, text, progress, false)
    });
    match started {
        Ok(url) => {
            let url = url.parse().expect("a valid local URL");
            set_status(&window, "ready", 1.0, false);
            // Lets the bar finish and the splash fade out.
            std::thread::sleep(SPLASH_OUTRO);
            let _ = window.navigate(url);
        }
        Err(err) => {
            stack.stop();
            let key = match err {
                Error::Elevated => "elevated",
                _ => "start-failed",
            };
            fail(&window, key, &err.to_string());
        }
    }
    // After a failed start too: the newer version may be the one that starts.
    if !cfg!(debug_assertions) {
        update::check(app);
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Running::default())
        .invoke_handler(tauri::generate_handler![
            open_logs,
            update::ready_update,
            update::install_update,
            update::install_update_on_exit
        ])
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Finished
                && let Some(window) = webview.app_handle().get_webview_window(webview.label())
            {
                let running = window.state::<Running>();
                let mut splash = running.splash.lock().unwrap();
                if splash.is_none() && payload.url().scheme() != "about" {
                    *splash = Some(payload.url().clone());
                    // Hidden until now so the first frame is the splash, not an empty window.
                    let _ = window.show();
                }
                drop(splash);
                let (text, progress, failed) = running.status.lock().unwrap().clone();
                if !text.is_empty() {
                    show_status(&window, &text, progress, failed);
                }
            }
        })
        .setup(|app| {
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|window| window.label == "main")
                .expect("the main window in tauri.conf.json")
                .clone();
            let handle = app.handle().clone();
            WebviewWindowBuilder::from_config(app.handle(), &config)?
                // A link to another site (Lichess sign-in, GitHub) opens in the system browser,
                // where the user is signed in, not in a bare window of the app.
                // The app's own pages stay in it: the browser has neither its player nor its session.
                .on_new_window(move |url, _| {
                    let app = handle.clone();
                    // Off the event loop, which this handler blocks and the window calls need.
                    std::thread::spawn(move || open_link(&app, url));
                    NewWindowResponse::Deny
                })
                .build()?;
            let handle = app.handle().clone();
            std::thread::spawn(move || boot(handle));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("the app could not be built")
        .run(|app, event| match event {
            RunEvent::ExitRequested { .. } => {
                app.state::<Running>().closing.store(true, Ordering::SeqCst);
            }
            RunEvent::Exit => {
                update::stop_stack(app);
                update::install_on_exit(app);
            }
            _ => {}
        });
}
