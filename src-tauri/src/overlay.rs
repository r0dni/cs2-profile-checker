use crate::util::app_log;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;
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

/// Poll the Steam CEF debug endpoint and emit `overlay-profile` events when a
/// new Steam profile target appears in the in-game overlay (or an existing
/// overlay profile tab navigates to another profile).
pub fn start_monitor(app: AppHandle, state: std::sync::Arc<OverlayState>) {
    tauri::async_runtime::spawn(async move {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_millis(700))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        let mut known_profiles: HashMap<String, String> = HashMap::new();
        let mut current: Option<String> = None;
        let mut last_error = String::new();

        loop {
            let mut overlay_present = false;
            let mut profiles: Vec<(String, String)> = Vec::new();

            match client.get("http://127.0.0.1:8080/json/list").send().await {
                Ok(resp) => {
                    last_error.clear();
                    if let Ok(targets) = resp.json::<Vec<Value>>().await {
                        for target in &targets {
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
                    }
                }
                Err(err) => {
                    let text = err.to_string();
                    if text != last_error {
                        last_error = text;
                        app_log(
                            "Overlay monitor: Steam CEF endpoint not reachable (is Steam running?)",
                        );
                    }
                }
            }

            if overlay_present {
                // A brand new target or an existing overlay target that navigated
                // to a different Steam profile.
                let new_candidate = profiles
                    .iter()
                    .find(|(id, url)| {
                        known_profiles
                            .get(id)
                            .map(|known| known != url)
                            .unwrap_or(true)
                    })
                    .cloned();

                if let Some((_, url)) = new_candidate {
                    current = Some(url.clone());
                    app_log(format!("Overlay profile detected: {url}"));
                    let _ = app.emit("overlay-profile", serde_json::json!({ "url": url }));
                    if let Some(window) = app.get_webview_window("main") {
                        if !window.is_visible().unwrap_or(false) {
                            crate::show_main_window_without_focus(&app);
                        }
                    }
                } else {
                    let still_present = current
                        .as_ref()
                        .map(|c| profiles.iter().any(|(_, url)| url == c))
                        .unwrap_or(false);
                    if !still_present {
                        current = profiles.first().map(|(_, url)| url.clone());
                    }
                }
                state.set_current(current.clone());
            } else {
                current = None;
                state.set_current(None);
            }

            known_profiles = profiles.into_iter().collect();
            tokio::time::sleep(Duration::from_millis(600)).await;
        }
    });
}
