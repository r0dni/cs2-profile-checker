use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::Mutex as AsyncMutex;

const PLAYER_INFO_TTL: Duration = Duration::from_secs(15 * 60);
const ERROR_TTL: Duration = Duration::from_secs(30);
const MAX_CACHE_ENTRIES: usize = 500;

pub fn is_steamid64(s: &str) -> bool {
    s.len() == 17 && s.bytes().all(|b| b.is_ascii_digit())
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Short stable hash for API keys so the cache refreshes when a key changes.
fn key_hash(key: &str) -> String {
    if key.is_empty() {
        return "0".to_string();
    }
    let digest = Sha256::digest(key.as_bytes());
    digest.iter().take(6).map(|b| format!("{:02x}", b)).collect()
}

#[derive(Clone)]
pub struct PlayerInfoService {
    client: reqwest::Client,
    inner: Arc<Mutex<CacheInner>>,
    key_locks: Arc<Mutex<HashMap<String, Arc<AsyncMutex<()>>>>>,
    in_flight: Arc<Mutex<HashSet<String>>>,
    last_fetch: Arc<AsyncMutex<Instant>>,
}

struct CacheInner {
    cache: HashMap<String, CacheEntry>,
    recent_faceit: String,
    recent_steam: String,
}

struct CacheEntry {
    data: Value,
    cached_at: Instant,
    ttl: Duration,
}

impl PlayerInfoService {
    pub fn new() -> Self {
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert(
            reqwest::header::ACCEPT_LANGUAGE,
            reqwest::header::HeaderValue::from_static("ru-RU,ru;q=0.9,en;q=0.8"),
        );
        let client = reqwest::Client::builder()
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
            .default_headers(headers)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        let last_fetch = Instant::now()
            .checked_sub(Duration::from_secs(10))
            .unwrap_or_else(Instant::now);
        Self {
            client,
            inner: Arc::new(Mutex::new(CacheInner {
                cache: HashMap::new(),
                recent_faceit: String::new(),
                recent_steam: String::new(),
            })),
            key_locks: Arc::new(Mutex::new(HashMap::new())),
            in_flight: Arc::new(Mutex::new(HashSet::new())),
            last_fetch: Arc::new(AsyncMutex::new(last_fetch)),
        }
    }

    /// Space out requests to Steam Community so bursts do not trigger HTTP 429.
    async fn wait_fetch_gap(&self) {
        let mut last = self.last_fetch.lock().await;
        let min_gap = Duration::from_millis(2000);
        let elapsed = last.elapsed();
        if elapsed < min_gap {
            tokio::time::sleep(min_gap - elapsed).await;
        }
        *last = Instant::now();
    }

    /// Fetch (or take from cache) profile info for steamid64.
    pub async fn get(&self, steamid: &str, faceit_key: &str, steam_api_key: &str) -> Value {
        let cache_key = format!(
            "{}:F{}:S{}",
            steamid,
            key_hash(faceit_key),
            key_hash(steam_api_key)
        );
        {
            let mut inner = self.inner.lock().unwrap();
            inner.recent_faceit = faceit_key.to_string();
            inner.recent_steam = steam_api_key.to_string();
            if let Some(entry) = inner.cache.get(&cache_key) {
                if entry.cached_at.elapsed() < entry.ttl {
                    return entry.data.clone();
                }
            }
        }

        // Deduplicate concurrent requests for the same steamid + keys.
        let key_lock = {
            let mut locks = self.key_locks.lock().unwrap();
            locks
                .entry(cache_key.clone())
                .or_insert_with(|| Arc::new(AsyncMutex::new(())))
                .clone()
        };
        let _guard = key_lock.lock().await;

        {
            let inner = self.inner.lock().unwrap();
            if let Some(entry) = inner.cache.get(&cache_key) {
                if entry.cached_at.elapsed() < entry.ttl {
                    return entry.data.clone();
                }
            }
        }

        self.wait_fetch_gap().await;
        {
            let mut in_flight = self.in_flight.lock().unwrap();
            in_flight.insert(cache_key.clone());
        }

        let (data, xml_ok) =
            fetch_player_info_remote(&self.client, steamid, faceit_key, steam_api_key).await;
        let ttl = if xml_ok { PLAYER_INFO_TTL } else { ERROR_TTL };
        {
            let mut inner = self.inner.lock().unwrap();
            cache_set(&mut inner.cache, cache_key.clone(), data.clone(), Instant::now(), ttl);
        }
        {
            let mut in_flight = self.in_flight.lock().unwrap();
            in_flight.remove(&cache_key);
        }
        data
    }

    /// Fire-and-forget cache warm-up for a list of steamids.
    pub fn prewarm(&self, steamids: &[String]) {
        let (faceit_key, steam_api_key) = {
            let inner = self.inner.lock().unwrap();
            (inner.recent_faceit.clone(), inner.recent_steam.clone())
        };
        for sid in steamids {
            if !is_steamid64(sid) {
                continue;
            }
            let cache_key = format!(
                "{}:F{}:S{}",
                sid,
                key_hash(&faceit_key),
                key_hash(&steam_api_key)
            );
            {
                let inner = self.inner.lock().unwrap();
                if let Some(entry) = inner.cache.get(&cache_key) {
                    if entry.cached_at.elapsed() < entry.ttl {
                        continue;
                    }
                }
            }
            if self.in_flight.lock().unwrap().contains(&cache_key) {
                continue;
            }
            let service = self.clone();
            let sid = sid.clone();
            let faceit_key = faceit_key.clone();
            let steam_api_key = steam_api_key.clone();
            tauri::async_runtime::spawn(async move {
                let _ = service.get(&sid, &faceit_key, &steam_api_key).await;
            });
        }
    }

    /// Parse SteamID / profile URL; resolves vanity URLs via Steam XML.
    pub async fn resolve_steam_id(&self, input: &str) -> String {
        let trimmed = input.trim();
        if trimmed.is_empty() {
            return String::new();
        }
        if is_steamid64(trimmed) {
            return trimmed.to_string();
        }

        let mut raw_id = trimmed.to_string();
        if trimmed.contains("steamcommunity.com") {
            let after_host = trimmed
                .split("steamcommunity.com")
                .nth(1)
                .unwrap_or("");
            let path_only = after_host.split(['?', '#']).next().unwrap_or(after_host);
            let parts: Vec<&str> = path_only.split('/').filter(|s| !s.is_empty()).collect();
            if parts.len() >= 2 {
                if parts[0] == "profiles" && is_steamid64(parts[1]) {
                    return parts[1].to_string();
                }
                if parts[0] == "id" {
                    raw_id = parts[1].to_string();
                }
            }
        }

        if is_steamid64(&raw_id) {
            return raw_id;
        }

        self.wait_fetch_gap().await;
        let url = format!("https://steamcommunity.com/id/{raw_id}/?xml=1");
        match self
            .http_get_text(&url, "text/xml,application/xml,text/plain;q=0.9", Duration::from_millis(4000))
            .await
        {
            Ok(xml) => {
                if let Some(id) = extract_xml_tag(&xml, "steamID64") {
                    if is_steamid64(&id) {
                        return id;
                    }
                }
                crate::util::app_log(format!(
                    "resolve_steam_id: steamID64 not found for vanity {raw_id}"
                ));
            }
            Err(err) => {
                crate::util::app_log(format!(
                    "resolve_steam_id: Steam XML failed for vanity {raw_id}: {err}"
                ));
            }
        }
        raw_id
    }

    /// Fetch current Steam nickname for a steamid64.
    pub async fn get_steam_nickname(&self, steamid: &str) -> String {
        if !is_steamid64(steamid) {
            return String::new();
        }
        self.wait_fetch_gap().await;
        let url = format!("https://steamcommunity.com/profiles/{steamid}/?xml=1");
        match self
            .http_get_text(&url, "text/xml,application/xml,text/plain;q=0.9", Duration::from_millis(4000))
            .await
        {
            Ok(xml) => extract_xml_tag(&xml, "steamID")
                .map(|s| decode_xml_entities(&s))
                .unwrap_or_default(),
            Err(_) => String::new(),
        }
    }

    async fn http_get_text(
        &self,
        url: &str,
        accept: &str,
        timeout: Duration,
    ) -> Result<String, String> {
        let resp = self
            .client
            .get(url)
            .header("Accept", accept)
            .timeout(timeout)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("HTTP {}", resp.status().as_u16()));
        }
        resp.text().await.map_err(|e| e.to_string())
    }
}

