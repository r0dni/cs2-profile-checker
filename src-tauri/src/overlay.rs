use crate::cdp::{cdp_commands, fetch_cef_targets, target_ws};
use crate::notes::NotesStore;
use crate::player_info::PlayerInfoService;
use crate::util::app_log;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// Last profile URL detected in the Steam overlay browser (CEF target list on
/// 127.0.0.1:8080 when Steam runs with `.cef-enable-remote-debugging`).
#[derive(Default)]
pub struct OverlayState {
    current_url: Mutex<Option<String>>,
}

impl OverlayState {
    pub fn current_url(&self) -> Option<String> {
        self.current_url.lock().unwrap().clone()
    }

    fn set_current(&self, url: Option<String>) {
        *self.current_url.lock().unwrap() = url;
    }
}

fn extract_profile_url(url: &str) -> Option<String> {
    let trimmed = url.trim();
    if !trimmed.contains("steamcommunity.com") {
        return None;
    }
    let after_host = trimmed.split("steamcommunity.com").nth(1)?;
    let path = after_host.split(['?', '#']).next().unwrap_or(after_host);
    let parts: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    if parts.len() >= 2 {
        if parts[0] == "profiles" && crate::player_info::is_steamid64(parts[1]) {
            return Some(format!(
                "https://steamcommunity.com/profiles/{}/",
                parts[1]
            ));
        }
        if parts[0] == "id" && !parts[1].is_empty() {
            return Some(format!("https://steamcommunity.com/id/{}/", parts[1]));
        }
    }
    None
}

fn raw_profile_identifier(url: &str) -> Option<String> {
    let after_host = url.split("steamcommunity.com").nth(1)?;
    let path = after_host.split(['?', '#']).next().unwrap_or(after_host);
    let parts: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    if parts.len() >= 2 && (parts[0] == "profiles" || parts[0] == "id") {
        Some(parts[1].to_string())
    } else {
        None
    }
}

fn note_payload(steamid: &str, note: Option<&Value>) -> Value {
    let mut text = String::new();
    let mut nickname = String::new();
    let mut history: Vec<String> = Vec::new();
    let mut updated_at = String::new();
    match note {
        Some(Value::String(s)) => text = s.clone(),
        Some(Value::Object(obj)) => {
            text = obj
                .get("text")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            nickname = obj
                .get("lastName")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            if let Some(arr) = obj.get("namesHistory").and_then(|v| v.as_array()) {
                history = arr
                    .iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect();
            }
            updated_at = obj
                .get("updatedAt")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
        }
        _ => {}
    }
    let has_note = !text.trim().is_empty();
    json!({
        "steamid": steamid,
        "nickname": nickname,
        "text": text,
        "history": history,
        "updatedAt": updated_at,
        "hasNote": has_note
    })
}

