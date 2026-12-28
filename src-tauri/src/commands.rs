use crate::cdp::{cdp_commands, fetch_cef_targets, target_url, target_ws};
use crate::player_info::is_steamid64;
use crate::util::app_log;
use crate::{hide_main_window, show_main_window, toggle_main_window, AppState};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::time::Duration;
use tauri::{AppHandle, State};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_clipboard_manager::ClipboardExt;

#[tauri::command]
pub fn get_status(state: State<'_, AppState>) -> Value {
    state.gsi.status_json()
}

#[tauri::command]
pub fn get_autostart(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let autolaunch = app.autolaunch();
    if enabled {
        autolaunch.enable().map_err(|e| e.to_string())?;
    } else {
        autolaunch.disable().map_err(|e| e.to_string())?;
    }
    crate::mark_autostart_initialized();
    autolaunch.is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn notes_get_all(state: State<'_, AppState>) -> Value {
    state.notes.get_all()
}

#[tauri::command]
pub fn notes_set(state: State<'_, AppState>, key: String, value: Value) -> Result<(), String> {
    state.notes.set(key, value)
}

#[tauri::command]
pub fn notes_remove(state: State<'_, AppState>, key: String) -> Result<(), String> {
    state.notes.remove(&key)
}

#[tauri::command]
pub fn notes_set_many(state: State<'_, AppState>, notes: Value) -> Result<(), String> {
    match notes {
        Value::Object(map) => state.notes.set_many(map),
        _ => Err("notes must be a JSON object".to_string()),
    }
}

#[tauri::command]
pub fn notes_record_view(
    state: State<'_, AppState>,
    steamid: String,
    source: String,
) -> Result<Value, String> {
    if !is_steamid64(&steamid) {
        return Err("Invalid steamid".to_string());
    }
    let record = state.notes.record_view(&steamid, &source)?;
    let name = record.get("lastName").and_then(Value::as_str);
    state
        .recent
        .record(&steamid, name, &source, None, None);
    Ok(record)
}

fn note_last_view(note: &Value) -> Option<(String, String)> {
    let obj = note.as_object()?;
    let views = obj.get("views").and_then(Value::as_array);
    let last_view = views.and_then(|arr| {
        arr.iter()
            .rev()
            .find(|v| v.get("at").and_then(Value::as_str).is_some())
    });
    let last_view_at = last_view
        .and_then(|v| v.get("at"))
        .and_then(Value::as_str);
    let source = last_view
        .and_then(|v| v.get("source"))
        .and_then(Value::as_str)
        .unwrap_or("input");
    let last_at = obj
        .get("lastViewedAt")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .or(last_view_at)?;
    Some((last_at.to_string(), source.to_string()))
}

fn enrich_recent_item(item: Value, note: Option<&Value>) -> Value {
    let mut obj = item.as_object().cloned().unwrap_or_default();
    if let Some(note_obj) = note.and_then(Value::as_object) {
        let note_name = note_obj
            .get("lastName")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        if !note_name.is_empty() {
            obj.insert("name".to_string(), json!(note_name));
        } else if obj
            .get("name")
            .and_then(Value::as_str)
            .map(|s| s.trim().is_empty())
            .unwrap_or(true)
        {
            if let Some(history_name) = note_obj
                .get("namesHistory")
                .and_then(Value::as_array)
                .and_then(|arr| arr.last())
                .and_then(Value::as_str)
            {
                obj.insert("name".to_string(), json!(history_name));
            }
        }
        let text = note_obj
            .get("text")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        if !text.is_empty() {
            let preview: String = text.chars().take(160).collect();
            obj.insert("note".to_string(), json!(preview));
            obj.insert("hasNote".to_string(), json!(true));
        } else {
            obj.insert("hasNote".to_string(), json!(false));
        }
    }
    Value::Object(obj)
}

/// Last 20 players known to the app: GSI match roster/observed players and
/// profiles opened by the user. Sorted newest first.
#[tauri::command]
pub fn recent_players_get(state: State<'_, AppState>) -> Value {
    let recent = state.recent.list();
    let notes_val = state.notes.get_all();
    let notes_map = notes_val.as_object().cloned().unwrap_or_default();
    let mut entries: Vec<Value> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    if let Some(items) = recent.as_array() {
        for item in items {
            let Some(sid) = item.get("steamid").and_then(Value::as_str) else {
                continue;
            };
            if !is_steamid64(sid) {
                continue;
            }
            entries.push(enrich_recent_item(item.clone(), notes_map.get(sid)));
            seen.insert(sid.to_string());
        }
    }

    for (sid, note) in &notes_map {
        if !is_steamid64(sid) || seen.contains(sid) {
            continue;
        }
        let Some((last_at, source)) = note_last_view(note) else {
            continue;
        };
        let base = json!({
            "steamid": sid,
            "name": "",
            "source": source,
            "lastSeenAt": last_at
        });
        entries.push(enrich_recent_item(base, Some(note)));
        seen.insert(sid.clone());
    }

    entries.sort_by(|a, b| {
        let at_a = a.get("lastSeenAt").and_then(Value::as_str).unwrap_or("");
        let at_b = b.get("lastSeenAt").and_then(Value::as_str).unwrap_or("");
        at_b.cmp(at_a)
    });
    entries.truncate(20);
    Value::Array(entries)
}

#[tauri::command]
pub fn get_custom_tags(state: State<'_, AppState>) -> Value {
    state.tags.list()
}

#[tauri::command]
pub fn set_custom_tags(state: State<'_, AppState>, tags: Vec<Value>) -> Result<Value, String> {
    state.tags.set(tags)
}

/// Validate an optional API key against the provider using a lightweight request.
/// Keys are never logged; only a short status/error code is returned to the UI.
#[tauri::command]
pub async fn check_api_key(kind: String, key: String) -> Result<Value, String> {
    let key = key.trim().to_string();
    if key.is_empty() {
        return Ok(json!({ "ok": false, "message": "empty key" }));
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .user_agent("CS2ProfileChecker/1.12.1")
        .build()
        .map_err(|e| e.to_string())?;
    match kind.as_str() {
        "faceit" => {
            let resp = client
                .get("https://open.faceit.com/data/v4/games?offset=0&limit=1")
                .header("Authorization", format!("Bearer {key}"))
                .header("Accept", "application/json")
                .send()
                .await
                .map_err(|e| format!("network error: {e}"))?;
            let status = resp.status();
            if status.is_success() {
                return Ok(json!({ "ok": true, "message": "FACEIT Data API" }));
            }
            let body = resp.text().await.unwrap_or_default();
            let detail = serde_json::from_str::<Value>(&body)
                .ok()
                .and_then(|v| {
                    v.get("error")
                        .and_then(|e| e.as_str())
                        .map(|s| s.to_string())
                })
                .unwrap_or_else(|| format!("HTTP {}", status.as_u16()));
            Ok(json!({ "ok": false, "message": detail }))
        }
        "steam" => {
            let resp = client
                .get("https://api.steampowered.com/ISteamUser/GetPlayerBans/v1/")
                .query(&[
                    ("key", key.as_str()),
                    ("steamids", "76561197960435530"),
                ])
                .send()
                .await
                .map_err(|e| format!("network error: {e}"))?;
            let status = resp.status();
            if status.is_success() {
                Ok(json!({ "ok": true, "message": "Steam Web API" }))
            } else {
                Ok(json!({ "ok": false, "message": format!("HTTP {}", status.as_u16()) }))
            }
        }
        _ => Err("Unknown key kind".to_string()),
    }
}

#[tauri::command]
pub fn cloud_get_config(state: State<'_, AppState>) -> Value {
    state.cloud.public_config()
}

#[tauri::command]
pub fn cloud_set_config(
    state: State<'_, AppState>,
    enabled: bool,
    token: String,
) -> Result<Value, String> {
    state.cloud.set_config(enabled, &token)
}

#[tauri::command]
pub async fn cloud_check_token(state: State<'_, AppState>, token: String) -> Result<Value, String> {
    let cloud = state.cloud.clone();
    Ok(cloud.check_token(&token).await)
}

#[tauri::command]
pub async fn cloud_sync_now(state: State<'_, AppState>) -> Result<Value, String> {
    let cloud = state.cloud.clone();
    let notes = state.notes.clone();
    let tags = state.tags.clone();
    Ok(cloud.sync_now(&notes, &tags).await)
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

/// Normalized key for a page tied to a Steam profile: host + SteamID64 from
/// the path. Language prefixes, query strings and trailing slashes are ignored.
/// For Steam Community pages the path after the SteamID is kept as well, so
/// the profile page and `/friends/coplay/` are different pages.
fn page_steam_key(url: &str) -> Option<(String, String, String)> {
    let trimmed = url.trim();
    if !is_http_url(trimmed) {
        return None;
    }
    let without_scheme = trimmed
        .split_once("://")
        .map(|(_, rest)| rest)
        .unwrap_or(trimmed);
    let (authority, rest) = without_scheme
        .split_once('/')
        .unwrap_or((without_scheme, ""));
    let host = authority.split('@').next().unwrap_or(authority);
    let host = host.split(':').next().unwrap_or(host).to_ascii_lowercase();
    let host = host.strip_prefix("www.").unwrap_or(&host).to_string();
    let path = rest.split(['?', '#']).next().unwrap_or(rest);
    let parts: Vec<&str> = path.split('/').filter(|part| !part.is_empty()).collect();
    let id_index = parts.iter().position(|part| is_steamid64(part))?;
    let steamid = parts[id_index].to_string();
    let tail = if host == "steamcommunity.com" {
        parts[id_index + 1..].join("/").to_ascii_lowercase()
    } else {
        String::new()
    };
    Some((host, steamid, tail))
}

fn is_same_tracker_page(existing: &str, wanted: &str) -> bool {
    if existing.trim_end_matches('/') == wanted.trim_end_matches('/') {
        return true;
    }
    match (page_steam_key(existing), page_steam_key(wanted)) {
        (Some(left), Some(right)) => left == right,
        _ => false,
    }
}

#[cfg(test)]
mod tracker_page_tests {
    use super::is_same_tracker_page;

    #[test]
    fn steam_profile_and_recent_players_are_different_pages() {
        let profile = "https://steamcommunity.com/profiles/76561198669319134/";
        let coplay = "https://steamcommunity.com/profiles/76561198669319134/friends/coplay/";
        assert!(!is_same_tracker_page(profile, coplay));
    }

    #[test]
    fn steam_coplay_without_trailing_slash_is_the_same_page() {
        let left = "https://steamcommunity.com/profiles/76561198669319134/friends/coplay/";
        let right = "https://steamcommunity.com/profiles/76561198669319134/friends/coplay?x=1";
        assert!(is_same_tracker_page(left, right));
    }

    #[test]
    fn tracker_language_prefix_is_still_the_same_tracker() {
        let left = "https://cs2tracker.gg/ru/stats/76561198080666894";
        let right = "https://cs2tracker.gg/stats/76561198080666894";
        assert!(is_same_tracker_page(left, right));
    }
}

/// Serializes overlay browser tab creation so parallel calls cannot open duplicates.
static OPEN_TRACKER_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

const OVERLAY_PLUS_RECT_EXPR: &str = r#"(() => {
    const svg = document.querySelector('svg.SVGIcon_Plus');
    if (!svg) return null;
    const el = svg.parentElement || svg;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()"#;

const OVERLAY_LAST_TAB_RECT_EXPR: &str = r#"(() => {
    const tabs = document.querySelectorAll('[data-rfd-draggable-id]');
    if (!tabs.length) return null;
    const r = tabs[tabs.length - 1].getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()"#;

/// Tab strip items in the Steam overlay browser are React-DnD draggable divs.
/// The active tab's inner card has a lighter background than inactive tabs;
/// capture its id/index before adding a new tab so it can be re-activated.
const OVERLAY_ACTIVE_TAB_EXPR: &str = r#"(() => {
    const tabs = [...document.querySelectorAll('[data-rfd-draggable-id]')];
    if (!tabs.length) return null;
    const brightness = (el) => {
        const child = el.firstElementChild || el;
        const bg = getComputedStyle(child).backgroundColor || '';
        const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) return -1;
        return Number(m[1]) + Number(m[2]) + Number(m[3]);
    };
    let index = 0;
    let best = brightness(tabs[0]);
    for (let i = 1; i < tabs.length; i++) {
        const score = brightness(tabs[i]);
        if (score > best) {
            best = score;
            index = i;
        }
    }
    return {
        index,
        id: tabs[index].getAttribute('data-rfd-draggable-id') || ''
    };
})()"#;

