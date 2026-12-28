use crate::notes::NotesStore;
use crate::player_info::PlayerInfoService;
use crate::recent::RecentStore;
use axum::{
    body::Bytes,
    extract::{DefaultBodyLimit, Query, State},
    http::{HeaderMap, HeaderName, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const MAX_POST_BODY: usize = 2 * 1024 * 1024;

pub struct GsiState {
    inner: Mutex<GsiInner>,
    token: String,
    player_info: Arc<PlayerInfoService>,
    notes: Arc<NotesStore>,
    recent: Arc<RecentStore>,
}

struct GsiInner {
    session_players: HashMap<String, Value>,
    last_map_name: String,
    last_map_obj: Option<Value>,
    last_heartbeat: Instant,
    last_packet_time: Instant,
    local_steam_id: String,
    observed_steam_id: String,
    player_component_players: HashSet<String>,
    recent_recorded: HashSet<String>,
    raw_keys: Vec<String>,
    connected: bool,
    map: Option<Value>,
    round: Option<Value>,
}

impl GsiInner {
    fn new() -> Self {
        let now = Instant::now();
        Self {
            session_players: HashMap::new(),
            last_map_name: String::new(),
            last_map_obj: None,
            last_heartbeat: now,
            last_packet_time: now,
            local_steam_id: String::new(),
            observed_steam_id: String::new(),
            player_component_players: HashSet::new(),
            recent_recorded: HashSet::new(),
            raw_keys: Vec::new(),
            connected: false,
            map: None,
            round: None,
        }
    }

    fn clear_session(&mut self) {
        self.session_players.clear();
        self.player_component_players.clear();
        self.recent_recorded.clear();
        self.local_steam_id.clear();
        self.observed_steam_id.clear();
        self.map = None;
        self.round = None;
        self.last_map_name.clear();
        self.last_map_obj = None;
        self.raw_keys.clear();
    }
}

impl GsiState {
    pub fn new(
        token: String,
        player_info: Arc<PlayerInfoService>,
        notes: Arc<NotesStore>,
        recent: Arc<RecentStore>,
    ) -> Self {
        Self {
            inner: Mutex::new(GsiInner::new()),
            token,
            player_info,
            notes,
            recent,
        }
    }

    pub fn process_packet(&self, data: &Value) {
        let mut inner = self.inner.lock().unwrap();
        inner.last_heartbeat = Instant::now();
        inner.last_packet_time = Instant::now();
        inner.connected = true;
        inner.raw_keys = data
            .as_object()
            .map(|obj| obj.keys().cloned().collect())
            .unwrap_or_default();

        let provider = data.get("provider");
        let has_provider = provider.map(|v| v.is_object()).unwrap_or(false);
        let has_map = data.get("map").map(|v| v.is_object()).unwrap_or(false);
        let has_round = data.get("round").map(|v| v.is_object()).unwrap_or(false);
        let has_player = data.get("player").map(|v| v.is_object()).unwrap_or(false);

        let packet_local_id = provider
            .and_then(|p| get_string(p, "steamid"))
            .unwrap_or_default();

        let current_map_name = data
            .get("map")
            .and_then(|m| get_string(m, "name"))
            .filter(|s| !s.is_empty())
            .or_else(|| {
                provider
                    .and_then(|p| get_string(p, "map"))
                    .filter(|s| !s.is_empty())
            });
        if let Some(name) = current_map_name {
            if inner.last_map_name != name {
                inner.session_players.clear();
                inner.player_component_players.clear();
                inner.recent_recorded.clear();
                inner.observed_steam_id.clear();
                inner.last_map_name = name;
            }
        }

        // Exit to main menu: provider present, but no map and no round.
        if has_provider && !has_map && !has_round {
            inner.clear_session();
        }

        if !packet_local_id.is_empty() && (has_map || has_round || has_player) {
            inner.local_steam_id = packet_local_id;
        }

        if has_map {
            if let Some(m) = data.get("map") {
                let prev = inner.last_map_obj.clone();
                let prev_ref = prev.as_ref();
                let name = get_string(m, "name")
                    .or_else(|| prev_ref.and_then(|p| get_string(p, "name")));
                let mode = get_string(m, "mode")
                    .or_else(|| prev_ref.and_then(|p| get_string(p, "mode")));
                let phase = get_string(m, "phase")
                    .or_else(|| prev_ref.and_then(|p| get_string(p, "phase")));
                let score_ct = m
                    .get("team_ct")
                    .and_then(|t| t.get("score"))
                    .filter(|v| v.is_number())
                    .cloned()
                    .or_else(|| prev_ref.and_then(|p| p.get("score_ct")).cloned())
                    .unwrap_or(json!(0));
                let score_t = m
                    .get("team_t")
                    .and_then(|t| t.get("score"))
                    .filter(|v| v.is_number())
                    .cloned()
                    .or_else(|| prev_ref.and_then(|p| p.get("score_t")).cloned())
                    .unwrap_or(json!(0));
                let map_obj = json!({
                    "name": name,
                    "mode": mode,
                    "phase": phase,
                    "score_ct": score_ct,
                    "score_t": score_t
                });
                inner.last_map_obj = Some(map_obj.clone());
                inner.map = Some(map_obj);
            }
        } else if let Some(prev) = inner.last_map_obj.clone() {
            inner.map = Some(prev);
        } else if let Some(provider_map) = provider
            .and_then(|p| get_string(p, "map"))
            .filter(|s| !s.is_empty())
        {
            let mode = provider
                .and_then(|p| get_string(p, "mode"))
                .unwrap_or_else(|| "unknown".to_string());
            let map_obj = json!({
                "name": provider_map,
                "mode": mode,
                "phase": "live",
                "score_ct": 0,
                "score_t": 0
            });
            inner.last_map_obj = Some(map_obj.clone());
            inner.map = Some(map_obj);
        }

        if has_round {
            if let Some(round) = data.get("round") {
                inner.round = Some(json!({
                    "phase": round.get("phase").cloned().unwrap_or(Value::Null)
                }));
            }
        }

        if let Some(allplayers) = data.get("allplayers").and_then(|v| v.as_object()) {
            for (sid, pdata) in allplayers.iter() {
                if sid.is_empty() || sid == "observer" {
                    continue;
                }
                let existing = inner
                    .session_players
                    .get(sid)
                    .cloned()
                    .unwrap_or(Value::Null);
                let pstate = pdata.get("state");
                let pstats = pdata.get("match_stats");
                let armor = first_number(&[
                    pstate.and_then(|s| s.get("armor")),
                    pdata.get("armor"),
                    existing.get("armor"),
                ])
                .unwrap_or(json!(0));
                let helmet = first_bool(&[
                    pstate.and_then(|s| s.get("helmet")),
                    pdata.get("helmet"),
                    existing.get("helmet"),
                ])
                .unwrap_or(json!(false));
                let name = non_empty_string(pdata, "name")
                    .or_else(|| non_empty_string(&existing, "name"))
                    .unwrap_or_else(|| "Unknown".to_string());
                let team = non_empty_string(pdata, "team")
                    .or_else(|| non_empty_string(&existing, "team"))
                    .unwrap_or_else(|| "CT".to_string());
                let hp = first_number(&[
                    pstate.and_then(|s| s.get("health")),
                    existing.get("hp"),
                ])
                .unwrap_or(json!(100));
                let money = first_number(&[
                    pstate.and_then(|s| s.get("money")),
                    existing.get("money"),
                ])
                .unwrap_or(json!(0));
                let kills = first_number(&[
                    pstats.and_then(|s| s.get("kills")),
                    existing.get("kills"),
                ])
                .unwrap_or(json!(0));
                let deaths = first_number(&[
                    pstats.and_then(|s| s.get("deaths")),
                    existing.get("deaths"),
                ])
                .unwrap_or(json!(0));
                let assists = first_number(&[
                    pstats.and_then(|s| s.get("assists")),
                    existing.get("assists"),
                ])
                .unwrap_or(json!(0));

                let obj = json!({
                    "steamid": sid,
                    "steamId": sid,
                    "name": name,
                    "team": team,
                    "hp": hp,
                    "money": money,
                    "armor": armor,
                    "helmet": helmet,
                    "kills": kills,
                    "deaths": deaths,
                    "assists": assists
                });
                inner.session_players.insert(sid.clone(), obj);
                inner.player_component_players.remove(sid);
            }

            // allplayers is authoritative for the roster: drop stale entries.
            let all_ids: HashSet<String> = allplayers.keys().cloned().collect();
            let local = inner.local_steam_id.clone();
            let observed = inner.observed_steam_id.clone();
            let to_remove: Vec<String> = inner
                .session_players
                .keys()
                .filter(|sid| {
                    !all_ids.contains(sid.as_str())
                        && sid.as_str() != local
                        && sid.as_str() != observed
                })
                .cloned()
                .collect();
            for sid in to_remove {
                inner.session_players.remove(&sid);
                inner.player_component_players.remove(&sid);
            }
        }

        if has_player {
            if let Some(player) = data.get("player") {
                if let Some(observed_id) = non_empty_string(player, "steamid") {
                    inner.observed_steam_id = observed_id.clone();
                    let existing = inner
                        .session_players
                        .get(&observed_id)
                        .cloned()
                        .unwrap_or(Value::Null);
                    let pstate = player.get("state");
                    let pstats = player.get("match_stats");
                    let armor = first_number(&[
                        pstate.and_then(|s| s.get("armor")),
                        player.get("armor"),
                        existing.get("armor"),
                    ])
                    .unwrap_or(json!(0));
                    let helmet = first_bool(&[
                        pstate.and_then(|s| s.get("helmet")),
                        player.get("helmet"),
                        existing.get("helmet"),
                    ])
                    .unwrap_or(json!(false));
                    let name = non_empty_string(player, "name")
                        .or_else(|| non_empty_string(&existing, "name"))
                        .unwrap_or_else(|| "Unknown".to_string());
                    let team = non_empty_string(player, "team")
                        .or_else(|| non_empty_string(&existing, "team"))
                        .unwrap_or_else(|| "unknown".to_string());
                    let hp = first_number(&[
                        pstate.and_then(|s| s.get("health")),
                        existing.get("hp"),
                    ])
                    .unwrap_or(json!(100));
                    let money = first_number(&[
                        pstate.and_then(|s| s.get("money")),
                        existing.get("money"),
                    ])
                    .unwrap_or(json!(0));
                    let kills = first_number(&[
                        pstats.and_then(|s| s.get("kills")),
                        existing.get("kills"),
                    ])
                    .unwrap_or(json!(0));
                    let deaths = first_number(&[
                        pstats.and_then(|s| s.get("deaths")),
                        existing.get("deaths"),
                    ])
                    .unwrap_or(json!(0));
                    let assists = first_number(&[
                        pstats.and_then(|s| s.get("assists")),
                        existing.get("assists"),
                    ])
                    .unwrap_or(json!(0));

                    let obj = json!({
                        "steamid": observed_id,
                        "steamId": observed_id,
                        "name": name,
                        "team": team,
                        "hp": hp,
                        "money": money,
                        "armor": armor,
                        "helmet": helmet,
                        "kills": kills,
                        "deaths": deaths,
                        "assists": assists
                    });
                    inner.session_players.insert(observed_id.clone(), obj);
                    let in_allplayers = data
                        .get("allplayers")
                        .and_then(|v| v.as_object())
                        .map(|m| m.contains_key(&observed_id))
                        .unwrap_or(false);
                    if in_allplayers {
                        inner.player_component_players.remove(&observed_id);
                    } else {
                        inner.player_component_players.insert(observed_id);
                    }
                }
            }
        }

        // Without allplayers (normal play), keep the current observed/own player only.
        let local = inner.local_steam_id.clone();
        let observed = inner.observed_steam_id.clone();
        let stale: Vec<String> = inner
            .player_component_players
            .iter()
            .filter(|sid| sid.as_str() != observed && sid.as_str() != local)
            .cloned()
            .collect();
        for sid in stale {
            inner.session_players.remove(&sid);
            inner.player_component_players.remove(&sid);
        }

        // Persist newly seen match players for the in-app "Recent players" list.
        // Record each player once per map/session to avoid a disk write per GSI packet.
        let local = inner.local_steam_id.clone();
        let map_name = inner
            .map
            .as_ref()
            .and_then(|m| m.get("name"))
            .and_then(Value::as_str)
            .map(str::to_string);
        let mode = inner
            .map
            .as_ref()
            .and_then(|m| m.get("mode"))
            .and_then(Value::as_str)
            .map(str::to_string);
        let new_recent_players: Vec<(String, Option<String>)> = inner
            .session_players
            .iter()
            .filter(|(sid, _)| {
                sid.as_str() != local
                    && crate::player_info::is_steamid64(sid)
                    && !inner.recent_recorded.contains(*sid)
            })
            .map(|(sid, player)| {
                let name = player
                    .get("name")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("unknown"))
                    .map(str::to_string);
                (sid.clone(), name)
            })
            .collect();
        for (sid, _) in &new_recent_players {
            inner.recent_recorded.insert(sid.clone());
        }

        let prewarm_ids: Vec<String> = inner.session_players.keys().cloned().collect();
        drop(inner);
        self.player_info.prewarm(&prewarm_ids);
        for (sid, name) in new_recent_players {
            self.recent.record(
                &sid,
                name.as_deref(),
                "match",
                mode.as_deref(),
                map_name.as_deref(),
            );
        }
    }

    pub fn status_json(&self) -> Value {
        let mut inner = self.inner.lock().unwrap();
        let now = Instant::now();
        if now.duration_since(inner.last_heartbeat) > Duration::from_secs(45) {
            inner.connected = false;
        }
        if now.duration_since(inner.last_packet_time) > Duration::from_secs(60) {
            inner.connected = false;
            inner.clear_session();
        }

        let local = inner.local_steam_id.clone();
        let observed = inner.observed_steam_id.clone();
        let mut players: Vec<Value> = inner
            .session_players
            .values()
            .cloned()
            .map(|mut player| {
                if let Some(obj) = player.as_object_mut() {
                    let sid = obj
                        .get("steamid")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    obj.insert(
                        "isLocal".to_string(),
                        json!(!local.is_empty() && sid == local),
                    );
                    obj.insert(
                        "isObserved".to_string(),
                        json!(!observed.is_empty() && sid == observed),
                    );
                }
                player
            })
            .collect();
        players.sort_by(|a, b| {
            let team_a = a.get("team").and_then(|v| v.as_str()).unwrap_or("");
            let team_b = b.get("team").and_then(|v| v.as_str()).unwrap_or("");
            let name_a = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let name_b = b.get("name").and_then(|v| v.as_str()).unwrap_or("");
            team_a.cmp(team_b).then(name_a.cmp(name_b))
        });

        json!({
            "connected": inner.connected,
            "map": inner.map.clone().unwrap_or(Value::Null),
            "round": inner.round.clone().unwrap_or(Value::Null),
            "players": players,
            "rawKeys": inner.raw_keys,
            "localSteamId": if local.is_empty() { Value::Null } else { json!(local) },
            "observedSteamId": if observed.is_empty() { Value::Null } else { json!(observed) }
        })
    }
}

fn get_string(v: &Value, key: &str) -> Option<String> {
    match v.get(key) {
        Some(Value::String(s)) => Some(s.clone()),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    }
}

fn non_empty_string(v: &Value, key: &str) -> Option<String> {
    get_string(v, key).filter(|s| !s.is_empty())
}

fn first_number(values: &[Option<&Value>]) -> Option<Value> {
    for v in values {
        if let Some(v) = v {
            if v.is_number() {
                return Some(Value::clone(*v));
            }
        }
    }
    None
}

fn first_bool(values: &[Option<&Value>]) -> Option<Value> {
    for v in values {
        if let Some(v) = v {
            if v.is_boolean() {
                return Some(Value::clone(*v));
            }
        }
    }
    None
}

pub fn spawn_server(state: Arc<GsiState>, port: u16) {
    tauri::async_runtime::spawn(async move {
        let router = Router::new()
            .route("/", post(handle_gsi))
            .route("/status", get(handle_status))
            .route("/player-info", get(handle_player_info))
            .route(
                "/overlay/notes",
                get(handle_overlay_notes_get)
                    .post(handle_overlay_notes_post)
                    .options(handle_overlay_notes_options),
            )
            .layer(DefaultBodyLimit::max(MAX_POST_BODY))
            .with_state(state);
        let addr = std::net::SocketAddr::from(([127, 0, 0, 1], port));
        match tokio::net::TcpListener::bind(addr).await {
            Ok(listener) => {
                crate::util::app_log(format!("GSI server listening on http://127.0.0.1:{port}"));
                if let Err(err) = axum::serve(listener, router).await {
                    crate::util::app_log(format!("GSI server error: {err}"));
                }
            }
            Err(err) => crate::util::app_log(format!(
                "GSI server failed to bind 127.0.0.1:{port}: {err}"
            )),
        }
    });
}

async fn handle_status(State(state): State<Arc<GsiState>>) -> Json<Value> {
    Json(state.status_json())
}

async fn handle_gsi(
    State(state): State<Arc<GsiState>>,
    body: Bytes,
) -> (StatusCode, Json<Value>) {
    let data: Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => return (StatusCode::BAD_REQUEST, Json(json!({"error": "Invalid JSON"}))),
    };
    let token = data
        .get("auth")
        .and_then(|a| a.get("token"))
        .and_then(|t| t.as_str())
        .unwrap_or("");
    if token != state.token {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({"error": "Invalid GSI token"})),
        );
    }
    state.process_packet(&data);
    (StatusCode::OK, Json(json!({"success": true})))
}

