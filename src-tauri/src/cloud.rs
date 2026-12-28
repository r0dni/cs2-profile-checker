use crate::notes::NotesStore;
use crate::tags::{normalize_tags, TagsStore};
use crate::util::{app_log, data_dir, iso_now};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const DEFAULT_API_BASE: &str = "https://cloud-api.yandex.net/v1/disk";
const CLOUD_FOLDER: &str = "disk:/CS2 Profile Checker";
const APP_NOTES_PATH: &str = "app:/notes.json";
const APP_TAGS_PATH: &str = "app:/tags.json";
const MAX_CLOUD_FILE_BYTES: u64 = 50 * 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum CloudLayout {
    /// Dedicated Yandex app folder (`app:/`, scope `cloud_api:disk.app_folder`).
    AppFolder,
    /// Explicit folder on the whole Disk (`disk:/CS2 Profile Checker`).
    DiskFolder,
}

#[derive(Clone, Serialize, Deserialize, Default)]
struct CloudConfig {
    #[serde(default)]
    enabled: bool,
    #[serde(default)]
    token: String,
    #[serde(default)]
    folder: String,
    #[serde(default)]
    account_key: String,
    #[serde(default)]
    last_sync_at: String,
    #[serde(default)]
    last_status: String,
    #[serde(default)]
    last_error: String,
    #[serde(default)]
    last_message: String,
}

#[derive(Debug, Clone)]
struct CloudError {
    code: String,
    detail: String,
}

impl CloudError {
    fn new(code: impl Into<String>, detail: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            detail: detail.into(),
        }
    }
}

/// Yandex.Disk synchronization for notes, view history and quick tags.
/// API keys and the OAuth token itself are never uploaded to the cloud.
pub struct CloudSync {
    path: PathBuf,
    base_notes_path: PathBuf,
    base_tags_path: PathBuf,
    api_base: String,
    config: Mutex<CloudConfig>,
    config_generation: AtomicU64,
    client: Client,
    sync_lock: tokio::sync::Mutex<()>,
}

impl Default for CloudSync {
    fn default() -> Self {
        Self::new()
    }
}