async fn eval_cdp(ws_url: &str, expression: &str) -> Result<Option<Value>, String> {
    let commands = vec![json!({
        "method": "Runtime.evaluate",
        "params": { "expression": expression, "returnByValue": true }
    })];
    let responses = cdp_commands(ws_url, commands).await?;
    let first = responses
        .first()
        .ok_or_else(|| "empty cdp response".to_string())?;
    if let Some(error) = first.get("error") {
        return Err(format!("cdp error: {error}"));
    }
    if let Some(details) = first.get("result").and_then(|v| v.get("exceptionDetails")) {
        return Err(format!("js exception: {details}"));
    }
    Ok(first
        .get("result")
        .and_then(|r| r.get("result"))
        .and_then(|r| r.get("value"))
        .cloned())
}

async fn click_at(ws_url: &str, x: f64, y: f64) -> Result<(), String> {
    let commands = vec![
        json!({"method": "Input.dispatchMouseEvent", "params": {"type": "mouseMoved", "x": x, "y": y}}),
        json!({"method": "Input.dispatchMouseEvent", "params": {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1}}),
        json!({"method": "Input.dispatchMouseEvent", "params": {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1}}),
    ];
    let responses = cdp_commands(ws_url, commands).await?;
    if let Some(error) = responses.iter().find_map(|r| r.get("error")) {
        return Err(format!("cdp input error: {error}"));
    }
    Ok(())
}