fn overlay_origin(headers: &HeaderMap) -> Option<String> {
    let origin = headers
        .get("origin")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .trim()
        .trim_end_matches('/');
    if origin == "https://steamcommunity.com" {
        Some(origin.to_string())
    } else {
        None
    }
}

fn add_overlay_cors(response: &mut Response, origin: Option<&str>) {
    if let Some(origin) = origin {
        let headers = response.headers_mut();
        if let Ok(value) = HeaderValue::from_str(origin) {
            headers.insert(
                HeaderName::from_static("access-control-allow-origin"),
                value,
            );
        }
        headers.insert(
            HeaderName::from_static("access-control-allow-methods"),
            HeaderValue::from_static("GET, POST, OPTIONS"),
        );
        headers.insert(
            HeaderName::from_static("access-control-allow-headers"),
            HeaderValue::from_static("content-type"),
        );
        headers.insert(
            HeaderName::from_static("access-control-allow-private-network"),
            HeaderValue::from_static("true"),
        );
        headers.insert(
            HeaderName::from_static("vary"),
            HeaderValue::from_static("Origin"),
        );
    }
}

fn overlay_response(status: StatusCode, headers: &HeaderMap, body: Value) -> Response {
    let mut response = (status, Json(body)).into_response();
    add_overlay_cors(&mut response, overlay_origin(headers).as_deref());
    response
}