impl CloudSync {
    pub fn new() -> Self {
        let dir = data_dir().unwrap_or_else(std::env::temp_dir);
        let api_base = std::env::var("CS2_CLOUD_API_BASE")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_API_BASE.to_string());
        Self::with_paths(
            dir.join("cloud.json"),
            dir.join("cloud-base-notes.json"),
            dir.join("cloud-base-tags.json"),
            api_base,
        )
    }

    fn with_paths(
        path: PathBuf,
        base_notes_path: PathBuf,
        base_tags_path: PathBuf,
        api_base: String,
    ) -> Self {
        let config = load_config(&path);
        let client = Client::builder()
            .timeout(Duration::from_secs(30))
            .user_agent("CS2ProfileChecker/1.12.2")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            path,
            base_notes_path,
            base_tags_path,
            api_base: api_base.trim_end_matches('/').to_string(),
            config: Mutex::new(config),
            config_generation: AtomicU64::new(0),
            client,
            sync_lock: tokio::sync::Mutex::new(()),
        }
    }

    fn config_snapshot(&self) -> CloudConfig {
        self.config.lock().unwrap().clone()
    }

    fn config_generation(&self) -> u64 {
        self.config_generation.load(Ordering::Relaxed)
    }

    pub fn public_config(&self) -> Value {
        let cfg = self.config_snapshot();
        json!({
            "enabled": cfg.enabled,
            "token": cfg.token,
            "hasToken": !cfg.token.is_empty(),
            "lastSyncAt": cfg.last_sync_at,
            "lastStatus": cfg.last_status,
            "lastError": cfg.last_error,
            "lastMessage": cfg.last_message,
            "folder": cfg.folder
        })
    }

    pub fn set_config(&self, enabled: bool, token: &str, folder: &str) -> Result<Value, String> {
        let token = normalize_token(token);
        let new_key = account_key(&token);
        let clean_folder = normalize_folder(folder);
        let mut cfg = self.config.lock().unwrap();
        let account_changed = cfg.account_key != new_key;
        let folder_changed = cfg.folder != clean_folder;
        if !account_changed && !folder_changed && cfg.enabled == enabled && cfg.token == token {
            drop(cfg);
            return Ok(self.public_config());
        }
        if account_changed || folder_changed {
            cfg.last_sync_at.clear();
            cfg.last_status.clear();
            cfg.last_error.clear();
            cfg.last_message.clear();
            // Never reuse a merge base from a different account or cloud folder.
            let _ = fs::remove_file(&self.base_notes_path);
            let _ = fs::remove_file(&self.base_tags_path);
        }
        if account_changed {
            cfg.account_key = new_key;
        }
        cfg.enabled = enabled;
        cfg.token = token;
        cfg.folder = clean_folder;
        let snapshot = cfg.clone();
        drop(cfg);
        persist_config(&self.path, &snapshot)?;
        self.config_generation.fetch_add(1, Ordering::Relaxed);
        Ok(self.public_config())
    }

    /// Folder on the whole Disk: the configured one or the default folder.
    fn disk_folder(&self) -> String {
        let folder = self.config_snapshot().folder;
        let clean = normalize_folder(&folder);
        if clean.is_empty() {
            CLOUD_FOLDER.to_string()
        } else {
            format!("disk:/{clean}")
        }
    }

    /// Validate the token and choose the available storage mode:
    /// preferred is the isolated Yandex app folder (`app:/`), fallback is an
    /// explicit folder on the whole Disk (`disk:/CS2 Profile Checker`).
    async fn probe_layout(&self, token: &str) -> Result<(CloudLayout, String), CloudError> {
        let url = format!("{}/resources", self.api_base);
        let custom_folder = !normalize_folder(&self.config_snapshot().folder).is_empty();
        let mut app_detail = String::new();
        if !custom_folder {
            let resp = self
                .client
                .get(&url)
                .query(&[("path", "app:/")])
                .header("Authorization", format!("OAuth {token}"))
                .header("Accept", "application/json")
                .send()
                .await
                .map_err(|e| CloudError::new("network", network_detail(&e)))?;
            let status = resp.status();
            if status.is_success() {
                let meta: Value = resp.json().await.unwrap_or(Value::Null);
                let name = meta
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim();
                let message = if name.is_empty() {
                    "Яндекс.Диск: папка приложения".to_string()
                } else {
                    format!("Яндекс.Диск: папка приложения «{name}»")
                };
                return Ok((CloudLayout::AppFolder, message));
            }
            if status.as_u16() == 401 {
                return Err(status_error(status, ""));
            }
            app_detail = resp.text().await.unwrap_or_default();
        }

        let root_resp = self
            .client
            .get(&url)
            .query(&[("path", "disk:/")])
            .header("Authorization", format!("OAuth {token}"))
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|e| CloudError::new("network", network_detail(&e)))?;
        let root_status = root_resp.status();
        if root_status.is_success() {
            let folder_name = self
                .disk_folder()
                .trim_start_matches("disk:/")
                .to_string();
            let mut message = format!("Яндекс.Диск · папка {folder_name}");
            if let Ok(info) = self.api_get_disk(token).await {
                let login = info
                    .get("user")
                    .and_then(|u| u.get("login"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                if !login.is_empty() {
                    message = format!("Яндекс.Диск: {login} · папка {folder_name}");
                }
            }
            return Ok((CloudLayout::DiskFolder, message));
        }
        if root_status.as_u16() == 401 {
            return Err(status_error(root_status, ""));
        }
        let detail = root_resp
            .text()
            .await
            .unwrap_or_else(|_| app_detail);
        Err(status_error(root_status, &detail))
    }

    /// Validate the token with a lightweight probe request.
    pub async fn check_token(&self, token: &str) -> Value {
        let token = normalize_token(token);
        if token.is_empty() {
            return json!({ "ok": false, "code": "no_token", "message": "" });
        }
        match self.probe_layout(&token).await {
            Ok((_, message)) => json!({ "ok": true, "code": "ok", "message": message }),
            Err(err) => json!({ "ok": false, "code": err.code, "message": err.detail }),
        }
    }

    pub async fn sync_now(&self, notes: &NotesStore, tags: &TagsStore) -> Value {
        let _guard = self.sync_lock.lock().await;
        let cfg = self.config_snapshot();
        if cfg.token.is_empty() {
            return self.finish_error("no_token", "token is empty");
        }
        match self.sync_inner(&cfg.token, notes, tags).await {
            Ok((notes_count, tags_count, uploaded_notes, uploaded_tags)) => {
                let synced_at = iso_now();
                let result = json!({
                    "ok": true,
                    "code": "ok",
                    "notesCount": notes_count,
                    "tagsCount": tags_count,
                    "uploadedNotes": uploaded_notes,
                    "uploadedTags": uploaded_tags,
                    "lastSyncAt": synced_at
                });
                if let Ok(mut state) = self.config.lock() {
                    state.last_sync_at = synced_at.clone();
                    state.last_status = "ok".to_string();
                    state.last_error.clear();
                    state.last_message = "ok".to_string();
                    let snapshot = state.clone();
                    drop(state);
                    let _ = persist_config(&self.path, &snapshot);
                }
                app_log(format!(
                    "Cloud sync ok: notes={notes_count}, tags={tags_count}, uploaded_notes={uploaded_notes}, uploaded_tags={uploaded_tags}"
                ));
                result
            }
            Err(err) => self.finish_error(&err.code, &err.detail),
        }
    }

    fn finish_error(&self, code: &str, detail: &str) -> Value {
        app_log(format!("Cloud sync error: {code}"));
        if let Ok(mut state) = self.config.lock() {
            state.last_status = "error".to_string();
            state.last_error = code.to_string();
            state.last_message.clear();
            let snapshot = state.clone();
            drop(state);
            let _ = persist_config(&self.path, &snapshot);
        }
        json!({
            "ok": false,
            "code": code,
            "message": detail
        })
    }

    async fn sync_inner(
        &self,
        token: &str,
        notes: &NotesStore,
        tags: &TagsStore,
    ) -> Result<(usize, usize, bool, bool), CloudError> {
        let (layout, _) = self.probe_layout(token).await?;
        if layout == CloudLayout::DiskFolder {
            self.ensure_folder(token).await?;
        }
        let (notes_path, tags_path) = match layout {
            CloudLayout::AppFolder => (APP_NOTES_PATH.to_string(), APP_TAGS_PATH.to_string()),
            CloudLayout::DiskFolder => {
                let folder = self.disk_folder();
                (
                    format!("{folder}/notes.json"),
                    format!("{folder}/tags.json"),
                )
            }
        };

        let remote_notes_val = self.download_remote_json(token, &notes_path).await?;
        let remote_notes: Option<Map<String, Value>> = match remote_notes_val {
            Some(Value::Object(map)) => Some(map),
            Some(_) => {
                return Err(CloudError::new(
                    "invalid_remote_json",
                    "notes.json in cloud is not a JSON object",
                ))
            }
            None => None,
        };

        let remote_tags_val = self.download_remote_json(token, &tags_path).await?;
        let remote_tags: Option<Vec<Value>> = match remote_tags_val {
            Some(Value::Array(items)) => Some(items),
            Some(_) => {
                return Err(CloudError::new(
                    "invalid_remote_json",
                    "tags.json in cloud is not a JSON array",
                ))
            }
            None => None,
        };

        let local_notes_val = notes.get_all();
        let local_notes = local_notes_val.as_object().cloned().unwrap_or_default();
        let local_tags_val = tags.list();
        let local_tags = local_tags_val
            .as_array()
            .cloned()
            .unwrap_or_default();

        // Never propagate a full wipe: if either side has no notes/tags while
        // the other side is non-empty, ignore the merge base and union them.
        // A missing remote file is also treated as "no base" (safe restore).
        let notes_side_empty = local_notes.is_empty()
            || remote_notes
                .as_ref()
                .map(|m| m.is_empty())
                .unwrap_or(true);
        let base_notes = if remote_notes.is_some() && !notes_side_empty {
            read_local_json(&self.base_notes_path).and_then(|v| v.as_object().cloned())
        } else {
            None
        };
        let tags_side_empty = local_tags.is_empty()
            || remote_tags
                .as_ref()
                .map(|t| t.is_empty())
                .unwrap_or(true);
        let base_tags = if remote_tags.is_some() && !tags_side_empty {
            read_local_json(&self.base_tags_path).and_then(|v| v.as_array().cloned())
        } else {
            None
        };

        let merged_notes = merge_notes(&local_notes, remote_notes.as_ref(), base_notes.as_ref());
        let merged_tags_raw = merge_tags(&local_tags, remote_tags.as_deref(), base_tags.as_deref());
        let merged_notes_val = Value::Object(merged_notes.clone());
        let local_notes_now = Value::Object(local_notes);
        if merged_notes_val != local_notes_now {
            notes
                .replace_all(merged_notes.clone())
                .map_err(|e| CloudError::new("local_write_failed", e))?;
        }
        let applied_tags_val = tags
            .set(merged_tags_raw)
            .map_err(|e| CloudError::new("local_write_failed", e))?;

        let remote_notes_cmp = remote_notes.map(Value::Object);
        let remote_tags_cmp = remote_tags.map(Value::Array);
        let upload_notes = remote_notes_cmp.as_ref() != Some(&merged_notes_val);
        let upload_tags = remote_tags_cmp.as_ref() != Some(&applied_tags_val);

        if upload_notes {
            self.upload_remote_json(token, &notes_path, &merged_notes_val)
                .await?;
        }
        if upload_tags {
            self.upload_remote_json(token, &tags_path, &applied_tags_val)
                .await?;
        }

        write_local_json(&self.base_notes_path, &merged_notes_val);
        write_local_json(&self.base_tags_path, &applied_tags_val);

        let tags_count = applied_tags_val
            .as_array()
            .map(|a| a.len())
            .unwrap_or(0);
        Ok((merged_notes.len(), tags_count, upload_notes, upload_tags))
    }

    async fn api_get_disk(&self, token: &str) -> Result<Value, CloudError> {
        let url = format!("{}/", self.api_base);
        let resp = self
            .client
            .get(&url)
            .header("Authorization", format!("OAuth {token}"))
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|e| CloudError::new("network", network_detail(&e)))?;
        let status = resp.status();
        if status.is_success() {
            return resp
                .json::<Value>()
                .await
                .map_err(|e| CloudError::new("bad_response", e.to_string()));
        }
        Err(status_error(status, &resp.text().await.unwrap_or_default()))
    }

    async fn ensure_folder(&self, token: &str) -> Result<(), CloudError> {
        let url = format!("{}/resources", self.api_base);
        let folder = self.disk_folder();
        let resp = self
            .client
            .put(&url)
            .query(&[("path", folder.as_str())])
            .header("Authorization", format!("OAuth {token}"))
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|e| CloudError::new("network", network_detail(&e)))?;
        let status = resp.status();
        if status.is_success() || status.as_u16() == 409 {
            return Ok(());
        }
        Err(status_error(status, &resp.text().await.unwrap_or_default()))
    }

    async fn download_remote_json(
        &self,
        token: &str,
        path: &str,
    ) -> Result<Option<Value>, CloudError> {
        let url = format!("{}/resources/download", self.api_base);
        let resp = self
            .client
            .get(&url)
            .query(&[("path", path)])
            .header("Authorization", format!("OAuth {token}"))
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|e| CloudError::new("network", network_detail(&e)))?;
        let status = resp.status();
        if status.as_u16() == 404 {
            return Ok(None);
        }
        if !status.is_success() {
            return Err(status_error(status, &resp.text().await.unwrap_or_default()));
        }
        let meta: Value = resp
            .json()
            .await
            .map_err(|e| CloudError::new("bad_response", e.to_string()))?;
        let href = meta
            .get("href")
            .and_then(Value::as_str)
            .ok_or_else(|| CloudError::new("bad_response", "download link missing"))?;

        let download = self
            .client
            .get(href)
            .send()
            .await
            .map_err(|e| CloudError::new("network", network_detail(&e)))?;
        let status = download.status();
        if !status.is_success() {
            return Err(CloudError::new(
                "download_failed",
                format!("HTTP {}", status.as_u16()),
            ));
        }
        if let Some(len) = download.content_length() {
            if len > MAX_CLOUD_FILE_BYTES {
                return Err(CloudError::new("too_large", "cloud file is too large"));
            }
        }
        let bytes = download
            .bytes()
            .await
            .map_err(|e| CloudError::new("network", network_detail(&e)))?;
        if bytes.len() as u64 > MAX_CLOUD_FILE_BYTES {
            return Err(CloudError::new("too_large", "cloud file is too large"));
        }
        let value: Value = serde_json::from_slice(&bytes).map_err(|_| {
            CloudError::new("invalid_remote_json", format!("{path} is not valid JSON"))
        })?;
        Ok(Some(value))
    }

    async fn upload_remote_json(
        &self,
        token: &str,
        path: &str,
        value: &Value,
    ) -> Result<(), CloudError> {
        let body = serde_json::to_vec_pretty(value)
            .map_err(|e| CloudError::new("serialize_failed", e.to_string()))?;
        let url = format!("{}/resources/upload", self.api_base);
        let resp = self
            .client
            .get(&url)
            .query(&[("path", path), ("overwrite", "true")])
            .header("Authorization", format!("OAuth {token}"))
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|e| CloudError::new("network", network_detail(&e)))?;
        let status = resp.status();
        if !status.is_success() {
            return Err(status_error(status, &resp.text().await.unwrap_or_default()));
        }
        let meta: Value = resp
            .json()
            .await
            .map_err(|e| CloudError::new("bad_response", e.to_string()))?;
        let href = meta
            .get("href")
            .and_then(Value::as_str)
            .ok_or_else(|| CloudError::new("bad_response", "upload link missing"))?;

        let upload = self
            .client
            .put(href)
            .header("Content-Type", "application/json")
            .body(body)
            .send()
            .await
            .map_err(|e| CloudError::new("network", network_detail(&e)))?;
        let status = upload.status();
        if !status.is_success() {
            return Err(CloudError::new(
                "upload_failed",
                format!("HTTP {}", status.as_u16()),
            ));
        }
        Ok(())
    }
}