async fn click_expr(ws_url: &str, expression: &str) -> Result<(), String> {
    let value = eval_cdp(ws_url, expression)
        .await?
        .ok_or_else(|| "element rect not found".to_string())?;
    let x = value
        .get("x")
        .and_then(|v| v.as_f64())
        .ok_or_else(|| "no x coordinate".to_string())?;
    let y = value
        .get("y")
        .and_then(|v| v.as_f64())
        .ok_or_else(|| "no y coordinate".to_string())?;
    click_at(ws_url, x, y).await
}

async fn target_viewport(ws_url: &str) -> Option<(f64, f64)> {
    let value = eval_cdp(ws_url, "({ w: window.innerWidth, h: window.innerHeight })")
        .await
        .ok()??;
    let w = value.get("w").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let h = value.get("h").and_then(|v| v.as_f64()).unwrap_or(0.0);
    Some((w, h))
}

async fn wait_tab_viewport(ws_url: &str, tries: usize) -> bool {
    for _ in 0..tries {
        if let Some((w, h)) = target_viewport(ws_url).await {
            if w >= 300.0 && h >= 200.0 {
                return true;
            }
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    false
}

fn is_new_page_target(t: &Value, before_ids: &HashSet<String>) -> bool {
    let id = t.get("id").and_then(|v| v.as_str()).unwrap_or("");
    let u = target_url(t);
    let ty = t.get("type").and_then(|v| v.as_str()).unwrap_or("");
    ty == "page"
        && !before_ids.contains(id)
        && !u.contains("createflags=4370")
        && !u.contains("createflags=4354")
}

async fn wait_new_page_target(before_ids: &HashSet<String>, tries: usize) -> Option<Value> {
    for _ in 0..tries {
        tokio::time::sleep(Duration::from_millis(250)).await;
        let after = fetch_cef_targets().await?;
        let candidate = after
            .iter()
            .filter(|t| is_new_page_target(t, before_ids))
            .find(|t| target_url(t).contains("google.com"))
            .or_else(|| after.iter().find(|t| is_new_page_target(t, before_ids)));
        if let Some(t) = candidate {
            if target_ws(t).is_some() {
                return Some(t.clone());
            }
        }
    }
    None
}

/// Click the "+" button in the Steam overlay browser tab bar (chrome target
/// `about:blank?createflags=4370...`), wait for the new tab target and navigate
/// it to `url`. A real (trusted) CDP mouse click is used so Steam activates and
/// sizes the new tab properly; newly created tabs otherwise can stay at the
/// hidden 64x24 viewport and render blank until the overlay window is resized.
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

    let synthetic_click_expression = r#"(() => {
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
        let previous_tab = eval_cdp(&chrome_ws, OVERLAY_ACTIVE_TAB_EXPR)
            .await
            .ok()
            .flatten();

        // Prefer a trusted input click on "+" (the same path as a real click).
        let trusted_clicked = click_expr(&chrome_ws, OVERLAY_PLUS_RECT_EXPR).await.is_ok();
        let mut new_target = if trusted_clicked {
            wait_new_page_target(&before_ids, 12).await
        } else {
            None
        };

        // Fallback for the rare case when the trusted click could not be sent.
        if new_target.is_none() && !trusted_clicked {
            let commands = vec![json!({
                "method": "Runtime.evaluate",
                "params": {
                    "expression": synthetic_click_expression,
                    "userGesture": true,
                    "returnByValue": true
                }
            })];
            let clicked = match cdp_commands(&chrome_ws, commands).await {
                Ok(responses) => {
                    responses
                        .first()
                        .and_then(|r| r.get("result"))
                        .and_then(|r| r.get("result"))
                        .and_then(|r| r.get("value"))
                        .and_then(|v| v.as_str())
                        == Some("clicked")
                }
                Err(_) => false,
            };
            if clicked {
                new_target = wait_new_page_target(&before_ids, 12).await;
            }
        }

        let Some(new_target) = new_target else {
            continue;
        };
        let Some(ws_new) = target_ws(&new_target) else {
            continue;
        };

        // Make sure the new tab is active and sized before navigating. If the
        // viewport is still the tiny hidden one, click its tab in the overlay
        // tab strip with a trusted mouse event to make Steam resize it.
        if !wait_tab_viewport(&ws_new, 3).await {
            let _ = click_expr(&chrome_ws, OVERLAY_LAST_TAB_RECT_EXPR).await;
            let _ = wait_tab_viewport(&ws_new, 6).await;
        }

        let commands = vec![json!({"method": "Page.navigate", "params": { "url": url }})];
        let Ok(responses) = cdp_commands(&ws_new, commands).await else {
            continue;
        };
        if responses.first().and_then(|r| r.get("error")).is_some() {
            continue;
        }

        // Verify the viewport after navigation; nudge the tab once more if it
        // is still tiny.
        if !wait_tab_viewport(&ws_new, 4).await {
            let _ = click_expr(&chrome_ws, OVERLAY_LAST_TAB_RECT_EXPR).await;
            let _ = wait_tab_viewport(&ws_new, 5).await;
            if let Some((w, h)) = target_viewport(&ws_new).await {
                if w < 300.0 || h < 200.0 {
                    app_log(format!(
                        "open_tracker: new overlay tab viewport is still small ({w}x{h}) for {url}"
                    ));
                }
            }
        }

        // The "+" button switches Steam to the newly created tab. Click the
        // previously active tab in the overlay tab strip to return focus to it
        // while keeping the new tracker tab open in the background.
        if let Some(previous) = previous_tab {
            let previous_id = previous
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let previous_index = previous
                .get("index")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let id_literal =
                serde_json::to_string(&previous_id).unwrap_or_else(|_| "\"\"".to_string());
            let restore_expr = format!(
                r#"(() => {{
                    const tabs = [...document.querySelectorAll('[data-rfd-draggable-id]')];
                    let el = tabs.find(t => t.getAttribute('data-rfd-draggable-id') === {id_literal});
                    if (!el) el = tabs[{previous_index}];
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    if (r.width <= 0 || r.height <= 0) return null;
                    return {{ x: r.left + r.width / 2, y: r.top + r.height / 2 }};
                }})()"#
            );
            match click_expr(&chrome_ws, &restore_expr).await {
                Ok(()) => app_log("open_tracker: previous overlay tab kept active"),
                Err(err) => app_log(format!(
                    "open_tracker: failed to restore previous overlay tab: {err}"
                )),
            }
        }
        return Ok(());
    }
    Err("could not create a tab in overlay browser".to_string())
}

