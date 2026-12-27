use crate::player_info::is_steamid64;
use crate::util::app_log;
use crate::{hide_main_window, show_main_window, toggle_main_window, AppState};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::time::Duration;
use tauri::{AppHandle, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tokio_tungstenite::tungstenite::Message;

#[tauri::command]
pub fn get_status(state: State<'_, AppState>) -> Value {
    state.gsi.status_json()
}

#[tauri::command]
pub async fn get_player_info(
    state: State<'_, AppState>,
    steamid: String,
    faceit_key: String,
    steam_api_key: String,
) -> Result<Value, String> {
    if !is_steamid64(&steamid) {
        return Ok(json!({ "ok": false, "error": "Invalid steamid" }));
    }
    Ok(state
        .player_info
        .get(&steamid, &faceit_key, &steam_api_key)
        .await)
}

#[tauri::command]
pub async fn resolve_steam_id(state: State<'_, AppState>, input: String) -> Result<String, String> {
    Ok(state.player_info.resolve_steam_id(&input).await)
}

#[tauri::command]
pub async fn get_steam_nickname(
    state: State<'_, AppState>,
    steamid: String,
) -> Result<String, String> {
    Ok(state.player_info.get_steam_nickname(&steamid).await)
}

fn is_http_url(url: &str) -> bool {
    url.starts_with("https://") || url.starts_with("http://")
}

fn is_profile_url(url: &str) -> bool {
    url.contains("steamcommunity.com/profiles/") || url.contains("steamcommunity.com/id/")
}

fn normalize_profile_url(url: &str) -> &str {
    url.trim_end_matches('/')
}

async fn fetch_cef_targets() -> Option<Vec<Value>> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(800))
        .build()
        .ok()?;
    let resp = client
        .get("http://127.0.0.1:8080/json/list")
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json::<Vec<Value>>().await.ok()
}

/// Send CDP commands over a target WebSocket (127.0.0.1:8080) and collect
/// their responses. Commands are matched by incrementing ids.
async fn cdp_commands(ws_url: &str, commands: Vec<Value>) -> Result<Vec<Value>, String> {
    let (stream, _) = tokio::time::timeout(
        Duration::from_millis(2000),
        tokio_tungstenite::connect_async(ws_url),
    )
    .await
    .map_err(|_| "websocket connect timeout".to_string())?
    .map_err(|e| e.to_string())?;
    let (mut write, mut read) = stream.split();
    let mut results = Vec::new();

    for (index, mut command) in commands.into_iter().enumerate() {
        let id = (index + 1) as i64;
        command["id"] = json!(id);
        write
            .send(Message::Text(command.to_string().into()))
            .await
            .map_err(|e| e.to_string())?;

        loop {
            let next = tokio::time::timeout(Duration::from_millis(2000), read.next())
                .await
                .map_err(|_| "cdp response timeout".to_string())?
                .ok_or_else(|| "cdp socket closed".to_string())?
                .map_err(|e| e.to_string())?;
            if let Message::Text(text) = next {
                if let Ok(value) = serde_json::from_str::<Value>(&text) {
                    if value.get("id").and_then(|v| v.as_i64()) == Some(id) {
                        results.push(value);
                        break;
                    }
                }
            }
        }
    }
    let _ = write.close().await;
    Ok(results)
}

