use serde_json::{json, Map, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use crate::util::{app_log, data_dir};

/// Notes storage shared between the desktop UI and the Steam overlay panel.
/// Persisted as `notes.json` in `%LOCALAPPDATA%\cs2-profile-checker\`.
pub struct NotesStore {
    path: PathBuf,
    data: Mutex<Map<String, Value>>,
    revision: AtomicU64,
}

impl Default for NotesStore {
    fn default() -> Self {
        Self::new()
    }
}

impl NotesStore {
    pub fn new() -> Self {
        let dir = data_dir().unwrap_or_else(std::env::temp_dir);
        let path = dir.join("notes.json");
        let data = load_notes(&path);
        Self {
            path,
            data: Mutex::new(data),
            revision: AtomicU64::new(0),
        }
    }

    #[cfg(test)]
    pub fn with_path(path: PathBuf) -> Self {
        let data = load_notes(&path);
        Self {
            path,
            data: Mutex::new(data),
            revision: AtomicU64::new(0),
        }
    }

    /// Monotonic local change counter used by cloud auto-sync to notice edits
    /// made from the UI, the overlay panel or GSI.
    pub fn revision(&self) -> u64 {
        self.revision.load(Ordering::Relaxed)
    }

    pub fn get_all(&self) -> Value {
        Value::Object(self.data.lock().unwrap().clone())
    }

    pub fn get(&self, key: &str) -> Option<Value> {
        self.data.lock().unwrap().get(key).cloned()
    }

    pub fn set(&self, key: String, value: Value) -> Result<(), String> {
        {
            let mut map = self.data.lock().unwrap();
            map.insert(key, value);
        }
        self.persist()
    }

    pub fn remove(&self, key: &str) -> Result<(), String> {
        {
            let mut map = self.data.lock().unwrap();
            map.remove(key);
        }
        self.persist()
    }

    pub fn set_many(&self, entries: Map<String, Value>) -> Result<(), String> {
        {
            let mut map = self.data.lock().unwrap();
            for (key, value) in entries {
                map.insert(key, value);
            }
        }
        self.persist()
    }

    /// Replace the whole notes map (used by cloud sync after merging a remote
    /// snapshot). Does nothing when the data is identical.
    pub fn replace_all(&self, data: Map<String, Value>) -> Result<(), String> {
        {
            let mut map = self.data.lock().unwrap();
            if *map == data {
                return Ok(());
            }
            *map = data;
        }
        self.persist()
    }

    /// Update only the note text (called from the Steam overlay panel), preserving
    /// nickname history, view history and refreshing `updatedAt`.
    pub fn update_text(
        &self,
        key: &str,
        text: &str,
        last_name: Option<&str>,
        history: Option<Vec<String>>,
    ) -> Result<Value, String> {
        let existing = self.get(key);
        let mut obj = match existing {
            Some(Value::Object(map)) => map,
            Some(Value::String(s)) => {
                let mut map = Map::new();
                map.insert("text".to_string(), Value::String(s));
                map
            }
            _ => Map::new(),
        };
        let old_text = obj
            .get("text")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let mut nickname = obj
            .get("lastName")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let mut names: Vec<String> = obj
            .get("namesHistory")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default();
        if let Some(name) = last_name {
            let name = name.trim();
            if !name.is_empty() {
                nickname = name.to_string();
            }
        }
        if let Some(hist) = history {
            for item in hist {
                let item = item.trim();
                if !item.is_empty() && !names.iter().any(|n| n == item) {
                    names.push(item.to_string());
                }
            }
        }
        if !nickname.is_empty() && !names.iter().any(|n| n == &nickname) {
            names.push(nickname.clone());
        }
        let now = crate::util::iso_now();
        if old_text != text && !old_text.is_empty() {
            let mut history: Vec<Value> = obj
                .get("textHistory")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            history.push(json!({ "at": now, "text": old_text }));
            if history.len() > 20 {
                let skip = history.len() - 20;
                history.drain(0..skip);
            }
            obj.insert("textHistory".to_string(), Value::Array(history));
        }
        if !obj.contains_key("createdAt") {
            obj.insert("createdAt".to_string(), Value::String(now.clone()));
        }
        obj.insert("text".to_string(), Value::String(text.to_string()));
        obj.insert("lastName".to_string(), Value::String(nickname));
        obj.insert(
            "namesHistory".to_string(),
            Value::Array(names.into_iter().map(Value::String).collect()),
        );
        obj.insert("updatedAt".to_string(), Value::String(now));
        let note = Value::Object(obj);
        self.set(key.to_string(), note.clone())?;
        Ok(note)
    }

    /// Append a profile view event (full history with date and source) to the
    /// player's record, preserving note text/nickname fields.
    pub fn record_view(&self, key: &str, source: &str) -> Result<Value, String> {
        if source != "overlay" && source != "input" && source != "match" {
            return Err("Invalid view source".to_string());
        }
        let existing = self.get(key);
        let mut obj = match existing {
            Some(Value::Object(map)) => map,
            Some(Value::String(s)) => {
                let mut map = Map::new();
                map.insert("text".to_string(), Value::String(s));
                map
            }
            _ => Map::new(),
        };
        let now = crate::util::iso_now();
        let mut views: Vec<Value> = obj
            .get("views")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        views.push(json!({ "at": now, "source": source }));
        let first_viewed = obj
            .get("firstViewedAt")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| now.clone());
        if !obj.contains_key("createdAt") {
            obj.insert("createdAt".to_string(), Value::String(now.clone()));
        }
        obj.insert("views".to_string(), Value::Array(views.clone()));
        obj.insert("viewCount".to_string(), json!(views.len()));
        obj.insert("firstViewedAt".to_string(), Value::String(first_viewed));
        obj.insert("lastViewedAt".to_string(), Value::String(now));
        let record = Value::Object(obj);
        self.set(key.to_string(), record.clone())?;
        Ok(record)
    }

    /// Replace current notes with the latest `notes.json.bak` backup.
    pub fn restore_backup(&self) -> Result<Value, String> {
        let backup = self.path.with_extension("json.bak");
        let text = fs::read_to_string(&backup).map_err(|e| e.to_string())?;
        let parsed: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        let Value::Object(map) = parsed else {
            return Err("backup is not a JSON object".to_string());
        };
        self.replace_all(map)?;
        Ok(self.get_all())
    }

    fn persist(&self) -> Result<(), String> {
        let snapshot = Value::Object(self.data.lock().unwrap().clone());
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let content = serde_json::to_string_pretty(&snapshot).map_err(|e| e.to_string())?;
        let tmp = self.path.with_extension("json.tmp");
        fs::write(&tmp, content.as_bytes()).map_err(|e| e.to_string())?;
        if self.path.exists() {
            let backup = self.path.with_extension("json.bak");
            // Rotate .bak -> .bak.1 -> ... -> .bak.5 before saving a new backup.
            for index in (1..=5).rev() {
                let from = if index == 1 {
                    backup.clone()
                } else {
                    self.path.with_extension(format!("json.bak.{}", index - 1))
                };
                let to = self.path.with_extension(format!("json.bak.{}", index));
                if from.exists() {
                    let _ = fs::rename(&from, &to);
                }
            }
            let _ = fs::copy(&self.path, &backup);
        }
        fs::rename(&tmp, &self.path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            e.to_string()
        })?;
        self.revision.fetch_add(1, Ordering::Relaxed);
        self.revision.fetch_add(1, Ordering::Relaxed);
        Ok(())
    }
}

