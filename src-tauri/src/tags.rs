use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use crate::util::{app_log, data_dir};

/// Quick note tags shared between the desktop UI and the Steam overlay panel.
/// Persisted as `tags.json` in `%LOCALAPPDATA%\cs2-profile-checker\`.
pub struct TagsStore {
    path: PathBuf,
    tags: Mutex<Vec<Value>>,
    revision: AtomicU64,
}

fn default_tags() -> Vec<Value> {
    vec![
        json!({ "name": "Софт", "color": "danger" }),
        json!({ "name": "Токсик", "color": "danger" }),
        json!({ "name": "Твинк", "color": "warning" }),
        json!({ "name": "Хороший игрок", "color": "success" }),
    ]
}

impl Default for TagsStore {
    fn default() -> Self {
        Self::new()
    }
}

impl TagsStore {
    pub fn new() -> Self {
        let dir = data_dir().unwrap_or_else(std::env::temp_dir);
        let path = dir.join("tags.json");
        // A missing file means a fresh install: seed the built-in tags.
        // An existing empty array means the user removed every tag and must be respected.
        let tags = if path.exists() {
            load_tags(&path)
        } else {
            default_tags()
        };
        Self {
            path,
            tags: Mutex::new(tags),
            revision: AtomicU64::new(0),
        }
    }

    #[cfg(test)]
    pub fn with_path(path: PathBuf) -> Self {
        let tags = if path.exists() {
            load_tags(&path)
        } else {
            Vec::new()
        };
        Self {
            path,
            tags: Mutex::new(tags),
            revision: AtomicU64::new(0),
        }
    }

    pub fn revision(&self) -> u64 {
        self.revision.load(Ordering::Relaxed)
    }

    pub fn list(&self) -> Value {
        Value::Array(self.tags.lock().unwrap().clone())
    }

    pub fn set(&self, tags: Vec<Value>) -> Result<Value, String> {
        let cleaned = normalize_tags(tags);
        let changed = {
            let mut guard = self.tags.lock().unwrap();
            let changed = *guard != cleaned;
            *guard = cleaned.clone();
            changed
        };
        if changed {
            self.persist()?;
        }
        Ok(Value::Array(cleaned))
    }

    fn persist(&self) -> Result<(), String> {
        let snapshot = Value::Array(self.tags.lock().unwrap().clone());
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let content = serde_json::to_string_pretty(&snapshot).map_err(|e| e.to_string())?;
        let tmp = self.path.with_extension("json.tmp");
        fs::write(&tmp, content.as_bytes()).map_err(|e| e.to_string())?;
        if self.path.exists() {
            let backup = self.path.with_extension("json.bak");
            let _ = fs::copy(&self.path, &backup);
        }
        fs::rename(&tmp, &self.path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            e.to_string()
        })?;
        self.revision.fetch_add(1, Ordering::Relaxed);
        Ok(())
    }
}

pub(crate) fn normalize_tags(tags: Vec<Value>) -> Vec<Value> {
    let mut cleaned: Vec<Value> = Vec::new();
    for item in tags {
        let Some(obj) = item.as_object() else { continue };
        let name = obj
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        if name.is_empty() || name.chars().count() > 40 {
            continue;
        }
        if cleaned
            .iter()
            .any(|v| v.get("name").and_then(|n| n.as_str()) == Some(name))
        {
            continue;
        }
        let color = match obj.get("color").and_then(|v| v.as_str()).unwrap_or("info") {
            "danger" => "danger",
            "warning" => "warning",
            "success" => "success",
            _ => "info",
        };
        cleaned.push(json!({ "name": name, "color": color }));
    }
    cleaned
}

fn load_tags(path: &PathBuf) -> Vec<Value> {
    let Ok(text) = fs::read_to_string(path) else {
        return Vec::new();
    };
    match serde_json::from_str::<Value>(&text) {
        Ok(Value::Array(items)) => normalize_tags(items),
        Ok(_) => {
            app_log("tags.json is not a JSON array, starting with empty tags");
            Vec::new()
        }
        Err(err) => {
            app_log(format!("tags.json parse failed: {err}"));
            Vec::new()
        }
    }
}