fn valid_note_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 64
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

async fn handle_overlay_notes_options(headers: HeaderMap) -> Response {
    let mut response = StatusCode::NO_CONTENT.into_response();
    add_overlay_cors(&mut response, overlay_origin(&headers).as_deref());
    response
}

async fn handle_overlay_notes_get(
    State(state): State<Arc<GsiState>>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if headers.get("origin").is_some() && overlay_origin(&headers).is_none() {
        return overlay_response(
            StatusCode::FORBIDDEN,
            &headers,
            json!({"ok": false, "error": "Origin not allowed"}),
        );
    }
    let steamid = params.get("steamid").cloned().unwrap_or_default();
    if !valid_note_key(&steamid) {
        return overlay_response(
            StatusCode::BAD_REQUEST,
            &headers,
            json!({"ok": false, "error": "Invalid steamid"}),
        );
    }
    let note = state.notes.get(&steamid);
    overlay_response(StatusCode::OK, &headers, json!({"ok": true, "note": note}))
}

async fn handle_overlay_notes_post(
    State(state): State<Arc<GsiState>>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if headers.get("origin").is_some() && overlay_origin(&headers).is_none() {
        return overlay_response(
            StatusCode::FORBIDDEN,
            &headers,
            json!({"ok": false, "error": "Origin not allowed"}),
        );
    }
    let data: Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => {
            return overlay_response(
                StatusCode::BAD_REQUEST,
                &headers,
                json!({"ok": false, "error": "Invalid JSON"}),
            )
        }
    };
    let steamid = data
        .get("steamid")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if !valid_note_key(&steamid) {
        return overlay_response(
            StatusCode::BAD_REQUEST,
            &headers,
            json!({"ok": false, "error": "Invalid steamid"}),
        );
    }
    let text = data
        .get("text")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if text.chars().count() > 50_000 {
        return overlay_response(
            StatusCode::BAD_REQUEST,
            &headers,
            json!({"ok": false, "error": "Note too long"}),
        );
    }
    let last_name = data.get("lastName").and_then(|v| v.as_str());
    let history = data.get("namesHistory").and_then(|v| v.as_array()).map(|arr| {
        arr.iter()
            .filter_map(|v| v.as_str().map(|s| s.to_string()))
            .collect::<Vec<_>>()
    });
    match state.notes.update_text(&steamid, &text, last_name, history) {
        Ok(note) => overlay_response(StatusCode::OK, &headers, json!({"ok": true, "note": note})),
        Err(err) => overlay_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            &headers,
            json!({"ok": false, "error": err}),
        ),
    }
}

async fn handle_player_info(
    State(state): State<Arc<GsiState>>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> (StatusCode, Json<Value>) {
    let steamid = params.get("steamid").cloned().unwrap_or_default();
    if !crate::player_info::is_steamid64(&steamid) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"ok": false, "error": "Invalid steamid"})),
        );
    }
    let faceit_key = headers
        .get("x-faceit-key")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .trim()
        .to_string();
    let steam_key = headers
        .get("x-steam-key")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .trim()
        .to_string();
    let data = state
        .player_info
        .get(&steamid, &faceit_key, &steam_key)
        .await;
    (StatusCode::OK, Json(data))
}
