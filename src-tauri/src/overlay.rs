use crate::cdp::{cdp_commands, fetch_cef_targets, target_ws};
use crate::notes::NotesStore;
use crate::player_info::PlayerInfoService;
use crate::tags::TagsStore;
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

fn note_payload(
    steamid: &str,
    note: Option<&Value>,
    api_base: &str,
    tags: &Value,
) -> Value {
    let mut text = String::new();
    let mut nickname = String::new();
    let mut history: Vec<String> = Vec::new();
    let mut updated_at = String::new();
    let mut first_viewed_at = String::new();
    let mut last_viewed_at = String::new();
    let mut view_count: u64 = 0;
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
            first_viewed_at = obj
                .get("firstViewedAt")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            last_viewed_at = obj
                .get("lastViewedAt")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            view_count = obj
                .get("viewCount")
                .and_then(|v| v.as_u64())
                .or_else(|| {
                    obj.get("views")
                        .and_then(|v| v.as_array())
                        .map(|arr| arr.len() as u64)
                })
                .unwrap_or(0);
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
        "firstViewedAt": first_viewed_at,
        "lastViewedAt": last_viewed_at,
        "viewCount": view_count,
        "tags": tags,
        "hasNote": has_note,
        "apiBase": api_base
    })
}

const NOTES_PANEL_SCRIPT: &str = r#"(() => {
  const P = __PAYLOAD__;
  const ROOT_ID = 'cs2-profile-checker-notes';
  if (!window.__cs2pcWheelFix) {
    window.__cs2pcWheelFix = true;
    try {
      const wheelStyle = document.createElement('style');
      wheelStyle.id = 'cs2pc-wheel-fix';
      wheelStyle.textContent = 'html, body { overflow-x: hidden !important; overscroll-behavior-x: none !important; }';
      (document.head || document.documentElement).appendChild(wheelStyle);
      document.addEventListener('wheel', (e) => {
        if (!e.shiftKey && !e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          e.preventDefault();
          window.scrollBy(0, e.deltaX);
        }
      }, { passive: false, capture: true });
    } catch (e) {}
  }
  function build() {
    if (!document.body) { setTimeout(build, 250); return; }
    let host = document.getElementById(ROOT_ID);
    if (host && (host.dataset.panelVersion !== '6' || !host.__cs2pc || !host.shadowRoot || !host.shadowRoot.querySelector('textarea.note') || !host.shadowRoot.querySelector('.tags'))) {
      host.remove();
      host = null;
    }
    if (!host) {
      host = document.createElement('div');
      host.id = ROOT_ID;
      host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;';
      document.body.appendChild(host);
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>
        :host { all: initial; }
        .card { font-family: 'Segoe UI', Arial, sans-serif; width: 320px; max-width: 42vw; background:#1e1f29; border:1px solid #ff9900; border-radius:8px; box-shadow:0 8px 24px rgba(0,0,0,.55); color:#eee; overflow:hidden; font-size:13px; line-height:1.4; }
        .hdr { display:flex; align-items:center; gap:8px; padding:8px 10px; background:#252735; }
        .brand { color:#ff9900; font-weight:700; font-size:12px; letter-spacing:.3px; flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .btn { background:transparent; border:none; color:#aaa; cursor:pointer; font-size:14px; line-height:1; padding:2px 5px; border-radius:4px; }
        .btn:hover { background:rgba(255,255,255,.08); color:#fff; }
        .body { padding:9px 11px 11px; }
        .card.collapsed .body { display:none; }
        .name { color:#4cd137; font-weight:600; font-size:12px; margin-bottom:5px; word-break:break-word; }
        .tags { display:flex; flex-wrap:wrap; gap:4px; margin-bottom:6px; }
        .tags:empty { display:none; }
        .tag { border:1px solid transparent; border-radius:4px; padding:2px 7px; font-size:10.5px; font-weight:700; cursor:pointer; background:#2a2c3d; color:#cfd3e0; }
        .tag:hover { filter:brightness(1.15); }
        .tag[data-color="danger"] { background:rgba(239,68,68,.15); border-color:rgba(239,68,68,.45); color:#f87171; }
        .tag[data-color="warning"] { background:rgba(245,158,11,.15); border-color:rgba(245,158,11,.45); color:#fbbf24; }
        .tag[data-color="success"] { background:rgba(16,185,129,.12); border-color:rgba(16,185,129,.35); color:#34d399; }
        .tag[data-color="info"] { background:rgba(14,165,233,.1); border-color:rgba(14,165,233,.3); color:#38bdf8; }
        textarea.note { width:100%; min-height:64px; max-height:200px; box-sizing:border-box; resize:vertical; background:#151620; color:#f0f0f0; border:1px solid #3a3d52; border-radius:5px; padding:6px 8px; font-family:inherit; font-size:12.5px; line-height:1.4; outline:none; }
        textarea.note:focus { border-color:#ff9900; }
        textarea.note::placeholder { color:#7d7f90; font-style:italic; }
        .card[data-color="danger"] { border-color:#ef4444; background:#3a1d22; box-shadow:0 8px 24px rgba(239,68,68,.35); }
        .card[data-color="danger"] .hdr { background:#57262e; }
        .card[data-color="warning"] { border-color:#f59e0b; background:#3b2e18; box-shadow:0 8px 24px rgba(245,158,11,.32); }
        .card[data-color="warning"] .hdr { background:#5a441f; }
        .card[data-color="success"] { border-color:#10b981; background:#17352d; box-shadow:0 8px 24px rgba(16,185,129,.3); }
        .card[data-color="success"] .hdr { background:#1f5042; }
        .card[data-color="info"] { border-color:#0ea5e9; background:#163044; box-shadow:0 8px 24px rgba(14,165,233,.3); }
        .card[data-color="info"] .hdr { background:#1e4864; }
        .row { display:flex; align-items:center; gap:8px; margin-top:7px; }
        .save { background:#ff9900; color:#1a1b24; border:none; border-radius:5px; padding:5px 12px; font-weight:700; font-size:12px; cursor:pointer; }
        .save:hover { background:#ffab33; }
        .save:disabled { opacity:.55; cursor:default; }
        .status { color:#9ad39b; font-size:11px; flex:1; word-break:break-word; }
        .status.err { color:#ff7676; }
        .meta { color:#8a8a96; font-size:11px; margin-top:6px; }
      </style>
      <div class="card">
        <div class="hdr">
          <span class="brand">CS2 Profile Checker</span>
          <button class="btn" type="button" data-act="toggle" title="Свернуть">—</button>
        </div>
        <div class="body">
          <div class="name"></div>
          <div class="tags"></div>
          <textarea class="note" spellcheck="false" placeholder="Заметок нет — можно написать..."></textarea>
          <div class="row">
            <button class="save" type="button" data-act="save">Сохранить</button>
            <span class="status"></span>
          </div>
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
      const noteEl = shadow.querySelector('textarea.note');
      const saveBtn = shadow.querySelector('[data-act="save"]');
      const statusEl = shadow.querySelector('.status');
      host.__cs2pc = { payload: P, dirty: false, saving: false };
      host.dataset.panelVersion = '6';
      noteEl.addEventListener('input', () => {
        host.__cs2pc.dirty = true;
        statusEl.className = 'status';
        statusEl.textContent = 'Не сохранено';
        applyNoteColor();
        if (host.__cs2pc.autoTimer) clearTimeout(host.__cs2pc.autoTimer);
        host.__cs2pc.autoTimer = setTimeout(() => {
          if (host.__cs2pc && host.__cs2pc.dirty && !host.__cs2pc.saving) saveNote();
        }, 1500);
      });
      noteEl.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          saveNote();
        }
      });
      saveBtn.addEventListener('click', saveNote);
      host.__cs2pc.applyAck = function(ok, id, updatedAt, errorText) {
        const st = host.__cs2pc;
        if (!st || String(st.pendingId || '') !== String(id)) return;
        st.saving = false;
        st.pendingId = null;
        saveBtn.disabled = false;
        delete host.dataset.pendingSave;
        if (ok) {
          const savedText = st.pendingText || noteEl.value;
          st.payload.text = savedText;
          if (updatedAt) st.payload.updatedAt = updatedAt;
          if (noteEl.value === savedText) {
            st.dirty = false;
            statusEl.className = 'status';
            statusEl.textContent = 'Сохранено';
            setTimeout(() => {
              if (statusEl.textContent === 'Сохранено') statusEl.textContent = '';
            }, 2500);
          } else {
            st.dirty = true;
            statusEl.className = 'status';
            statusEl.textContent = 'Есть несохранённые изменения';
          }
          applyNoteColor();
          renderMeta();
        } else {
          statusEl.className = 'status err';
          statusEl.textContent = 'Ошибка: ' + (errorText || 'не удалось сохранить');
        }
      };
      function saveNote() {
        const st = host.__cs2pc;
        if (!st || st.saving) return;
        if (st.autoTimer) {
          clearTimeout(st.autoTimer);
          st.autoTimer = null;
        }
        st.saving = true;
        saveBtn.disabled = true;
        st.pendingText = noteEl.value;
        const id = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
        st.pendingId = id;
        statusEl.className = 'status';
        statusEl.textContent = 'Сохранение...';
        host.dataset.pendingSave = JSON.stringify({
          id: id,
          steamid: st.payload.steamid,
          text: st.pendingText,
          lastName: st.payload.nickname || '',
          namesHistory: st.payload.history || []
        });
        setTimeout(() => {
          if (host.__cs2pc && host.__cs2pc.pendingId === id) {
            host.__cs2pc.saving = false;
            host.__cs2pc.pendingId = null;
            saveBtn.disabled = false;
            delete host.dataset.pendingSave;
            statusEl.className = 'status err';
            statusEl.textContent = 'Нет ответа приложения';
          }
        }, 5000);
      }
    }
    const st = host.__cs2pc || (host.__cs2pc = { payload: P, dirty: false, saving: false });
    st.payload = P;
    const shadow = host.shadowRoot;
    const nameEl = shadow.querySelector('.name');
    const noteEl = shadow.querySelector('textarea.note');
    const metaEl = shadow.querySelector('.meta');
    const tagsEl = shadow.querySelector('.tags');
    nameEl.textContent = (P.nickname ? P.nickname + ' · ' : '') + P.steamid;
    if (!st.dirty && shadow.activeElement !== noteEl) {
      noteEl.value = P.text || '';
    }
    function renderTags() {
      tagsEl.innerHTML = '';
      const list = Array.isArray(st.payload.tags) ? st.payload.tags : [];
      list.forEach(tag => {
        if (!tag || !tag.name) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tag';
        btn.setAttribute('data-color', tag.color || 'info');
        btn.textContent = tag.name;
        btn.addEventListener('click', () => {
          const current = noteEl.value.trim();
          noteEl.value = current ? current + ', ' + tag.name : tag.name;
          noteEl.dispatchEvent(new Event('input', { bubbles: true }));
          noteEl.focus();
        });
        tagsEl.appendChild(btn);
      });
      applyNoteColor();
    }
    const TAG_COLOR_PRIORITY = ['danger', 'warning', 'success', 'info'];
    function noteTagColor(text) {
      const list = Array.isArray(st.payload.tags) ? st.payload.tags : [];
      if (!text || !text.trim()) return '';
      const lower = text.toLowerCase();
      let best = '';
      let bestRank = TAG_COLOR_PRIORITY.length;
      list.forEach(tag => {
        if (!tag || !tag.name) return;
        const name = String(tag.name).toLowerCase();
        if (!name || lower.indexOf(name) === -1) return;
        const color = TAG_COLOR_PRIORITY.indexOf(tag.color) === -1 ? 'info' : tag.color;
        const rank = TAG_COLOR_PRIORITY.indexOf(color);
        if (rank < bestRank) {
          bestRank = rank;
          best = color;
        }
      });
      return best;
    }
    function applyNoteColor() {
      const color = noteTagColor(noteEl.value);
      const cardEl = shadow.querySelector('.card');
      if (!cardEl) return;
      if (color) cardEl.setAttribute('data-color', color);
      else cardEl.removeAttribute('data-color');
    }
    renderTags();
    renderMeta();
    function renderMeta() {
      const cur = host.__cs2pc.payload;
      let meta = '';
      if (cur.viewCount > 0 && cur.lastViewedAt) {
        const vd = new Date(cur.lastViewedAt);
        if (!isNaN(vd.getTime())) {
          meta += '👁 просмотрен ' + vd.toLocaleString('ru-RU') + (cur.viewCount > 1 ? ' (' + cur.viewCount + ' раз) ' : ' ');
        }
      }
      if (cur.history && cur.history.length > 1) meta += 'AKA: ' + cur.history.join(' → ') + '  ';
      if (cur.updatedAt) {
        const d = new Date(cur.updatedAt);
        if (!isNaN(d.getTime())) meta += 'обновлено ' + d.toLocaleString('ru-RU');
      }
      metaEl.textContent = meta.trim();
      host.dataset.steamid = cur.steamid;
      host.dataset.sig = JSON.stringify(cur);
    }
  }
  build();
})()"#;

fn build_note_script(payload: &Value) -> String {
    let payload_json = serde_json::to_string(payload).unwrap_or_else(|_| "{}".to_string());
    NOTES_PANEL_SCRIPT.replace("__PAYLOAD__", &payload_json)
}

const PANEL_STATE_EXPR: &str = r#"(() => {
  const h = document.getElementById('cs2-profile-checker-notes');
  if (!h) return { present: false };
  let pending = null;
  try { pending = h.dataset.pendingSave ? JSON.parse(h.dataset.pendingSave) : null; } catch (e) {}
  return { present: true, pending: pending };
})()"#;

async fn eval_target(ws_url: &str, expression: &str) -> Result<Option<Value>, String> {
    let commands = vec![json!({
        "method": "Runtime.evaluate",
        "params": {
            "expression": expression,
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
    if let Some(details) = first.get("result").and_then(|v| v.get("exceptionDetails")) {
        return Err(details.to_string());
    }
    Ok(first
        .get("result")
        .and_then(|r| r.get("result"))
        .and_then(|r| r.get("value"))
        .cloned())
}

async fn panel_state(ws_url: &str) -> Result<Value, String> {
    eval_target(ws_url, PANEL_STATE_EXPR)
        .await
        .map(|v| v.unwrap_or_else(|| json!({"present": false})))
}

async fn ack_overlay_save(
    ws_url: &str,
    ok: bool,
    id: &str,
    updated_at: &str,
    error_text: &str,
) -> Result<(), String> {
    let id_json = serde_json::to_string(id).unwrap_or_else(|_| "\"\"".to_string());
    let updated_json =
        serde_json::to_string(updated_at).unwrap_or_else(|_| "\"\"".to_string());
    let error_json = serde_json::to_string(error_text).unwrap_or_else(|_| "\"\"".to_string());
    let ok_lit = if ok { "true" } else { "false" };
    let expression = format!(
        "(() => {{ const h = document.getElementById('cs2-profile-checker-notes'); if (!h || !h.__cs2pc || typeof h.__cs2pc.applyAck !== 'function') return 'no-panel'; h.__cs2pc.applyAck({ok_lit}, {id_json}, {updated_json}, {error_json}); return 'ack'; }})()"
    );
    eval_target(ws_url, &expression).await.map(|_| ())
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
    tags: Arc<TagsStore>,
    player_info: Arc<PlayerInfoService>,
) {
    tauri::async_runtime::spawn(async move {
        let mut known_profiles: HashMap<String, String> = HashMap::new();
        let mut resolved_keys: HashMap<String, String> = HashMap::new();
        // target id -> (profile url, payload signature) for the injected panel.
        let mut injected: HashMap<String, (String, String)> = HashMap::new();
        let mut last_presence_check: HashMap<String, std::time::Instant> = HashMap::new();
        let mut last_processed_save: HashMap<String, String> = HashMap::new();
        let mut inject_errors: HashMap<String, String> = HashMap::new();
        let mut current: Option<String> = None;
        let mut last_error = String::new();
        let gsi_port: u16 = std::env::var("GSI_PORT")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(3000);
        let api_base = format!("http://127.0.0.1:{gsi_port}");

        loop {
            let tags_value = tags.list();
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
                last_processed_save.retain(|id, _| active_ids.contains(id));
                inject_errors.retain(|id, _| active_ids.contains(id));

                let now = std::time::Instant::now();
                for (tid, url) in &profiles {
                    let key = resolve_note_key(&player_info, url, &mut resolved_keys).await;
                    let note_owned = notes
                        .get(&key)
                        .or_else(|| raw_profile_identifier(url).and_then(|raw| notes.get(&raw)));
                    let payload = note_payload(&key, note_owned.as_ref(), &api_base, &tags_value);
                    let sig = serde_json::to_string(&payload).unwrap_or_default();
                    let status = (url.clone(), sig);
                    let signature_changed = injected.get(tid) != Some(&status);
                    let due_for_check = last_presence_check
                        .get(tid)
                        .map(|t| now.duration_since(*t) >= Duration::from_millis(600))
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
                        match panel_state(&ws).await {
                            Ok(state) => {
                                let present = state
                                    .get("present")
                                    .and_then(|v| v.as_bool())
                                    .unwrap_or(false);
                                if !present {
                                    should_inject = true;
                                } else if let Some(pending) =
                                    state.get("pending").filter(|v| v.is_object())
                                {
                                    let save_id = pending
                                        .get("id")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("")
                                        .to_string();
                                    if !save_id.is_empty()
                                        && last_processed_save.get(tid) != Some(&save_id)
                                    {
                                        let text = pending
                                            .get("text")
                                            .and_then(|v| v.as_str())
                                            .unwrap_or("");
                                        let last_name = pending
                                            .get("lastName")
                                            .and_then(|v| v.as_str());
                                        let history = pending
                                            .get("namesHistory")
                                            .and_then(|v| v.as_array())
                                            .map(|arr| {
                                                arr.iter()
                                                    .filter_map(|v| {
                                                        v.as_str().map(|s| s.to_string())
                                                    })
                                                    .collect::<Vec<_>>()
                                            });
                                        let pending_key = pending
                                            .get("steamid")
                                            .and_then(|v| v.as_str())
                                            .unwrap_or("");
                                        let note_key = if !pending_key.is_empty()
                                            && pending_key.len() <= 64
                                            && pending_key.chars().all(|c| {
                                                c.is_ascii_alphanumeric() || c == '_' || c == '-'
                                            }) {
                                            pending_key
                                        } else {
                                            key.as_str()
                                        };
                                        match notes.update_text(
                                            note_key, text, last_name, history,
                                        ) {
                                            Ok(note) => {
                                                last_processed_save
                                                    .insert(tid.clone(), save_id.clone());
                                                let updated_at = note
                                                    .get("updatedAt")
                                                    .and_then(|v| v.as_str())
                                                    .unwrap_or("");
                                                if let Err(err) = ack_overlay_save(
                                                    &ws, true, &save_id, updated_at, "",
                                                )
                                                .await
                                                {
                                                    app_log(format!(
                                                        "Overlay note ack failed for {url}: {err}"
                                                    ));
                                                }
                                                app_log(format!(
                                                    "Overlay note saved: {note_key}"
                                                ));
                                            }
                                            Err(err) => {
                                                last_processed_save
                                                    .insert(tid.clone(), save_id.clone());
                                                let _ = ack_overlay_save(
                                                    &ws, false, &save_id, "", &err,
                                                )
                                                .await;
                                                app_log(format!(
                                                    "Overlay note save failed for {url}: {err}"
                                                ));
                                            }
                                        }
                                    }
                                }
                            }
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
                last_processed_save.clear();
                inject_errors.clear();
            }

            known_profiles = profiles.into_iter().collect();
            tokio::time::sleep(Duration::from_millis(600)).await;
        }
    });
}