/// Background auto-sync: uploads local changes after a short debounce and
/// pulls remote changes every 5 minutes (and on startup).
pub fn spawn_auto_sync(cloud: Arc<CloudSync>, notes: Arc<NotesStore>, tags: Arc<TagsStore>) {
    tauri::async_runtime::spawn(async move {
        let mut last_rev = (u64::MAX, u64::MAX);
        let mut last_generation = u64::MAX;
        let mut last_success: Option<u64> = None;
        let mut last_attempt: u64 = 0;
        let mut first = true;
        loop {
            tokio::time::sleep(Duration::from_secs(5)).await;
            let cfg = cloud.config_snapshot();
            if !cfg.enabled || cfg.token.is_empty() {
                first = true;
                last_success = None;
                last_attempt = 0;
                last_rev = (u64::MAX, u64::MAX);
                last_generation = cloud.config_generation();
                continue;
            }
            let generation = cloud.config_generation();
            if generation != last_generation {
                last_generation = generation;
                first = true;
                last_success = None;
                last_attempt = 0;
                last_rev = (u64::MAX, u64::MAX);
            }
            let rev = (notes.revision(), tags.revision());
            let now = unix_secs();
            let dirty = rev != last_rev;
            let periodic = last_success
                .map(|t| now.saturating_sub(t) >= 300)
                .unwrap_or(true);
            let failed_recently = last_attempt != 0 && now.saturating_sub(last_attempt) < 30;
            if (first || dirty || periodic) && !failed_recently {
                last_attempt = now;
                let result = cloud.sync_now(&notes, &tags).await;
                let ok = result
                    .get("ok")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
                if ok {
                    last_rev = (notes.revision(), tags.revision());
                    last_success = Some(now);
                    app_log("Cloud auto-sync completed");
                } else {
                    let code = result
                        .get("code")
                        .and_then(Value::as_str)
                        .unwrap_or("unknown");
                    app_log(format!("Cloud auto-sync failed: {code}"));
                }
                first = false;
            }
        }
    });
}