async fn bring_overlay_target_to_front(target: &Value) {
    if let Some(ws) = target_ws(target) {
        let _ = cdp_commands(&ws, vec![json!({"method": "Page.bringToFront"})]).await;
    }
}

/// Open a URL inside the Steam overlay CEF browser via the remote debugging
/// endpoint: if the same page is already open, do nothing; otherwise create a
/// new tab in the same overlay browser window. `window.open` is only a fallback.
/// The profile tab is brought back to the front afterwards so tracker tabs open
/// in the background without switching the user away from the profile.
async fn open_url_in_overlay(
    url: &str,
    preferred_profile_url: Option<&str>,
) -> Result<bool, String> {
    let targets = fetch_cef_targets()
        .await
        .ok_or_else(|| "Steam CEF endpoint unavailable".to_string())?;

    // Same tracker page already open (same tracker host and SteamID, ignoring
    // language prefixes/query/trailing slash): do not reload it and do not
    // open a duplicate tab.
    let already_open = targets
        .iter()
        .any(|t| is_same_tracker_page(&target_url(t), url));
    if already_open {
        app_log(format!(
            "open_tracker: already open in overlay, skipping: {url}"
        ));
        return Ok(false);
    }

    let wanted = preferred_profile_url.map(normalize_profile_url);
    let restore_target = targets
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
        .cloned();

    // Preferred way: add a neighboring tab in the overlay browser window.
    // open_in_new_overlay_tab restores the previously active tab in the tab
    // strip itself, so do not touch Page.bringToFront here (it may focus a
    // different profile tab when several profiles are open).
    if open_in_new_overlay_tab(url, &targets).await.is_ok() {
        return Ok(true);
    }

    // Fallback: open a new window from the overlay's profile page target.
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
    if let Some(restore) = restore_target.as_ref() {
        bring_overlay_target_to_front(restore).await;
        app_log("open_tracker: profile tab kept active");
    }
    Ok(true)
}