fn cache_set(
    cache: &mut HashMap<String, CacheEntry>,
    key: String,
    data: Value,
    now: Instant,
    ttl: Duration,
) {
    cache.insert(
        key,
        CacheEntry {
            data,
            cached_at: now,
            ttl,
        },
    );
    while cache.len() > MAX_CACHE_ENTRIES {
        let mut evicted = false;
        let expired: Vec<String> = cache
            .iter()
            .filter(|(_, v)| now.duration_since(v.cached_at) >= v.ttl)
            .map(|(k, _)| k.clone())
            .collect();
        for k in expired {
            if cache.len() <= MAX_CACHE_ENTRIES {
                break;
            }
            cache.remove(&k);
            evicted = true;
        }
        if !evicted {
            if let Some(oldest) = cache.iter().min_by_key(|(_, v)| v.cached_at).map(|(k, _)| k.clone()) {
                cache.remove(&oldest);
            } else {
                break;
            }
        }
    }
}

async fn fetch_player_info_remote(
    client: &reqwest::Client,
    steamid: &str,
    faceit_key: &str,
    steam_api_key: &str,
) -> (Value, bool) {
    let xml_url = format!("https://steamcommunity.com/profiles/{steamid}/?xml=1");
    let xml_fut = http_get(client, &xml_url, "text/xml,application/xml,text/plain;q=0.9", Duration::from_millis(4000));
    let faceit_fut = fetch_faceit(client, steamid, faceit_key);
    let bans_fut = fetch_steam_bans(client, steamid, steam_api_key);
    let hours_fut = fetch_cs2_hours(client, steamid, steam_api_key);

    let (xml_res, faceit, steam_bans, api_hours) =
        tokio::join!(xml_fut, faceit_fut, bans_fut, hours_fut);
    let xml = match xml_res {
        Ok(xml) => Some(xml),
        Err(err) => {
            crate::util::app_log(format!(
                "player-info: Steam XML failed for {steamid}: {err}"
            ));
            None
        }
    };
    let xml_ok = xml.is_some();
    let nickname = xml
        .as_ref()
        .and_then(|xml_text| extract_xml_tag(xml_text, "steamID"))
        .map(|name| decode_xml_entities(&name));

    let mut privacy_state = "unknown".to_string();
    let mut vac_banned: i64 = 0;
    let mut trade_ban_state = "None".to_string();
    let mut member_since: Option<String> = None;
    let mut cs2_hours: Option<String> = None;

    if let Some(xml) = &xml {
        if let Some(v) = extract_xml_tag(xml, "privacyState") {
            privacy_state = v;
        }
        if let Some(v) = extract_xml_tag(xml, "vacBanned") {
            vac_banned = v.parse::<i64>().unwrap_or(0);
        }
        if let Some(v) = extract_xml_tag(xml, "tradeBanState") {
            trade_ban_state = v;
        }
        member_since = extract_xml_tag(xml, "memberSince");

        // Parse CS2 hours from <mostPlayedGames> block (legacy Steam XML field)
        if let Some(block_start) = xml.find("<mostPlayedGames>") {
            let after = &xml[block_start + "<mostPlayedGames>".len()..];
            if let Some(block_end) = after.find("</mostPlayedGames>") {
                let block = &after[..block_end];
                for entry in block.split("<mostPlayedGame>").skip(1) {
                    let entry = entry.split("</mostPlayedGame>").next().unwrap_or(entry);
                    let game_link = extract_xml_tag(entry, "gameLink").unwrap_or_default();
                    let app_id = extract_xml_tag(entry, "appID").unwrap_or_default();
                    if app_id == "730" || game_link.contains("/730") {
                        if let Some(hours) = extract_xml_tag(entry, "hoursOnRecord") {
                            cs2_hours = Some(hours.replace(',', ""));
                        }
                        break;
                    }
                }
            }
        }
    }

    if cs2_hours.is_none() {
        cs2_hours = api_hours;
    }

    if let Some(bans) = &steam_bans {
        let vac = bans.get("vacBanned").and_then(|v| v.as_bool()).unwrap_or(false);
        let vac_count = bans.get("numberOfVACBans").and_then(|v| v.as_i64()).unwrap_or(0);
        if vac || vac_count > 0 {
            vac_banned = 1;
        }
    }

    (
        json!({
            "ok": true,
            "steamid": steamid,
            "nickname": nickname,
            "privacyState": privacy_state,
            "vacBanned": vac_banned,
            "tradeBanState": trade_ban_state,
            "memberSince": member_since,
            "cs2Hours": cs2_hours,
            "faceit": faceit,
            "steamBans": steam_bans,
            "cachedAt": now_ms()
        }),
        xml_ok,
    )
}

