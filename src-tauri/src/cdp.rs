use futures_util::{SinkExt, StreamExt};
use serde_json::Value;
use std::time::Duration;
use tokio_tungstenite::tungstenite::Message;

/// Fetch the list of debug targets from the Steam CEF endpoint.
pub async fn fetch_cef_targets() -> Option<Vec<Value>> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(800))
        .build()
        .ok()?;
    let resp = client
        .get("http://127.0.0.1:8080/json/list")
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json::<Vec<Value>>().await.ok()
}

/// Send CDP commands over a target WebSocket (127.0.0.1:8080) and collect
/// their responses. Commands are matched by incrementing ids.
pub async fn cdp_commands(ws_url: &str, commands: Vec<Value>) -> Result<Vec<Value>, String> {
    let (stream, _) = tokio::time::timeout(
        Duration::from_millis(2000),
        tokio_tungstenite::connect_async(ws_url),
    )
    .await
    .map_err(|_| "websocket connect timeout".to_string())?
    .map_err(|e| e.to_string())?;
    let (mut write, mut read) = stream.split();
    let mut results = Vec::new();

    for (index, mut command) in commands.into_iter().enumerate() {
        let id = (index + 1) as i64;
        command["id"] = serde_json::json!(id);
        write
            .send(Message::Text(command.to_string().into()))
            .await
            .map_err(|e| e.to_string())?;

        loop {
            let next = tokio::time::timeout(Duration::from_millis(2000), read.next())
                .await
                .map_err(|_| "cdp response timeout".to_string())?
                .ok_or_else(|| "cdp socket closed".to_string())?
                .map_err(|e| e.to_string())?;
            if let Message::Text(text) = next {
                if let Ok(value) = serde_json::from_str::<Value>(&text) {
                    if value.get("id").and_then(|v| v.as_i64()) == Some(id) {
                        results.push(value);
                        break;
                    }
                }
            }
        }
    }
    let _ = write.close().await;
    Ok(results)
}

pub fn target_ws(target: &Value) -> Option<String> {
    target
        .get("webSocketDebuggerUrl")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

pub fn target_url(target: &Value) -> String {
    target
        .get("url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}
