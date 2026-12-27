use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::util::{app_log, data_dir};

/// Quick note tags shared between the desktop UI and the Steam overlay panel.
/// Persisted as `tags.json` in `%LOCALAPPDATA%\cs2-profile-checker\`.
pub struct TagsStore {
    path: PathBuf,
    tags: Mutex<Vec<Value>>,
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
        let tags = load_tags(&path);
        Self {
            path,
            tags: Mutex::new(tags),
        }
    }

    pub fn list(&self) -> Value {
        Value::Array(self.tags.lock().unwrap().clone())
    }

    pub fn set(&self, tags: Vec<Value>) -> Result<Value, String> {
        let cleaned = normalize_tags(tags);
        {
            let mut guard = self.tags.lock().unwrap();
            *guard = cleaned.clone();
        }
        self.persist()?;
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
        })
    }
}

fn normalize_tags(tags: Vec<Value>) -> Vec<Value> {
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