fn target_ws(target: &Value) -> Option<String> {
    target
        .get("webSocketDebuggerUrl")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

fn target_url(target: &Value) -> String {
    target
        .get("url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

/// Click the "+" button in the Steam overlay browser tab bar (chrome target
/// `about:blank?createflags=4370...`), wait for the new tab target and navigate
/// it to `url`. This keeps CS2Tracker as a tab in the same overlay window.
async fn open_in_new_overlay_tab(url: &str, targets: &[Value]) -> Result<(), String> {
    let before_ids: HashSet<String> = targets
        .iter()
        .filter_map(|t| {
            t.get("id")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        })
        .collect();

    let chrome_targets: Vec<&Value> = targets
        .iter()
        .filter(|t| target_url(t).contains("createflags=4370"))
        .collect();
    if chrome_targets.is_empty() {
        return Err("overlay browser window chrome not found".to_string());
    }

    let click_expression = r#"(() => {
        const svg = document.querySelector('svg.SVGIcon_Plus');
        if (!svg) return 'no-plus';
        const el = svg.parentElement || svg;
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        return 'clicked';
    })()"#;

    for chrome in chrome_targets {
        let Some(chrome_ws) = target_ws(chrome) else {
            continue;
        };
        let commands = vec![json!({
            "method": "Runtime.evaluate",
            "params": {
                "expression": click_expression,
                "userGesture": true,
                "returnByValue": true
            }
        })];
        let responses = match cdp_commands(&chrome_ws, commands).await {
            Ok(r) => r,
            Err(_) => continue,
        };
        let clicked = responses
            .first()
            .and_then(|r| r.get("result"))
            .and_then(|r| r.get("result"))
            .and_then(|r| r.get("value"))
            .and_then(|v| v.as_str())
            == Some("clicked");
        if !clicked {
            continue;
        }

        // Wait for the browser to spawn the new tab's page target.
        let mut new_target_ws: Option<String> = None;
        for _ in 0..12 {
            tokio::time::sleep(Duration::from_millis(250)).await;
            let Some(after) = fetch_cef_targets().await else {
                continue;
            };
            let candidate = after
                .iter()
                .filter(|t| {
                    let id = t.get("id").and_then(|v| v.as_str()).unwrap_or("");
                    let u = target_url(t);
                    let ty = t.get("type").and_then(|v| v.as_str()).unwrap_or("");
                    ty == "page"
                        && !before_ids.contains(id)
                        && !u.contains("createflags=4370")
                        && !u.contains("createflags=4354")
                })
                .find(|t| target_url(t).contains("google.com"))
                .or_else(|| {
                    after.iter().find(|t| {
                        let id = t.get("id").and_then(|v| v.as_str()).unwrap_or("");
                        let ty = t.get("type").and_then(|v| v.as_str()).unwrap_or("");
                        ty == "page" && !before_ids.contains(id)
                    })
                });
            if let Some(t) = candidate {
                new_target_ws = target_ws(t);
                if new_target_ws.is_some() {
                    break;
                }
            }
        }

        if let Some(ws_new) = new_target_ws {
            let commands = vec![
                json!({"method": "Page.navigate", "params": { "url": url }}),
                json!({"method": "Page.bringToFront", "params": {}}),
            ];
            if let Ok(responses) = cdp_commands(&ws_new, commands).await {
                if responses.first().and_then(|r| r.get("error")).is_none() {
                    return Ok(());
                }
            }
        }
    }
    Err("could not create a tab in overlay browser".to_string())
}

/// Open a URL inside the Steam overlay CEF browser via the remote debugging
/// endpoint: reuse an already opened CS2Tracker tab, otherwise create a new tab
/// in the same overlay browser window; `window.open` is only a fallback.
async fn open_url_in_overlay(
    url: &str,
    preferred_profile_url: Option<&str>,
) -> Result<(), String> {
    let targets = fetch_cef_targets()
        .await
        .ok_or_else(|| "Steam CEF endpoint unavailable".to_string())?;

    // Reuse an existing CS2Tracker tab in the overlay browser.
    if url.contains("cs2tracker.gg/") {
        if let Some(existing) = targets
            .iter()
            .find(|t| target_url(t).contains("cs2tracker.gg/"))
        {
            if let Some(ws) = target_ws(existing) {
                let commands = vec![
                    json!({"method": "Page.navigate", "params": { "url": url }}),
                    json!({"method": "Page.bringToFront", "params": {}}),
                ];
                if let Ok(responses) = cdp_commands(&ws, commands).await {
                    let navigate_failed = responses
                        .first()
                        .and_then(|r| r.get("error"))
                        .is_some();
                    if !navigate_failed {
                        return Ok(());
                    }
                }
            }
        }
    }

    // Preferred way: add a neighboring tab in the overlay browser window.
    if open_in_new_overlay_tab(url, &targets).await.is_ok() {
        return Ok(());
    }

    // Fallback: open a new window from the overlay's profile page target.
    let wanted = preferred_profile_url.map(normalize_profile_url);
    let target = targets
        .iter()
        .find(|t| {
            let u = target_url(t);
            if !is_profile_url(&u) {
                return false;
            }
            match wanted {
                Some(w) => !w.is_empty() && normalize_profile_url(&u) == w,
                None => false,
            }
        })
        .or_else(|| targets.iter().find(|t| is_profile_url(&target_url(t))))
        .ok_or_else(|| "no profile target in overlay".to_string())?;
    let ws = target_ws(target).ok_or_else(|| "profile target has no websocket url".to_string())?;

    let url_literal = serde_json::to_string(url).unwrap_or_else(|_| "\"\"".to_string());
    let expression =
        format!("(() => {{ window.open({url_literal}, '_blank'); return 'ok'; }})()");
    let commands = vec![json!({
        "method": "Runtime.evaluate",
        "params": {
            "expression": expression,
            "userGesture": true,
            "returnByValue": true
        }
    })];
    let responses = cdp_commands(&ws, commands).await?;
    let first = responses
        .first()
        .ok_or_else(|| "empty cdp response".to_string())?;
    if let Some(error) = first.get("error") {
        return Err(format!("cdp error: {error}"));
    }
    if let Some(details) = first.get("result").and_then(|v| v.get("exceptionDetails")) {
        return Err(format!("js exception: {details}"));
    }
    Ok(())
}

/// Open a tracker/Steam page inside the Steam overlay browser; falls back to
/// steam://openurl and then the default browser when no overlay target exists.
#[tauri::command]
pub async fn open_tracker(state: State<'_, AppState>, url: String) -> Result<(), String> {
    if !is_http_url(&url) {
        return Err("Invalid URL".to_string());
    }
    let preferred = state.overlay.current_url();
    match open_url_in_overlay(&url, preferred.as_deref()).await {
        Ok(()) => {
            app_log(format!("open_tracker: opened in Steam overlay: {url}"));
            return Ok(());
        }
        Err(err) => {
            app_log(format!(
                "open_tracker: overlay CDP unavailable ({err}), fallback for {url}"
            ));
        }
    }
    let steam_url = format!("steam://openurl/{url}");
    match open::that(&steam_url) {
        Ok(()) => Ok(()),
        Err(err) => {
            app_log(format!(
                "steam:// open failed ({err}), falling back to default browser"
            ));
            open::that(&url).map_err(|e| e.to_string())
        }
    }
}

#[tauri::command]
pub fn open_external(url: String) -> Result<(), String> {
    if !is_http_url(&url) {
        return Err("Invalid URL".to_string());
    }
    open::that(&url).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn read_clipboard(app: AppHandle) -> Result<String, String> {
    let res = tokio::task::spawn_blocking(move || app.clipboard().read_text())
        .await
        .map_err(|e| e.to_string())?;
    res.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn write_clipboard(app: AppHandle, text: String) -> Result<(), String> {
    let res = tokio::task::spawn_blocking(move || app.clipboard().write_text(text))
        .await
        .map_err(|e| e.to_string())?;
    res.map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_overlay_profile(state: State<'_, AppState>) -> Option<String> {
    state.overlay.current_url()
}

#[tauri::command]
pub fn show_window(app: AppHandle) {
    show_main_window(&app);
}

#[tauri::command]
pub fn hide_window(app: AppHandle) {
    hide_main_window(&app);
}

#[tauri::command]
pub fn toggle_window(app: AppHandle) {
    toggle_main_window(&app);
}

#[tauri::command]
pub async fn save_text_file(file_name: String, content: String) -> Result<Option<String>, String> {
    let path = tokio::task::spawn_blocking(move || {
        rfd::FileDialog::new()
            .set_file_name(&file_name)
            .add_filter("JSON", &["json"])
            .save_file()
    })
    .await
    .map_err(|e| e.to_string())?;

    match path {
        Some(path) => {
            tokio::fs::write(&path, content.as_bytes())
                .await
                .map_err(|e| e.to_string())?;
            Ok(Some(path.to_string_lossy().to_string()))
        }
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn load_text_file() -> Result<Option<String>, String> {
    let path = tokio::task::spawn_blocking(move || {
        rfd::FileDialog::new()
            .add_filter("JSON", &["json"])
            .pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;

    match path {
        Some(path) => {
            let text = tokio::fs::read_to_string(&path)
                .await
                .map_err(|e| e.to_string())?;
            Ok(Some(text))
        }
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn save_gsi_config(content: String) -> Result<Option<String>, String> {
    let path = tokio::task::spawn_blocking(move || {
        rfd::FileDialog::new()
            .set_file_name("gamestate_integration_checker.cfg")
            .add_filter("CS2 GSI config", &["cfg"])
            .save_file()
    })
    .await
    .map_err(|e| e.to_string())?;

    match path {
        Some(path) => {
            tokio::fs::write(&path, content.as_bytes())
                .await
                .map_err(|e| e.to_string())?;
            Ok(Some(path.to_string_lossy().to_string()))
        }
        None => Ok(None),
    }
}