const NOTES_PANEL_SCRIPT: &str = r#"(() => {
  const P = __PAYLOAD__;
  const ROOT_ID = 'cs2-profile-checker-notes';
  function build() {
    if (!document.body) { setTimeout(build, 250); return; }
    let host = document.getElementById(ROOT_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = ROOT_ID;
      host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;';
      document.body.appendChild(host);
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>
        :host { all: initial; }
        .card { font-family: 'Segoe UI', Arial, sans-serif; width: 300px; max-width: 40vw; background:#1e1f29; border:1px solid #ff9900; border-radius:8px; box-shadow:0 8px 24px rgba(0,0,0,.55); color:#eee; overflow:hidden; font-size:13px; line-height:1.4; }
        .hdr { display:flex; align-items:center; gap:8px; padding:8px 10px; background:#252735; }
        .brand { color:#ff9900; font-weight:700; font-size:12px; letter-spacing:.3px; flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .btn { background:transparent; border:none; color:#aaa; cursor:pointer; font-size:14px; line-height:1; padding:2px 5px; border-radius:4px; }
        .btn:hover { background:rgba(255,255,255,.08); color:#fff; }
        .body { padding:9px 11px 11px; }
        .card.collapsed .body { display:none; }
        .name { color:#4cd137; font-weight:600; font-size:12px; margin-bottom:4px; word-break:break-word; }
        .note { white-space:pre-wrap; word-break:break-word; color:#f0f0f0; }
        .empty { color:#8a8a96; font-style:italic; }
        .meta { color:#8a8a96; font-size:11px; margin-top:7px; }
      </style>
      <div class="card">
        <div class="hdr">
          <span class="brand">CS2 Profile Checker</span>
          <button class="btn" type="button" data-act="toggle" title="Свернуть">—</button>
        </div>
        <div class="body">
          <div class="name"></div>
          <div class="note"></div>
          <div class="meta"></div>
        </div>
      </div>`;
      const card = shadow.querySelector('.card');
      const toggle = shadow.querySelector('[data-act="toggle"]');
      let wasCollapsed = false;
      try { wasCollapsed = sessionStorage.getItem('cs2pc-notes-collapsed') === '1'; } catch (e) {}
      if (wasCollapsed) card.classList.add('collapsed');
      if (card.classList.contains('collapsed')) toggle.textContent = '+';
      toggle.addEventListener('click', () => {
        card.classList.toggle('collapsed');
        const collapsed = card.classList.contains('collapsed');
        toggle.textContent = collapsed ? '+' : '—';
        try { sessionStorage.setItem('cs2pc-notes-collapsed', collapsed ? '1' : '0'); } catch (e) {}
      });
    }
    const shadow = host.shadowRoot;
    const nameEl = shadow.querySelector('.name');
    const noteEl = shadow.querySelector('.note');
    const metaEl = shadow.querySelector('.meta');
    nameEl.textContent = (P.nickname ? P.nickname + ' · ' : '') + P.steamid;
    if (P.text && P.text.trim()) {
      noteEl.className = 'note';
      noteEl.textContent = P.text;
    } else {
      noteEl.className = 'note empty';
      noteEl.textContent = 'Заметок нет';
    }
    let meta = '';
    if (P.history && P.history.length > 1) meta += 'AKA: ' + P.history.join(' → ') + '  ';
    if (P.updatedAt) {
      const d = new Date(P.updatedAt);
      if (!isNaN(d.getTime())) meta += 'обновлено ' + d.toLocaleString('ru-RU');
    }
    metaEl.textContent = meta.trim();
    host.dataset.steamid = P.steamid;
    host.dataset.sig = JSON.stringify(P);
  }
  build();
})()"#;

fn build_note_script(payload: &Value) -> String {
    let payload_json = serde_json::to_string(payload).unwrap_or_else(|_| "{}".to_string());
    NOTES_PANEL_SCRIPT.replace("__PAYLOAD__", &payload_json)
}

async fn panel_present(ws_url: &str) -> Result<bool, String> {
    let commands = vec![json!({
        "method": "Runtime.evaluate",
        "params": {
            "expression": "!!document.getElementById('cs2-profile-checker-notes')",
            "returnByValue": true
        }
    })];
    let responses = cdp_commands(ws_url, commands).await?;
    let first = responses
        .first()
        .ok_or_else(|| "empty cdp response".to_string())?;
    if let Some(error) = first.get("error") {
        return Err(error.to_string());
    }
    Ok(first
        .get("result")
        .and_then(|r| r.get("result"))
        .and_then(|r| r.get("value"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false))
}

async fn resolve_note_key(
    player_info: &PlayerInfoService,
    url: &str,
    cache: &mut HashMap<String, String>,
) -> String {
    if let Some(key) = cache.get(url) {
        return key.clone();
    }
    let resolved = player_info.resolve_steam_id(url).await;
    let key = if !resolved.is_empty() {
        resolved
    } else {
        raw_profile_identifier(url).unwrap_or_else(|| url.to_string())
    };
    cache.insert(url.to_string(), key.clone());
    key
}

/// Poll the Steam CEF debug endpoint, emit `overlay-profile` events when a
/// Steam profile page is opened in the in-game overlay, and inject the notes
/// panel into the profile page.
pub fn start_monitor(
    app: AppHandle,
    state: Arc<OverlayState>,
    notes: Arc<NotesStore>,
    player_info: Arc<PlayerInfoService>,
) {
    tauri::async_runtime::spawn(async move {
        let mut known_profiles: HashMap<String, String> = HashMap::new();
        let mut resolved_keys: HashMap<String, String> = HashMap::new();
        // target id -> (profile url, payload signature) for the injected panel.
        let mut injected: HashMap<String, (String, String)> = HashMap::new();
        let mut last_presence_check: HashMap<String, std::time::Instant> = HashMap::new();
        let mut inject_errors: HashMap<String, String> = HashMap::new();
        let mut current: Option<String> = None;
        let mut last_error = String::new();

        loop {
            let mut overlay_present = false;
            let mut profiles: Vec<(String, String)> = Vec::new();
            let mut targets: Vec<Value> = Vec::new();

            match fetch_cef_targets().await {
                Some(list) => {
                    last_error.clear();
                    for target in &list {
                        let title = target
                            .get("title")
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        if title.starts_with("SP Overlay") {
                            overlay_present = true;
                        }
                        if let Some(url) = target.get("url").and_then(|v| v.as_str()) {
                            if let Some(profile_url) = extract_profile_url(url) {
                                let id = target
                                    .get("id")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("");
                                if !id.is_empty()
                                    && !profiles.iter().any(|(pid, _)| pid == id)
                                {
                                    profiles.push((id.to_string(), profile_url));
                                }
                            }
                        }
                    }
                    targets = list;
                }
                None => {
                    if last_error != "unavailable" {
                        last_error = "unavailable".to_string();
                        app_log(
                            "Overlay monitor: Steam CEF endpoint not reachable (is Steam running?)",
                        );
                    }
                }
            }

            if overlay_present {
                // New target or an existing overlay target navigated to a
                // different Steam profile.
                let new_candidates: Vec<(String, String)> = profiles
                    .iter()
                    .filter(|(id, url)| {
                        known_profiles
                            .get(id)
                            .map(|known| known != url)
                            .unwrap_or(true)
                    })
                    .cloned()
                    .collect();

                for (_, url) in &new_candidates {
                    current = Some(url.clone());
                    app_log(format!("Overlay profile detected: {url}"));
                    let _ = app.emit("overlay-profile", json!({ "url": url }));
                    if let Some(window) = app.get_webview_window("main") {
                        if !window.is_visible().unwrap_or(false) {
                            crate::show_main_window_without_focus(&app);
                        }
                    }
                }

                if new_candidates.is_empty() {
                    let still_present = current
                        .as_ref()
                        .map(|c| profiles.iter().any(|(_, url)| url == c))
                        .unwrap_or(false);
                    if !still_present {
                        current = profiles.first().map(|(_, url)| url.clone());
                    }
                }
                state.set_current(current.clone());

                // Keep the notes panel in sync with the Rust notes store for
                // every profile tab open in the overlay.
                let active_ids: HashSet<String> = profiles.iter().map(|(id, _)| id.clone()).collect();
                injected.retain(|id, _| active_ids.contains(id));
                last_presence_check.retain(|id, _| active_ids.contains(id));
                inject_errors.retain(|id, _| active_ids.contains(id));

                let now = std::time::Instant::now();
                for (tid, url) in &profiles {
                    let key = resolve_note_key(&player_info, url, &mut resolved_keys).await;
                    let note_owned = notes
                        .get(&key)
                        .or_else(|| raw_profile_identifier(url).and_then(|raw| notes.get(&raw)));
                    let payload = note_payload(&key, note_owned.as_ref());
                    let sig = serde_json::to_string(&payload).unwrap_or_default();
                    let status = (url.clone(), sig);
                    let signature_changed = injected.get(tid) != Some(&status);
                    let due_for_check = last_presence_check
                        .get(tid)
                        .map(|t| now.duration_since(*t) >= Duration::from_secs(2))
                        .unwrap_or(true);
                    if !signature_changed && !due_for_check {
                        continue;
                    }
                    let Some(ws) = targets
                        .iter()
                        .find(|t| {
                            t.get("id").and_then(|v| v.as_str()) == Some(tid.as_str())
                        })
                        .and_then(target_ws)
                    else {
                        continue;
                    };

                    let mut should_inject = signature_changed;
                    if !should_inject {
                        last_presence_check.insert(tid.clone(), now);
                        match panel_present(&ws).await {
                            Ok(true) => {}
                            Ok(false) => should_inject = true,
                            Err(err) => {
                                if inject_errors.get(tid) != Some(&err) {
                                    app_log(format!(
                                        "Notes panel presence check failed for {url}: {err}"
                                    ));
                                    inject_errors.insert(tid.clone(), err);
                                }
                            }
                        }
                    }
                    if !should_inject {
                        continue;
                    }

                    let script = build_note_script(&payload);
                    let commands = vec![json!({
                        "method": "Runtime.evaluate",
                        "params": {
                            "expression": script,
                            "returnByValue": true
                        }
                    })];
                    match cdp_commands(&ws, commands).await {
                        Ok(responses) => {
                            let has_error = responses.iter().any(|r| {
                                r.get("error").is_some()
                                    || r.get("result")
                                        .and_then(|v| v.get("exceptionDetails"))
                                        .is_some()
                            });
                            if has_error {
                                let err_text = responses
                                    .iter()
                                    .filter_map(|r| {
                                        if let Some(error) = r.get("error") {
                                            return Some(error.to_string());
                                        }
                                        r.get("result")
                                            .and_then(|v| v.get("exceptionDetails"))
                                            .map(|details| {
                                                details
                                                    .get("exception")
                                                    .and_then(|e| e.get("description"))
                                                    .and_then(|d| d.as_str())
                                                    .map(|s| s.to_string())
                                                    .unwrap_or_else(|| details.to_string())
                                            })
                                    })
                                    .collect::<Vec<_>>()
                                    .join("; ");
                                if inject_errors.get(tid) != Some(&err_text) {
                                    app_log(format!(
                                        "Notes panel inject error for {url}: {err_text}"
                                    ));
                                    inject_errors.insert(tid.clone(), err_text);
                                }
                            } else {
                                injected.insert(tid.clone(), status);
                                last_presence_check.insert(tid.clone(), now);
                                inject_errors.remove(tid);
                                app_log(format!("Notes panel updated: {url}"));
                            }
                        }
                        Err(err) => {
                            if inject_errors.get(tid) != Some(&err) {
                                app_log(format!("Notes panel inject failed for {url}: {err}"));
                                inject_errors.insert(tid.clone(), err);
                            }
                        }
                    }
                }
            } else {
                current = None;
                state.set_current(None);
                injected.clear();
                last_presence_check.clear();
                inject_errors.clear();
            }

            known_profiles = profiles.into_iter().collect();
            tokio::time::sleep(Duration::from_millis(600)).await;
        }
    });
}