fn load_notes(path: &PathBuf) -> Map<String, Value> {
    let Ok(text) = fs::read_to_string(path) else {
        return Map::new();
    };
    match serde_json::from_str::<Value>(&text) {
        Ok(Value::Object(map)) => map,
        Ok(_) => {
            app_log("notes.json is not a JSON object, starting with empty notes");
            Map::new()
        }
        Err(err) => {
            app_log(format!("notes.json parse failed: {err}"));
            Map::new()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "cs2-notes-{name}-{}-{}.json",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ))
    }

    #[test]
    fn update_text_keeps_history_and_restore_backup_works() {
        let path = temp_path("history");
        let store = NotesStore::with_path(path.clone());
        let first = store
            .update_text("76561198000000001", "first", Some("Nick"), None)
            .unwrap();
        assert_eq!(first["text"], json!("first"));
        assert_eq!(first["lastName"], json!("Nick"));
        assert!(first.get("createdAt").is_some());
        let second = store
            .update_text("76561198000000001", "second", None, None)
            .unwrap();
        let history = second["textHistory"].as_array().unwrap();
        assert_eq!(history.len(), 1);
        assert_eq!(history[0]["text"], json!("first"));
        let restored = store.restore_backup().unwrap();
        assert_eq!(restored["76561198000000001"]["text"], json!("first"));
        assert_eq!(
            store.get("76561198000000001").unwrap()["text"],
            json!("first")
        );
        let _ = fs::remove_file(path);
    }

    #[test]
    fn record_view_accepts_match_source() {
        let path = temp_path("view");
        let store = NotesStore::with_path(path.clone());
        let record = store
            .record_view("76561198000000002", "match")
            .unwrap();
        assert_eq!(record["viewCount"], json!(1));
        assert!(record.get("createdAt").is_some());
        assert!(store.record_view("76561198000000002", "bogus").is_err());
        let _ = fs::remove_file(path);
    }
}
