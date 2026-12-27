use serde_json::{Map, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::util::{app_log, data_dir};

/// Notes storage shared between the desktop UI and the Steam overlay panel.
/// Persisted as `notes.json` in `%LOCALAPPDATA%\cs2-profile-checker\`.
pub struct NotesStore {
    path: PathBuf,
    data: Mutex<Map<String, Value>>,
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
        }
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

    fn persist(&self) -> Result<(), String> {
        let snapshot = Value::Object(self.data.lock().unwrap().clone());
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let content = serde_json::to_string_pretty(&snapshot).map_err(|e| e.to_string())?;
        let tmp = self.path.with_extension("json.tmp");
        fs::write(&tmp, content.as_bytes()).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &self.path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            e.to_string()
        })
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
