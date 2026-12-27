fn main() {
    // Listed commands need a capability: the app's page is served over HTTP, so Tauri takes it
    // for a remote one.
    let commands = tauri_build::AppManifest::new().commands(&[
        "open_logs",
        "ready_update",
        "install_update",
        "install_update_on_exit",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("the Tauri build script failed");
}