fn normalize_token(token: &str) -> String {
    let trimmed = token.trim();
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("oauth ") {
        trimmed[6..].trim().to_string()
    } else if lower.starts_with("bearer ") {
        trimmed[7..].trim().to_string()
    } else {
        trimmed.to_string()
    }
}

fn normalize_folder(folder: &str) -> String {
    let trimmed = folder.trim().trim_matches('/');
    let trimmed = trimmed
        .strip_prefix("disk:/")
        .or_else(|| trimmed.strip_prefix("disk:"))
        .unwrap_or(trimmed);
    trimmed.trim_matches('/').to_string()
}

fn account_key(token: &str) -> String {
    if token.is_empty() {
        return String::new();
    }
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    let digest = format!("{:x}", hasher.finalize());
    digest.chars().take(16).collect()
}

fn network_detail(err: &reqwest::Error) -> String {
    if err.is_timeout() {
        "timeout".to_string()
    } else if err.is_connect() {
        "connection failed".to_string()
    } else {
        let text = err.to_string();
        text.chars().take(160).collect()
    }
}

fn status_error(status: reqwest::StatusCode, body: &str) -> CloudError {
    let detail = body.trim().chars().take(200).collect::<String>();
    match status.as_u16() {
        401 => CloudError::new("invalid_token", detail),
        403 => CloudError::new("forbidden", ""),
        404 => CloudError::new("not_found", detail),
        code => CloudError::new(format!("http_{code}"), detail),
    }
}

