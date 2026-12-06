//! Self-update from GitHub Releases (`latest.json`, signed with Dora's updater key).
//!
//! One check 10 s after start, then every 6 h, and on demand from Settings (`check_for_update`). A newer release is
//! downloaded in the background, verified and kept ready; the dock gets `update:ready` (a dot on the Start button and
//! a toast with « Aggiorna e riavvia »). Only that button (`install_update`) restores the native taskbar (invariant 2)
//! and runs the passive NSIS installer, which replaces the exe and relaunches Dora. A dev / cargo build
//! (`debug_assertions`) never checks on its own and never installs.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use parking_lot::Mutex;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::AppState;
use crate::win32::taskbar::{self, TaskbarMode};
use crate::win32::window_manager;

const FIRST_CHECK: Duration = Duration::from_secs(10);
const EVERY: Duration = Duration::from_secs(6 * 3600);
/// One check (and download) at a time: the loop and the Settings button share it.
static BUSY: AtomicBool = AtomicBool::new(false);
/// The downloaded, verified release waiting for « Aggiorna e riavvia ».
static PENDING: Mutex<Option<(Update, Vec<u8>)>> = Mutex::new(None);

/// What the dock shows about a ready update.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadyUpdate {
    pub version: String,
    pub notes: Option<String>,
}

pub fn start(app: AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_CHECK).await;
        loop {
            if let Err(err) = check(&app).await {
                crate::win32::exit_log(&format!("update check failed: {err}"));
            }
            tokio::time::sleep(EVERY).await;
        }
    });
}

/// The update already downloaded, if any.
pub fn pending() -> Option<ReadyUpdate> {
    PENDING.lock().as_ref().map(|(u, _)| ReadyUpdate { version: u.version.clone(), notes: u.body.clone() })
}

/// `None`: this is the latest version. `Some(version)`: that release is downloading (or already downloaded) and
/// waits for « Aggiorna e riavvia ».
pub async fn check(app: &AppHandle) -> Result<Option<String>, String> {
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("an update check is already running".into());
    }
    let found = match app.updater() {
        Ok(updater) => updater.check().await.map_err(|e| e.to_string()),
        Err(err) => Err(err.to_string()),
    };
    let update = match found {
        Ok(Some(update)) if !cfg!(debug_assertions) => update,
        other => {
            BUSY.store(false, Ordering::SeqCst);
            return other.map(|u| u.map(|u| u.version));
        }
    };
    let version = update.version.clone();
    if PENDING.lock().as_ref().is_some_and(|(u, _)| u.version == version) {
        BUSY.store(false, Ordering::SeqCst);
        let _ = app.emit("update:ready", pending());
        return Ok(Some(version));
    }
    crate::win32::exit_log(&format!("update: downloading {version}"));
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        match update.download(|_, _| {}, || {}).await {
            Ok(bytes) => {
                let ready = ReadyUpdate { version: update.version.clone(), notes: update.body.clone() };
                *PENDING.lock() = Some((update, bytes));
                let _ = app.emit("update:ready", ready);
            }
            Err(err) => crate::win32::exit_log(&format!("update download failed: {err}")),
        }
        BUSY.store(false, Ordering::SeqCst);
    });
    Ok(Some(version))
}

/// « Aggiorna e riavvia »: installs the downloaded release; Dora closes and the installer relaunches it.
pub fn install_pending(app: &AppHandle) -> Result<(), String> {
    let Some((update, bytes)) = PENDING.lock().take() else { return Err("no update is ready".into()) };
    crate::win32::exit_log(&format!("update: installing {}", update.version));
    taskbar::restore_for_exit();
    let result = update.install(&bytes);
    if result.is_err() && taskbar::quitting() {
        // The installer never took over (an antivirus blocked it...) and Dora keeps running: hand the taskbar back to
        // the user's mode instead of leaving Windows' bar out next to the dock, unable to hide it again (#13).
        taskbar::cancel_quit();
        let mode = app.state::<AppState>().settings.read().taskbar_mode.clone();
        taskbar::apply(TaskbarMode::parse(&mode));
        window_manager::layout_windows(app);
    }
    result.map_err(|e| e.to_string())
}
