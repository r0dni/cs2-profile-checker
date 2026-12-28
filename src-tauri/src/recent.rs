use serde_json::{json, Map, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::player_info::is_steamid64;
use crate::util::{app_log, data_dir, iso_now};

const MAX_RECENT: usize = 20;

/// Persistent list of the last players seen by the app (match roster/observed
/// player via GSI, profiles opened by the user). Kept local, capped at 20.
pub struct RecentStore {
    path: PathBuf,
    items: Mutex<Vec<Value>>,
}

impl Default for RecentStore {
    fn default() -> Self {
        Self::new()
    }
}

impl RecentStore {
    pub fn new() -> Self {
        let dir = data_dir().unwrap_or_else(std::env::temp_dir);
        let path = dir.join("recent.json");
        let items = load_recent(&path);
        Self {
            path,
            items: Mutex::new(items),
        }
    }

    #[cfg(test)]
    fn with_path(path: PathBuf) -> Self {
        let items = load_recent(&path);
        Self {
            path,
            items: Mutex::new(items),
        }
    }

    pub fn list(&self) -> Value {
        Value::Array(self.items.lock().unwrap().clone())
    }

    /// Insert/update a player at the top of the recent list.
    pub fn record(
        &self,
        steamid: &str,
        name: Option<&str>,
        source: &str,
        mode: Option<&str>,
        map: Option<&str>,
    ) {
        if !is_steamid64(steamid) {
            return;
        }
        let clean_name = name
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("unknown"))
            .unwrap_or("");
        let mut guard = self.items.lock().unwrap();
        let previous_name = guard
            .iter()
            .find(|v| v.get("steamid").and_then(Value::as_str) == Some(steamid))
            .and_then(|v| v.get("name").and_then(Value::as_str))
            .unwrap_or("")
            .to_string();
        guard.retain(|v| v.get("steamid").and_then(Value::as_str) != Some(steamid));
        let final_name = if clean_name.is_empty() {
            previous_name
        } else {
            clean_name.to_string()
        };
        let mut obj = Map::new();
        obj.insert("steamid".to_string(), json!(steamid));
        obj.insert("name".to_string(), json!(final_name));
        obj.insert("source".to_string(), json!(source));
        obj.insert("lastSeenAt".to_string(), json!(iso_now()));
        if let Some(mode) = mode.map(str::trim).filter(|s| !s.is_empty()) {
            obj.insert("mode".to_string(), json!(mode));
        }
        if let Some(map) = map.map(str::trim).filter(|s| !s.is_empty()) {
            obj.insert("map".to_string(), json!(map));
        }
        guard.insert(0, Value::Object(obj));
        guard.truncate(MAX_RECENT);
        drop(guard);
        self.persist();
    }

    pub fn clear(&self) {
        self.items.lock().unwrap().clear();
        self.persist();
    }

    fn persist(&self) {
        let snapshot = Value::Array(self.items.lock().unwrap().clone());
        let Some(parent) = self.path.parent() else {
            return;
        };
        if fs::create_dir_all(parent).is_err() {
            return;
        }
        let Ok(content) = serde_json::to_string_pretty(&snapshot) else {
            return;
        };
        let tmp = self.path.with_extension("json.tmp");
        if fs::write(&tmp, content.as_bytes()).is_err() {
            return;
        }
        if self.path.exists() {
            let backup = self.path.with_extension("json.bak");
            let _ = fs::copy(&self.path, &backup);
        }
        if let Err(err) = fs::rename(&tmp, &self.path) {
            let _ = fs::remove_file(&tmp);
            app_log(format!("recent.json save failed: {err}"));
        }
    }
}

fn load_recent(path: &PathBuf) -> Vec<Value> {
    let Ok(text) = fs::read_to_string(path) else {
        return Vec::new();
    };
    match serde_json::from_str::<Value>(&text) {
        Ok(Value::Array(items)) => {
            let mut out: Vec<Value> = items
                .into_iter()
                .filter(|v| {
                    v.get("steamid")
                        .and_then(Value::as_str)
                        .map(is_steamid64)
                        .unwrap_or(false)
                })
                .collect();
            out.truncate(MAX_RECENT);
            out
        }
        Ok(_) => {
            app_log("recent.json is not a JSON array, starting with empty recent list");
            Vec::new()
        }
        Err(err) => {
            app_log(format!("recent.json parse failed: {err}"));
            Vec::new()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "cs2-recent-{name}-{}-{}.json",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ))
    }

    #[test]
    fn records_dedupes_and_caps_at_twenty() {
        let path = temp_path("cap");
        let store = RecentStore::with_path(path.clone());
        for i in 0..25u64 {
            let id = format!("76561198000000{:03}", i);
            store.record(&id, Some(&format!("Player {i}")), "match", None, None);
        }
        let list = store.list();
        let arr = list.as_array().unwrap();
        assert_eq!(arr.len(), 20);
        assert_eq!(arr[0]["steamid"], json!("76561198000000024"));
        store.record("76561198000000024", None, "overlay", None, None);
        let list = store.list();
        let arr = list.as_array().unwrap();
        assert_eq!(arr.len(), 20);
        assert_eq!(arr[0]["source"], json!("overlay"));
        assert_eq!(arr[0]["name"], json!("Player 24"));
        let reloaded = RecentStore::with_path(path.clone());
        assert_eq!(reloaded.list().as_array().unwrap().len(), 20);
        store.clear();
        assert!(store.list().as_array().unwrap().is_empty());
        let _ = fs::remove_file(path);
    }
}