async fn http_get(
    client: &reqwest::Client,
    url: &str,
    accept: &str,
    timeout: Duration,
) -> Result<String, String> {
    let resp = client
        .get(url)
        .header("Accept", accept)
        .timeout(timeout)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status().as_u16()));
    }
    resp.text().await.map_err(|e| e.to_string())
}

async fn fetch_faceit(client: &reqwest::Client, steamid: &str, faceit_key: &str) -> Option<Value> {
    if faceit_key.is_empty() {
        return None;
    }
    let player_url = format!(
        "https://open.faceit.com/data/v4/players?game=cs2&game_player_id={steamid}"
    );
    let resp = client
        .get(&player_url)
        .header("Authorization", format!("Bearer {faceit_key}"))
        .timeout(Duration::from_millis(3000))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let pdata: Value = resp.json().await.ok()?;
    let cs2_game = pdata.get("games").and_then(|g| g.get("cs2"));
    let nickname = pdata.get("nickname").cloned().unwrap_or(Value::Null);
    let level = cs2_game
        .and_then(|g| g.get("skill_level"))
        .cloned()
        .or_else(|| pdata.get("skill_level").cloned())
        .unwrap_or(Value::Null);
    let elo = cs2_game
        .and_then(|g| g.get("faceit_elo"))
        .cloned()
        .unwrap_or(Value::Null);
    let mut win_rate = Value::Null;

    if let Some(player_id) = pdata.get("player_id").and_then(|v| v.as_str()) {
        let stats_url = format!("https://open.faceit.com/data/v4/players/{player_id}/stats/cs2");
        if let Ok(resp) = client
            .get(&stats_url)
            .header("Authorization", format!("Bearer {faceit_key}"))
            .timeout(Duration::from_millis(2000))
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(stats) = resp.json::<Value>().await {
                    if let Some(wr) = stats.get("lifetime").and_then(|l| l.get("Win Rate %")) {
                        if !wr.is_null() {
                            win_rate = wr.clone();
                        }
                    }
                }
            }
        }
    }

    Some(json!({
        "nickname": nickname,
        "level": level,
        "elo": elo,
        "winRate": win_rate
    }))
}