fn unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn load_config(path: &Path) -> CloudConfig {
    let Ok(text) = fs::read_to_string(path) else {
        return CloudConfig::default();
    };
    serde_json::from_str(&text).unwrap_or_else(|err| {
        app_log(format!("cloud.json parse failed: {err}"));
        CloudConfig::default()
    })
}

fn persist_config(path: &Path, cfg: &CloudConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let content = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, content.as_bytes()).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

fn read_local_json(path: &Path) -> Option<Value> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

fn write_local_json(path: &Path, value: &Value) {
    let Ok(content) = serde_json::to_string_pretty(value) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let tmp = path.with_extension("json.tmp");
    if fs::write(&tmp, content.as_bytes()).is_ok() {
        let _ = fs::rename(&tmp, path);
    }
}

fn note_to_map(value: &Value) -> Map<String, Value> {
    match value {
        Value::Object(map) => map.clone(),
        Value::String(text) => {
            let mut map = Map::new();
            map.insert("text".to_string(), Value::String(text.clone()));
            map
        }
        _ => Map::new(),
    }
}

fn note_updated_at(map: &Map<String, Value>) -> &str {
    map.get("updatedAt")
        .and_then(Value::as_str)
        .unwrap_or("")
}

fn normalize_note_views(map: &mut Map<String, Value>) {
    let Some(arr) = map.get("views").and_then(Value::as_array) else {
        return;
    };
    let mut views: Vec<Value> = Vec::new();
    let mut seen: BTreeSet<String> = BTreeSet::new();
    for item in arr {
        let key = serde_json::to_string(item).unwrap_or_default();
        if seen.insert(key) {
            views.push(item.clone());
        }
    }
    if views.is_empty() {
        return;
    }
    views.sort_by(|a, b| {
        let at_a = a.get("at").and_then(Value::as_str).unwrap_or("");
        let at_b = b.get("at").and_then(Value::as_str).unwrap_or("");
        at_a.cmp(at_b)
    });
    let count = views.len();
    let first = views
        .first()
        .and_then(|v| v.get("at"))
        .cloned()
        .unwrap_or(Value::Null);
    let last = views
        .last()
        .and_then(|v| v.get("at"))
        .cloned()
        .unwrap_or(Value::Null);
    map.insert("viewCount".to_string(), json!(count));
    map.insert("views".to_string(), Value::Array(views));
    if first.is_string() {
        map.insert("firstViewedAt".to_string(), first);
    }
    if last.is_string() {
        map.insert("lastViewedAt".to_string(), last);
    }
}

fn normalize_note_value(value: Value) -> Value {
    match value {
        Value::Object(mut map) => {
            normalize_note_views(&mut map);
            Value::Object(map)
        }
        other => other,
    }
}

