use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_updater::UpdaterExt;

use crate::{Running, logs};

struct Prompt {
    message: String,
    restart: &'static str,
    later: &'static str,
}

fn prompt(locale: Option<&str>, version: &str) -> Prompt {
    if locale.is_some_and(|locale| locale.to_lowercase().starts_with("fr")) {
        Prompt {
            message: format!(
                "La version {version} de Sparring est prête. Redémarrer maintenant pour l’installer ?"
            ),
            restart: "Redémarrer",
            later: "Plus tard",
        }
    } else {
        Prompt {
            message: format!("Sparring {version} is ready. Restart now to install it?"),
            restart: "Restart",
            later: "Later",
        }
    }
}

fn note(app: &AppHandle, line: &str) {
    if let Some(dir) = app.state::<Running>().log_dir.lock().unwrap().as_ref() {
        let _ = logs::note(dir, "app", line);
    }
}

fn stop_stack(app: &AppHandle) {
    if let Some(stack) = app.state::<Running>().stack.lock().unwrap().take() {
        stack.stop();
    }
}

/// Downloads a newer release in the background, then asks before installing it: the player may
/// be in a game, and installing stops the local stack.
pub fn check(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        if let Err(err) = check_inner(&app).await {
            note(&app, &format!("update: {err}"));
        }
    });
}

async fn check_inner(app: &AppHandle) -> Result<(), tauri_plugin_updater::Error> {
    let stopper = app.clone();
    // Windows runs the installer and exits the process right away, skipping RunEvent::Exit.
    let updater = app
        .updater_builder()
        .on_before_exit(move || stop_stack(&stopper))
        .build()?;
    let Some(update) = updater.check().await? else {
        return Ok(());
    };
    let bytes = update.download(|_, _| {}, || {}).await?;
    let text = prompt(sys_locale::get_locale().as_deref(), &update.version);
    let mut dialog = app
        .dialog()
        .message(text.message)
        .title("Sparring")
        .buttons(MessageDialogButtons::OkCancelCustom(
            text.restart.into(),
            text.later.into(),
        ));
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.parent(&window);
    }
    let restart = tauri::async_runtime::spawn_blocking(move || dialog.blocking_show()).await;
    if !restart.unwrap_or(false) {
        return Ok(());
    }
    note(app, &format!("update: installing {}", update.version));
    // The stack stops on exit, so a failed install leaves the app working.
    update.install(bytes)?;
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::prompt;

    #[test]
    fn asks_in_french_for_any_french_locale() {
        for locale in ["fr", "fr-FR", "FR-ca"] {
            assert_eq!(prompt(Some(locale), "1.2.0").restart, "Redémarrer");
        }
    }

    #[test]
    fn asks_in_english_otherwise() {
        for locale in [Some("en-US"), Some("de-DE"), None] {
            let text = prompt(locale, "1.2.0");
            assert_eq!(text.later, "Later");
            assert!(text.message.contains("1.2.0"));
        }
    }
}