async fn fetch_steam_bans(
    client: &reqwest::Client,
    steamid: &str,
    steam_api_key: &str,
) -> Option<Value> {
    if steam_api_key.is_empty() {
        return None;
    }
    let url = format!(
        "https://api.steampowered.com/ISteamUser/GetPlayerBans/v1/?key={steam_api_key}&steamids={steamid}"
    );
    let resp = client
        .get(&url)
        .timeout(Duration::from_millis(3500))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let data: Value = resp.json().await.ok()?;
    let player = data.get("players")?.as_array()?.first()?;
    Some(json!({
        "communityBanned": player.get("CommunityBanned").and_then(|v| v.as_bool()).unwrap_or(false),
        "vacBanned": player.get("VACBanned").and_then(|v| v.as_bool()).unwrap_or(false),
        "numberOfVACBans": player.get("NumberOfVACBans").and_then(|v| v.as_i64()).unwrap_or(0),
        "daysSinceLastBan": player.get("DaysSinceLastBan").and_then(|v| v.as_i64()).unwrap_or(0),
        "numberOfGameBans": player.get("NumberOfGameBans").and_then(|v| v.as_i64()).unwrap_or(0),
        "economyBan": player.get("EconomyBan").and_then(|v| v.as_str()).unwrap_or("none")
    }))
}

async fn fetch_cs2_hours(
    client: &reqwest::Client,
    steamid: &str,
    steam_api_key: &str,
) -> Option<String> {
    if steam_api_key.is_empty() {
        return None;
    }
    let url = format!(
        "https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key={steam_api_key}&steamid={steamid}&include_appinfo=0&include_played_free_games=1"
    );
    let resp = client
        .get(&url)
        .timeout(Duration::from_millis(3500))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let data: Value = resp.json().await.ok()?;
    let games = data.get("response")?.get("games")?.as_array()?;
    let cs2 = games
        .iter()
        .find(|g| g.get("appid").and_then(|v| v.as_u64()) == Some(730))?;
    let minutes = cs2.get("playtime_forever").and_then(|v| v.as_f64())?;
    let hours = minutes / 60.0;
    if hours >= 100.0 {
        Some(format!("{}", hours.round() as i64))
    } else {
        Some(format!("{}", (hours * 10.0).round() / 10.0))
    }
}

fn extract_xml_tag(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = xml.find(&open)?;
    let after = start + open.len();
    let rel_end = xml[after..].find(&close)?;
    let raw = &xml[after..after + rel_end];
    let cleaned = if let (Some(a), Some(b)) = (raw.find("<![CDATA["), raw.find("]]>")) {
        if b > a + 9 {
            &raw[a + 9..b]
        } else {
            raw
        }
    } else {
        raw
    };
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn decode_xml_entities(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
}