fn merge_note_values(local: &Value, remote: &Value) -> Value {
    let local_map = note_to_map(local);
    let remote_map = note_to_map(remote);
    let local_ts = note_updated_at(&local_map);
    let remote_ts = note_updated_at(&remote_map);
    let newer = if local_ts >= remote_ts {
        &local_map
    } else {
        &remote_map
    };
    let mut out = newer.clone();

    let mut names: Vec<String> = Vec::new();
    for map in [&local_map, &remote_map] {
        if let Some(arr) = map.get("namesHistory").and_then(Value::as_array) {
            for item in arr {
                if let Some(name) = item.as_str() {
                    if !name.is_empty() && !names.iter().any(|n| n == name) {
                        names.push(name.to_string());
                    }
                }
            }
        }
    }
    if !names.is_empty() {
        out.insert(
            "namesHistory".to_string(),
            Value::Array(names.into_iter().map(Value::String).collect()),
        );
    }

    let mut views: Vec<Value> = Vec::new();
    for map in [&local_map, &remote_map] {
        if let Some(arr) = map.get("views").and_then(Value::as_array) {
            views.extend(arr.iter().cloned());
        }
    }
    if !views.is_empty() {
        out.insert("views".to_string(), Value::Array(views));
    }
    normalize_note_views(&mut out);
    Value::Object(out)
}

pub(crate) fn merge_notes(
    local: &Map<String, Value>,
    remote: Option<&Map<String, Value>>,
    base: Option<&Map<String, Value>>,
) -> Map<String, Value> {
    let empty = Map::new();
    let remote_map = remote.unwrap_or(&empty);
    let mut keys: BTreeSet<String> = BTreeSet::new();
    keys.extend(local.keys().cloned());
    keys.extend(remote_map.keys().cloned());
    let mut out = Map::new();
    for key in keys {
        let local_val = local.get(&key);
        let remote_val = remote_map.get(&key);
        let base_val = base.and_then(|m| m.get(&key));
        let resolved = match (local_val, remote_val) {
            (None, None) => None,
            (Some(lv), None) => match base_val {
                // Local unchanged, remote was deleted -> propagate deletion.
                Some(bv) if lv == bv => None,
                // Local edited while remote deleted -> keep the edit (no data loss).
                _ => Some(lv.clone()),
            },
            (None, Some(rv)) => match base_val {
                // Remote unchanged, local was deleted -> propagate deletion.
                Some(bv) if rv == bv => None,
                // Remote edited while local deleted -> keep the remote edit.
                _ => Some(rv.clone()),
            },
            (Some(lv), Some(rv)) => {
                if lv == rv {
                    Some(lv.clone())
                } else if base_val == Some(lv) {
                    Some(rv.clone())
                } else if base_val == Some(rv) {
                    Some(lv.clone())
                } else {
                    Some(merge_note_values(lv, rv))
                }
            }
        };
        if let Some(value) = resolved {
            out.insert(key, normalize_note_value(value));
        }
    }
    out
}