/// Open a tracker/Steam page inside the Steam overlay browser; falls back to
/// steam://openurl and then the default browser when no overlay target exists.
#[tauri::command]
pub async fn open_tracker(state: State<'_, AppState>, url: String) -> Result<(), String> {
    if !is_http_url(&url) {
        return Err("Invalid URL".to_string());
    }
    let _guard = OPEN_TRACKER_LOCK.lock().await;
    let preferred = state.overlay.current_url();
    match open_url_in_overlay(&url, preferred.as_deref()).await {
        Ok(true) => {
            app_log(format!("open_tracker: opened in Steam overlay: {url}"));
            return Ok(());
        }
        Ok(false) => return Ok(()),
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

/// Open tracker pages in the Steam overlay browser (one tab per URL, no
/// duplicates). Unlike `open_tracker`, never falls back to an external browser:
/// callers show a warning in the UI when the overlay is not available.
#[tauri::command]
pub async fn open_trackers_overlay(
    state: State<'_, AppState>,
    urls: Vec<String>,
) -> Result<Value, String> {
    if urls.iter().any(|url| !is_http_url(url)) {
        return Err("Invalid URL".to_string());
    }
    if urls.is_empty() {
        return Ok(json!({ "opened": 0, "skipped": 0, "failed": 0 }));
    }
    let _guard = OPEN_TRACKER_LOCK.lock().await;
    let targets = fetch_cef_targets()
        .await
        .ok_or_else(|| "Steam CEF endpoint unavailable".to_string())?;
    let overlay_ready = targets
        .iter()
        .any(|t| target_url(t).contains("createflags=4370"))
        || targets.iter().any(|t| is_profile_url(&target_url(t)));
    if !overlay_ready {
        return Err("Steam overlay browser is not open".to_string());
    }

    let preferred = state.overlay.current_url();
    let total = urls.len();
    let mut opened = 0usize;
    let mut skipped = 0usize;
    let mut failed = 0usize;
    let mut first_error: Option<String> = None;

    for (index, url) in urls.iter().enumerate() {
        match open_url_in_overlay(url, preferred.as_deref()).await {
            Ok(true) => {
                opened += 1;
                app_log(format!(
                    "open_trackers_overlay: opened in Steam overlay: {url}"
                ));
            }
            Ok(false) => skipped += 1,
            Err(err) => {
                failed += 1;
                app_log(format!(
                    "open_trackers_overlay: failed for {url}: {err}"
                ));
                if first_error.is_none() {
                    first_error = Some(err);
                }
                if opened == 0 && skipped == 0 {
                    failed = total - index;
                    break;
                }
            }
        }
    }

    let mut result = json!({ "opened": opened, "skipped": skipped, "failed": failed });
    if let Some(err) = first_error {
        result["error"] = json!(err);
    }
    Ok(result)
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
