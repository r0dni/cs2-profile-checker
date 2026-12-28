use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;

use crate::util::app_log;

/// Prevents two update downloads/installations from running at the same time.
#[derive(Default)]
pub struct UpdateState {
    pub installing: AtomicBool,
}

fn updater_for(app: &AppHandle) -> Result<tauri_plugin_updater::Updater, String> {
    let builder = app.updater_builder();
    // Allow pointing the updater at a local/mirror endpoint for testing.
    if let Ok(endpoint) = std::env::var("CS2PC_UPDATE_ENDPOINT") {
        let endpoint = endpoint.trim();
        if !endpoint.is_empty() {
            let url = tauri::Url::parse(endpoint)
                .map_err(|e| format!("Invalid CS2PC_UPDATE_ENDPOINT: {e}"))?;
            let builder = builder
                .endpoints(vec![url])
                .map_err(|e| e.to_string())?;
            return builder.build().map_err(|e| e.to_string());
        }
    }
    builder.build().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Value, String> {
    let current_version = app.package_info().version.to_string();
    let updater = match updater_for(&app) {
        Ok(updater) => updater,
        Err(err) => {
            app_log(format!("Update check setup failed: {err}"));
            return Ok(json!({
                "available": false,
                "currentVersion": current_version,
                "error": err
            }));
        }
    };
    match updater.check().await {
        Ok(Some(update)) => {
            app_log(format!(
                "Update available: {current_version} -> {}",
                update.version
            ));
            Ok(json!({
                "available": true,
                "currentVersion": current_version,
                "version": update.version,
                "notes": update.body.clone().unwrap_or_default(),
                "date": update.date.map(|d| d.to_string()).unwrap_or_default()
            }))
        }
        Ok(None) => {
            app_log(format!(
                "No updates available (current version {current_version})"
            ));
            Ok(json!({
                "available": false,
                "currentVersion": current_version
            }))
        }
        Err(err) => {
            let message = err.to_string();
            app_log(format!("Update check failed: {message}"));
            Ok(json!({
                "available": false,
                "currentVersion": current_version,
                "error": message
            }))
        }
    }
}

async fn install_update(app: &AppHandle) -> Result<(), String> {
    let updater = updater_for(app)?;
    let update = updater
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Обновлений не найдено".to_string())?;
    let version = update.version.clone();
    app_log(format!("Installing update {version}"));
    let _ = app.emit(
        "update-progress",
        json!({ "stage": "downloading", "downloaded": 0u64, "total": Value::Null }),
    );
    let app_for_progress = app.clone();
    let downloaded = Arc::new(AtomicU64::new(0));
    let downloaded_for_callback = downloaded.clone();
    update
        .download_and_install(
            move |chunk_len, content_len| {
                let total = content_len.unwrap_or(0);
                let current = downloaded_for_callback.fetch_add(chunk_len as u64, Ordering::Relaxed)
                    + chunk_len as u64;
                let _ = app_for_progress.emit(
                    "update-progress",
                    json!({
                        "stage": "downloading",
                        "downloaded": current,
                        "total": total
                    }),
                );
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    // On Windows the updater launches the installer and exits this process;
    // the installer restarts the app with the `/UPDATE` flow.
    app_log(format!("Update {version} installer launched"));
    Ok(())
}

#[tauri::command]
pub async fn update_install(
    app: AppHandle,
    state: tauri::State<'_, UpdateState>,
) -> Result<Value, String> {
    if state.installing.swap(true, Ordering::SeqCst) {
        return Err("Обновление уже устанавливается".to_string());
    }
    match install_update(&app).await {
        Ok(()) => Ok(json!({ "ok": true })),
        Err(err) => {
            state.installing.store(false, Ordering::SeqCst);
            app_log(format!("Update install failed: {err}"));
            Err(err)
        }
    }
}