fn merge_tags(local: &[Value], remote: Option<&[Value]>, base: Option<&[Value]>) -> Vec<Value> {
    let local_norm = normalize_tags(local.to_vec());
    let remote_norm = remote.map(|r| normalize_tags(r.to_vec()));
    let base_norm = base.map(|b| normalize_tags(b.to_vec()));
    if let Some(remote_tags) = &remote_norm {
        if local_norm == *remote_tags {
            return local_norm;
        }
        if let Some(base_tags) = &base_norm {
            if local_norm == *base_tags {
                return remote_tags.clone();
            }
            if *remote_tags == *base_tags {
                return local_norm;
            }
        }
    }
    let mut out = local_norm.clone();
    if let Some(remote_tags) = &remote_norm {
        for tag in remote_tags {
            let name = tag.get("name").and_then(Value::as_str).unwrap_or("");
            if !name.is_empty()
                && !out
                    .iter()
                    .any(|t| t.get("name").and_then(Value::as_str) == Some(name))
            {
                out.push(tag.clone());
            }
        }
    }
    normalize_tags(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Bytes;
    use axum::extract::{Path as AxumPath, Query, State};
    use axum::http::{HeaderMap, StatusCode};
    use axum::routing::{get, put};
    use axum::{Json, Router};
    use std::collections::HashMap;
    use std::sync::Mutex as StdMutex;

    #[derive(Default)]
    struct MockDisk {
        files: HashMap<String, Vec<u8>>,
        base: String,
    }

    type SharedDisk = Arc<StdMutex<MockDisk>>;

    fn mock_authorized(headers: &HeaderMap) -> bool {
        headers
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            == Some("OAuth test-token")
    }

    async fn mock_info(headers: HeaderMap) -> Result<Json<Value>, StatusCode> {
        if !mock_authorized(&headers) {
            return Err(StatusCode::UNAUTHORIZED);
        }
        Ok(Json(json!({"user": {"login": "tester"}})))
    }

    async fn mock_create_folder(headers: HeaderMap) -> StatusCode {
        if !mock_authorized(&headers) {
            return StatusCode::UNAUTHORIZED;
        }
        StatusCode::CREATED
    }

    async fn mock_resource(
        headers: HeaderMap,
        Query(_q): Query<HashMap<String, String>>,
    ) -> Result<Json<Value>, StatusCode> {
        if !mock_authorized(&headers) {
            return Err(StatusCode::UNAUTHORIZED);
        }
        Ok(Json(json!({
            "name": "Test App",
            "type": "dir",
            "path": "disk:/Приложения/Test App"
        })))
    }

    async fn mock_download(
        State(state): State<SharedDisk>,
        headers: HeaderMap,
        Query(q): Query<HashMap<String, String>>,
    ) -> Result<Json<Value>, StatusCode> {
        if !mock_authorized(&headers) {
            return Err(StatusCode::UNAUTHORIZED);
        }
        let path = q.get("path").cloned().unwrap_or_default();
        let name = path.rsplit('/').next().unwrap_or("").to_string();
        let disk = state.lock().unwrap();
        if !disk.files.contains_key(&name) {
            return Err(StatusCode::NOT_FOUND);
        }
        Ok(Json(json!({
            "href": format!("{}/files/{name}", disk.base)
        })))
    }

    async fn mock_file(
        State(state): State<SharedDisk>,
        AxumPath(name): AxumPath<String>,
    ) -> Result<Vec<u8>, StatusCode> {
        let disk = state.lock().unwrap();
        disk.files.get(&name).cloned().ok_or(StatusCode::NOT_FOUND)
    }

    async fn mock_upload(
        State(state): State<SharedDisk>,
        headers: HeaderMap,
        Query(q): Query<HashMap<String, String>>,
    ) -> Result<Json<Value>, StatusCode> {
        if !mock_authorized(&headers) {
            return Err(StatusCode::UNAUTHORIZED);
        }
        let path = q.get("path").cloned().unwrap_or_default();
        let name = path.rsplit('/').next().unwrap_or("").to_string();
        let disk = state.lock().unwrap();
        Ok(Json(json!({
            "href": format!("{}/upload/{name}", disk.base)
        })))
    }

    async fn mock_upload_put(
        State(state): State<SharedDisk>,
        AxumPath(name): AxumPath<String>,
        body: Bytes,
    ) -> StatusCode {
        let mut disk = state.lock().unwrap();
        disk.files.insert(name, body.to_vec());
        StatusCode::ACCEPTED
    }

    async fn start_mock_disk() -> (String, SharedDisk) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .unwrap();
        let addr = listener.local_addr().unwrap();
        let state: SharedDisk = Arc::new(StdMutex::new(MockDisk {
            files: HashMap::new(),
            base: format!("http://{addr}"),
        }));
        let app = Router::new()
            .route("/", get(mock_info))
            .route("/resources", get(mock_resource).put(mock_create_folder))
            .route("/resources/download", get(mock_download))
            .route("/resources/upload", get(mock_upload))
            .route("/files/{name}", get(mock_file))
            .route("/upload/{name}", put(mock_upload_put))
            .with_state(state.clone());
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        (format!("http://{addr}"), state)
    }

    fn test_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "cs2-cloud-{name}-{}-{}",
            std::process::id(),
            unix_secs()
        ));
        let _ = fs::create_dir_all(&dir);
        dir
    }

    #[tokio::test]
    async fn http_sync_roundtrip_and_merge() {
        let (base, disk) = start_mock_disk().await;
        let dir = test_dir("roundtrip");
        let cloud = CloudSync::with_paths(
            dir.join("cloud.json"),
            dir.join("base-notes.json"),
            dir.join("base-tags.json"),
            base,
        );
        let cfg = cloud.set_config(true, "OAuth test-token", "").unwrap();
        assert_eq!(cfg["enabled"], json!(true));
        assert_eq!(cfg["hasToken"], json!(true));

        let check = cloud.check_token("test-token").await;
        assert_eq!(check["ok"], json!(true));
        assert_eq!(
            check["message"],
            json!("Яндекс.Диск: папка приложения «Test App»")
        );
        let bad = cloud.check_token("wrong-token").await;
        assert_eq!(bad["code"], json!("invalid_token"));

        let notes = NotesStore::with_path(dir.join("notes.json"));
        notes
            .set(
                "76561198000000001".to_string(),
                json!({
                    "text": "local",
                    "updatedAt": "2026-01-01T00:00:00.000Z",
                    "views": [{"at": "2026-01-01T00:00:00.000Z", "source": "input"}]
                }),
            )
            .unwrap();
        let tags = TagsStore::with_path(dir.join("tags.json"));
        tags.set(vec![json!({"name": "Test", "color": "danger"})])
            .unwrap();

        let result = cloud.sync_now(&notes, &tags).await;
        assert_eq!(result["ok"], json!(true), "sync result: {result}");
        {
            let d = disk.lock().unwrap();
            let stored: Value =
                serde_json::from_slice(d.files.get("notes.json").unwrap()).unwrap();
            assert!(stored.get("76561198000000001").is_some());
            let stored_tags: Value =
                serde_json::from_slice(d.files.get("tags.json").unwrap()).unwrap();
            assert_eq!(stored_tags[0]["name"], json!("Test"));
        }

        // Remote adds a note and a view; next sync merges it into local.
        {
            let mut d = disk.lock().unwrap();
            let mut stored: Value =
                serde_json::from_slice(d.files.get("notes.json").unwrap()).unwrap();
            stored["76561198000000002"] = json!({
                "text": "remote",
                "updatedAt": "2026-01-02T00:00:00.000Z"
            });
            stored["76561198000000001"]["views"]
                .as_array_mut()
                .unwrap()
                .push(json!({"at": "2026-01-02T00:00:00.000Z", "source": "overlay"}));
            d.files
                .insert("notes.json".to_string(), serde_json::to_vec(&stored).unwrap());
        }
        let result2 = cloud.sync_now(&notes, &tags).await;
        assert_eq!(result2["ok"], json!(true));
        assert!(notes.get("76561198000000002").is_some());
        let merged_first = notes.get("76561198000000001").unwrap();
        assert_eq!(merged_first["viewCount"], json!(2));

        // Local edit is pushed to cloud on the next sync.
        let mut edited = notes.get("76561198000000001").unwrap();
        edited["text"] = json!("edited locally");
        edited["updatedAt"] = json!("2026-01-03T00:00:00.000Z");
        notes
            .set("76561198000000001".to_string(), edited)
            .unwrap();
        let result3 = cloud.sync_now(&notes, &tags).await;
        assert_eq!(result3["ok"], json!(true));
        let remote_after: Value = {
            let d = disk.lock().unwrap();
            serde_json::from_slice(d.files.get("notes.json").unwrap()).unwrap()
        };
        assert_eq!(
            remote_after["76561198000000001"]["text"],
            json!("edited locally")
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn first_sync_unions_notes_and_keeps_local() {
        let mut local = Map::new();
        local.insert(
            "local".to_string(),
            json!({"text":"L","updatedAt":"2026-01-02T00:00:00.000Z"}),
        );
        let mut remote = Map::new();
        remote.insert(
            "remote".to_string(),
            json!({"text":"R","updatedAt":"2026-01-01T00:00:00.000Z"}),
        );
        let merged = merge_notes(&local, Some(&remote), None);
        assert_eq!(merged.len(), 2);
        assert!(merged.contains_key("local"));
        assert!(merged.contains_key("remote"));
    }

    #[test]
    fn local_deletion_is_propagated_when_remote_unchanged() {
        let mut base = Map::new();
        base.insert("gone".to_string(), json!({"text":"x","updatedAt":"2026-01-01T00:00:00.000Z"}));
        let local = Map::new();
        let merged = merge_notes(&local, Some(&base), Some(&base));
        assert!(merged.is_empty());
    }

    #[test]
    fn remote_edit_wins_over_local_deletion() {
        let mut base = Map::new();
        base.insert("k".to_string(), json!({"text":"old","updatedAt":"2026-01-01T00:00:00.000Z"}));
        let mut remote = Map::new();
        remote.insert("k".to_string(), json!({"text":"new","updatedAt":"2026-01-02T00:00:00.000Z"}));
        let local = Map::new();
        let merged = merge_notes(&local, Some(&remote), Some(&base));
        assert_eq!(merged.get("k").and_then(|v| v.get("text")).and_then(Value::as_str), Some("new"));
    }

    #[test]
    fn concurrent_edits_merge_views_and_latest_text() {
        let local = json!({
            "text":"old",
            "updatedAt":"2026-01-01T00:00:00.000Z",
            "views":[{"at":"2026-01-01T00:00:00.000Z","source":"input"}],
            "namesHistory":["A"]
        });
        let remote = json!({
            "text":"new",
            "updatedAt":"2026-01-02T00:00:00.000Z",
            "views":[{"at":"2026-01-02T00:00:00.000Z","source":"overlay"}],
            "namesHistory":["B"]
        });
        let merged = merge_note_values(&local, &remote);
        assert_eq!(merged.get("text").and_then(Value::as_str), Some("new"));
        assert_eq!(merged.get("viewCount").and_then(Value::as_u64), Some(2));
        assert_eq!(merged.get("namesHistory").and_then(Value::as_array).map(|a| a.len()), Some(2));
    }

    #[test]
    fn concurrent_tag_changes_union() {
        let base = vec![json!({"name":"A","color":"danger"})];
        let local = vec![json!({"name":"B","color":"success"})];
        let remote = vec![json!({"name":"C","color":"warning"})];
        let merged = merge_tags(&local, Some(&remote), Some(&base));
        let names: Vec<&str> = merged.iter().filter_map(|t| t.get("name").and_then(Value::as_str)).collect();
        assert!(names.contains(&"B"));
        assert!(names.contains(&"C"));
        assert!(!names.contains(&"A"));
    }

    #[test]
    fn local_edit_wins_when_remote_unchanged() {
        let mut base = Map::new();
        base.insert("k".to_string(), json!({"text":"base","updatedAt":"2026-01-01T00:00:00.000Z"}));
        let mut local = base.clone();
        local.insert("k".to_string(), json!({"text":"mine","updatedAt":"2026-01-02T00:00:00.000Z"}));
        let merged = merge_notes(&local, Some(&base), Some(&base));
        assert_eq!(merged.get("k").and_then(|v| v.get("text")).and_then(Value::as_str), Some("mine"));
    }
}
