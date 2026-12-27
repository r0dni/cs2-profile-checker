use std::io::Write;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

/// Simple append-only logger. In debug builds it also mirrors to stderr so the
/// console attached to `cargo run` shows what is happening.
pub fn app_log(msg: impl AsRef<str>) {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let line = format!("[{secs}] {}\n", msg.as_ref());
    // File first: console output can block if a Windows console is in QuickEdit
    // selection mode, and we never want diagnostics to freeze the app.
    if let Some(dir) = log_dir() {
        let _ = std::fs::create_dir_all(&dir);
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join("app.log"))
        {
            let _ = file.write_all(line.as_bytes());
        }
    }
    if std::env::var_os("CS2_APP_CONSOLE_LOG").is_some() {
        eprint!("{line}");
    }
}

pub fn data_dir() -> Option<PathBuf> {
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        return Some(PathBuf::from(local).join("cs2-profile-checker"));
    }
    std::env::temp_dir().into()
}

fn log_dir() -> Option<PathBuf> {
    data_dir()
}
