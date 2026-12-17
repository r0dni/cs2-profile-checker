const http = require('http');
const https = require('https');
const crypto = require('crypto');

// GSI auth token from CS2 config (gsi/gamestate_integration_cs2checker.cfg).
// Override via env GSI_AUTH_TOKEN if desired.
const GSI_AUTH_TOKEN = process.env.GSI_AUTH_TOKEN || 'CS2_CHECKER_TOKEN';
const MAX_POST_BODY = 2 * 1024 * 1024; // 2 MB cap for GSI packets
const MAX_CACHE_ENTRIES = 500;          // cap for /player-info cache
const recentApiKeys = { faceitKey: '', steamApiKey: '' }; // last keys seen from popup

const sessionPlayers = new Map();
let lastMapName = '';
let lastMapObj = null;

// ─── /player-info cache & dedup ───────────────────────────────────────────────
const playerInfoCache = new Map();   // cacheKey → { data, cachedAt }
const playerInfoPending = new Map(); // cacheKey → Promise<data>
const PLAYER_INFO_TTL = 15 * 60 * 1000; // 15 min

// Short stable hash for API keys so the cache refreshes when a key changes.
function keyHash(key) {
  return key ? crypto.createHash('sha256').update(key).digest('hex').slice(0, 12) : '0';
}

// Insert into cache enforcing a size limit (evict expired first, else oldest).
function cacheSet(key, entry) {
  playerInfoCache.set(key, entry);
  while (playerInfoCache.size > MAX_CACHE_ENTRIES) {
    const now = Date.now();
    let evicted = false;
    for (const [k, v] of playerInfoCache) {
      if (playerInfoCache.size <= MAX_CACHE_ENTRIES) break;
      if (now - v.cachedAt >= PLAYER_INFO_TTL) {
        playerInfoCache.delete(k);
        evicted = true;
      }
    }
    if (!evicted) {
      const oldestKey = playerInfoCache.keys().next().value;
      playerInfoCache.delete(oldestKey);
    }
  }
}

/**
 * Extract the text content of the first XML tag with the given name.
 * Works without any external XML parser.
 */
function extractXmlTag(xml, tag) {
  const open = `<${tag}>`;
  const close = `</${tag}>`;
  const s = xml.indexOf(open);
  if (s === -1) return null;
  const e = xml.indexOf(close, s);
  if (e === -1) return null;
  // Strip CDATA if present
  let val = xml.slice(s + open.length, e);
  val = val.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/, '$1').trim();
  return val || null;
}

/**
 * Fetch a URL with a timeout (ms).  Returns the full response body string.
 */
/**
 * Fetch a URL with a timeout (ms) and custom headers. Returns status and body.
 */
function httpsRequest(url, headers = {}, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const defaultHeaders = {
      'User-Agent': 'CS2ProfileChecker/1.0 (node.js)',
      'Accept': 'application/json,text/xml,text/plain;q=0.9',
      ...headers
    };

    const req = https.get(url, { headers: defaultHeaders }, (res) => {
      let body = '';
      res.on('data', c => { body += c; });
      res.on('end', () => resolve({ statusCode: res.statusCode, body }));
    });
    req.setTimeout(timeoutMs, () => { req.destroy(); reject(new Error('timeout')); });
    req.on('error', reject);
  });
}

function httpsGet(url, timeoutMs) {
  return httpsRequest(url, { 'Accept': 'text/xml,application/xml,text/plain;q=0.9' }, timeoutMs)
    .then(({ statusCode, body }) => {
      if (statusCode !== 200) {
        throw new Error(`Steam HTTP ${statusCode}`);
      }
      return body;
    });
}

/**
 * Fetch FACEIT profile and stats for steamid64.
 */
async function fetchFaceitData(steamid, faceitKey) {
  if (!faceitKey) return null;
  try {
    const playerRes = await httpsRequest(
      `https://open.faceit.com/data/v4/players?game=cs2&game_player_id=${encodeURIComponent(steamid)}`,
      { 'Authorization': `Bearer ${faceitKey}` },
      3000
    );

    if (playerRes.statusCode === 404) {
      return null;
    }
    if (playerRes.statusCode !== 200) {
      return null;
    }

    const pData = JSON.parse(playerRes.body);
    const cs2Game = pData.games && pData.games.cs2;
    const faceitResult = {
      nickname: pData.nickname || null,
      level: (cs2Game && cs2Game.skill_level) || pData.skill_level || null,
      elo: (cs2Game && cs2Game.faceit_elo) || null,
      winRate: null
    };

    // Optional winrate check if player_id is available
    if (pData.player_id) {
      try {
        const statsRes = await httpsRequest(
          `https://open.faceit.com/data/v4/players/${pData.player_id}/stats/cs2`,
          { 'Authorization': `Bearer ${faceitKey}` },
          2000
        );
        if (statsRes.statusCode === 200) {
          const sData = JSON.parse(statsRes.body);
          if (sData.lifetime && sData.lifetime['Win Rate %']) {
            faceitResult.winRate = sData.lifetime['Win Rate %'];
          }
        }
      } catch (err) {
        // Win rate is optional, ignore error
      }
    }

    return faceitResult;
  } catch (err) {
    return null;
  }
}

/**
 * Fetch Steam bans via Steam Web API ISteamUser/GetPlayerBans/v1
 */
async function fetchSteamBans(steamid, steamApiKey) {
  if (!steamApiKey) return null;
  try {
    const res = await httpsRequest(
      `https://api.steampowered.com/ISteamUser/GetPlayerBans/v1/?key=${encodeURIComponent(steamApiKey)}&steamids=${encodeURIComponent(steamid)}`,
      {},
      3500
    );
    if (res.statusCode !== 200) return null;

    const data = JSON.parse(res.body);
    if (data.players && data.players.length > 0) {
      const p = data.players[0];
      return {
        communityBanned: Boolean(p.CommunityBanned),
        vacBanned: Boolean(p.VACBanned),
        numberOfVACBans: p.NumberOfVACBans || 0,
        daysSinceLastBan: p.DaysSinceLastBan !== undefined ? p.DaysSinceLastBan : 0,
        numberOfGameBans: p.NumberOfGameBans || 0,
        economyBan: p.EconomyBan || 'none'
      };
    }
    return null;
  } catch (err) {
    return null;
  }
}

/**
 * Fetch CS2 hours via Steam Web API IPlayerService/GetOwnedGames (needs steamApiKey).
 * Returns hours as string or null.
 */
async function fetchSteamCs2Hours(steamid, steamApiKey) {
  if (!steamApiKey) return null;
  try {
    const res = await httpsRequest(
      `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(steamApiKey)}&steamid=${encodeURIComponent(steamid)}&include_appinfo=0&include_played_free_games=1`,
      {},
      3500
    );
    if (res.statusCode !== 200) return null;
    const data = JSON.parse(res.body);
    const games = data && data.response && data.response.games;
    if (!Array.isArray(games)) return null;
    const cs2 = games.find(g => Number(g.appid) === 730);
    if (!cs2 || typeof cs2.playtime_forever !== 'number') return null;
    const hours = cs2.playtime_forever / 60;
    return String(hours >= 100 ? Math.round(hours) : Math.round(hours * 10) / 10);
  } catch (err) {
    return null;
  }
}

/**
 * Fetch and parse Steam profile XML, FACEIT, and Steam Web API bans for one steamid64.
 * Uses composite cache key (steamid + api key flags/hashes) to refresh if keys are added.
 */
async function fetchPlayerInfo(steamid, faceitKey = '', steamApiKey = '') {
  const cacheKey = `${steamid}:F${keyHash(faceitKey)}:S${keyHash(steamApiKey)}`;

  // 1. Cache hit
  const cached = playerInfoCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < PLAYER_INFO_TTL) {
    return cached.data;
  }

  // 2. Already in-flight → reuse the same promise
  if (playerInfoPending.has(cacheKey)) {
    return playerInfoPending.get(cacheKey);
  }

  // 3. Fire requests concurrently
  const promise = (async () => {
    try {
      // Parallel fetch: Steam XML, FACEIT, Steam Web API bans & owned games (CS2 hours)
      const [xmlPromise, faceitPromise, steamBansPromise, steamHoursPromise] = [
        httpsGet(`https://steamcommunity.com/profiles/${steamid}/?xml=1`, 4000).catch(err => {
          return null;
        }),
        fetchFaceitData(steamid, faceitKey),
        fetchSteamBans(steamid, steamApiKey),
        fetchSteamCs2Hours(steamid, steamApiKey)
      ];

      const [xml, faceit, steamBans, apiCs2Hours] = await Promise.all([xmlPromise, faceitPromise, steamBansPromise, steamHoursPromise]);

      let privacyState = 'unknown';
      let vacBanned = 0;
      let tradeBanState = 'None';
      let memberSince = null;
      let cs2Hours = null;

      if (xml) {
        privacyState  = extractXmlTag(xml, 'privacyState')   || 'unknown';
        vacBanned     = parseInt(extractXmlTag(xml, 'vacBanned') || '0', 10);
        tradeBanState = extractXmlTag(xml, 'tradeBanState')   || 'None';
        memberSince   = extractXmlTag(xml, 'memberSince')     || null;

        // Parse CS2 hours from <mostPlayedGames> block
        const gamesBlockMatch = xml.match(/<mostPlayedGames>([\s\S]*?)<\/mostPlayedGames>/);
        if (gamesBlockMatch) {
          const gamesBlock = gamesBlockMatch[1];
          const gameEntries = gamesBlock.match(/<mostPlayedGame>[\s\S]*?<\/mostPlayedGame>/g) || [];
          for (const entry of gameEntries) {
            const gameLink = extractXmlTag(entry, 'gameLink') || '';
            const appid    = extractXmlTag(entry, 'appID')    || '';
            if (appid === '730' || gameLink.includes('/730')) {
              const hours = extractXmlTag(entry, 'hoursOnRecord');
              if (hours) {
                cs2Hours = hours.replace(/,/g, '');
              }
              break;
            }
          }
        }
      }

      // Steam XML no longer includes mostPlayedGames; fall back to Web API hours
      if (cs2Hours === null && apiCs2Hours !== null) {
        cs2Hours = apiCs2Hours;
      }

      // If Steam Web API bans returned, enhance vac/game ban data
      if (steamBans) {
        if (steamBans.vacBanned || steamBans.numberOfVACBans > 0) {
          vacBanned = 1;
        }
      }

      const data = {
        ok: true,
        steamid,
        privacyState,
        vacBanned,
        tradeBanState,
        memberSince,
        cs2Hours,
        faceit: faceit || null,
        steamBans: steamBans || null,
        cachedAt: Date.now()
      };

      cacheSet(cacheKey, { data, cachedAt: Date.now() });
      return data;
    } catch (err) {
      const data = {
        ok: false,
        steamid,
        error: err.message,
        cachedAt: Date.now()
      };
      // Cache errors briefly (30 s) to avoid hammering on network issues
      cacheSet(cacheKey, { data, cachedAt: Date.now() - PLAYER_INFO_TTL + 30000 });
      return data;
    } finally {
      playerInfoPending.delete(cacheKey);
    }
  })();

  playerInfoPending.set(cacheKey, promise);
  return promise;
}

/**
 * Pre-warm the cache for a list of steamids (fire-and-forget).
 */
function prewarmPlayerInfo(steamids) {
  const { faceitKey, steamApiKey } = recentApiKeys;
  const cacheSuffix = `F${keyHash(faceitKey)}:S${keyHash(steamApiKey)}`;
  for (const sid of steamids) {
    if (!sid || sid === 'observer') continue;
    const cacheKey = `${sid}:${cacheSuffix}`;
    const cached = playerInfoCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < PLAYER_INFO_TTL) continue;
    if (playerInfoPending.has(cacheKey)) continue;
    fetchPlayerInfo(sid, faceitKey, steamApiKey).catch(() => {}); // intentionally fire-and-forget
  }
}
// ─────────────────────────────────────────────────────────────────────────────

let latestMatchState = {
  connected: false,
  map: null,
  round: null,
  players: [],
  rawKeys: [],
  localSteamId: null,
  observedSteamId: null
};

let lastHeartbeat = Date.now();
let lastPacketTime = Date.now();
let localSteamId = '';      // provider.steamid — the user's own account
let observedSteamId = '';   // player.steamid — currently played/spectated player
const playerComponentPlayers = new Set(); // ids seen only via the `player` component

// Only answer browser-origin requests from the extension (or loopback HTTP used
// by the mock/test server). CS2 GSI, curl and desktop tools send no Origin.
function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (/^chrome-extension:\/\//i.test(origin)) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

const server = http.createServer((req, res) => {
  const origin = req.headers['origin'];
  if (origin && !isAllowedOrigin(origin)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Forbidden' }));
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-faceit-key, x-steam-key');
  if (origin) res.setHeader('Vary', 'Origin');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/status') {
    if (Date.now() - lastHeartbeat > 45000) {
      latestMatchState.connected = false;
    }
    if (Date.now() - lastPacketTime > 60000) {
      sessionPlayers.clear();
      playerComponentPlayers.clear();
      localSteamId = '';
      observedSteamId = '';
      latestMatchState.players = [];
      latestMatchState.map = null;
      latestMatchState.round = null;
      latestMatchState.localSteamId = null;
      latestMatchState.observedSteamId = null;
      lastMapName = '';
      lastMapObj = null;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(latestMatchState));
    return;
  }

  if (req.method === 'POST' && req.url === '/') {
    let body = '';
    let bodyTooLarge = false;
    req.on('data', chunk => {
      if (bodyTooLarge) return;
      body += chunk.toString();
      if (body.length > MAX_POST_BODY) {
        bodyTooLarge = true;
        body = '';
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Payload Too Large' }));
      }
    });
    req.on('end', () => {
      if (bodyTooLarge) return;
      try {
        const data = JSON.parse(body);
        const token = data && data.auth && data.auth.token;
        if (typeof token !== 'string' || token !== GSI_AUTH_TOKEN) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid GSI token' }));
          return;
        }
        lastHeartbeat = Date.now();
        lastPacketTime = Date.now();
        latestMatchState.connected = true;
        latestMatchState.rawKeys = Object.keys(data);

        console.log("Получен пакет от CS2. Ключи:", Object.keys(data));

        const packetLocalId = data.provider && data.provider.steamid ? String(data.provider.steamid) : '';

        let currentMapName = data.map?.name || data.provider?.map || null;
        if (currentMapName && currentMapName !== lastMapName) {
          sessionPlayers.clear();
          playerComponentPlayers.clear();
          observedSteamId = '';
          lastMapName = currentMapName;
        }

        // Выход в главное меню CS2: есть data.provider, но нет data.map и data.round
        if (data.provider && !data.map && !data.round) {
          sessionPlayers.clear();
          playerComponentPlayers.clear();
          localSteamId = '';
          observedSteamId = '';
          lastMapObj = null;
          lastMapName = '';
          latestMatchState.map = null;
          latestMatchState.round = null;
          latestMatchState.localSteamId = null;
          latestMatchState.observedSteamId = null;
        }

        if (packetLocalId && (data.map || data.round || data.player)) {
          localSteamId = packetLocalId;
        }

        if (data.map) {
          lastMapObj = {
            name: data.map.name || (lastMapObj ? lastMapObj.name : null),
            mode: data.map.mode || (lastMapObj ? lastMapObj.mode : null),
            phase: data.map.phase || (lastMapObj ? lastMapObj.phase : null),
            score_ct: data.map.team_ct?.score ?? (lastMapObj ? lastMapObj.score_ct : 0),
            score_t: data.map.team_t?.score ?? (lastMapObj ? lastMapObj.score_t : 0)
          };
          latestMatchState.map = lastMapObj;
        } else if (lastMapObj) {
          latestMatchState.map = lastMapObj;
        } else if (data.provider?.map) {
          lastMapObj = {
            name: data.provider.map,
            mode: data.provider.mode || 'unknown',
            phase: 'live',
            score_ct: 0,
            score_t: 0
          };
          latestMatchState.map = lastMapObj;
        }

        if (data.round) {
          latestMatchState.round = {
            phase: data.round.phase
          };
        }

        if (data.allplayers) {
          console.log("ALLPLAYERS ARMOR LOG:", Object.values(data.allplayers).map(p => `${p.name}: armor=${p.state?.armor}, helmet=${p.state?.helmet}`));
          Object.entries(data.allplayers).forEach(([steamid, playerData]) => {
            if (steamid && steamid !== 'observer') {
              const existing = sessionPlayers.get(steamid) || {};
              const pState = playerData.state || {};
              const armor = typeof pState.armor === 'number' ? pState.armor : (playerData.armor ?? existing.armor ?? 0);
              const helmet = Boolean(pState.helmet ?? playerData.helmet ?? existing.helmet);
              const pStats = playerData.match_stats || {};

              sessionPlayers.set(steamid, {
                steamid: steamid,
                steamId: steamid,
                name: playerData.name || existing.name || 'Unknown',
                team: playerData.team || existing.team || 'CT',
                hp: pState.health ?? existing.hp ?? 100,
                money: pState.money ?? existing.money ?? 0,
                armor: armor,
                helmet: helmet,
                kills: pStats.kills ?? existing.kills ?? 0,
                deaths: pStats.deaths ?? existing.deaths ?? 0,
                assists: pStats.assists ?? existing.assists ?? 0
              });
              playerComponentPlayers.delete(steamid);
            }
          });

          // allplayers is authoritative for the roster: drop stale observed-only entries
          const allPlayerIds = new Set(Object.keys(data.allplayers));
          for (const sid of Array.from(sessionPlayers.keys())) {
            if (!allPlayerIds.has(sid) && sid !== localSteamId && sid !== observedSteamId) {
              sessionPlayers.delete(sid);
              playerComponentPlayers.delete(sid);
            }
          }
        }

        if (data.player && data.player.steamid) {
          const observedId = String(data.player.steamid);
          observedSteamId = observedId;
          const existing = sessionPlayers.get(observedId) || {};
          const pState = data.player.state || {};
          const armor = typeof pState.armor === 'number' ? pState.armor : (data.player.armor ?? existing.armor ?? 0);
          const helmet = Boolean(pState.helmet ?? data.player.helmet ?? existing.helmet);
          const pStats = data.player.match_stats || {};

          sessionPlayers.set(observedId, {
            steamid: observedId,
            steamId: observedId,
            name: data.player.name || existing.name || 'Unknown',
            team: data.player.team || existing.team || 'unknown',
            hp: pState.health ?? existing.hp ?? 100,
            money: pState.money ?? existing.money ?? 0,
            armor: armor,
            helmet: helmet,
            kills: pStats.kills ?? existing.kills ?? 0,
            deaths: pStats.deaths ?? existing.deaths ?? 0,
            assists: pStats.assists ?? existing.assists ?? 0
          });
          if (data.allplayers && data.allplayers[observedId]) {
            playerComponentPlayers.delete(observedId);
          } else {
            playerComponentPlayers.add(observedId);
          }
        }

        // Without allplayers (normal play), keep the current observed/own player only
        for (const sid of Array.from(playerComponentPlayers)) {
          if (sid !== observedSteamId && sid !== localSteamId) {
            sessionPlayers.delete(sid);
            playerComponentPlayers.delete(sid);
          }
        }

        latestMatchState.localSteamId = localSteamId || null;
        latestMatchState.observedSteamId = observedSteamId || null;
        latestMatchState.players = Array.from(sessionPlayers.values()).map(p => ({
          ...p,
          isLocal: p.steamid === localSteamId,
          isObserved: p.steamid === observedSteamId
        }));

        // Background pre-warm /player-info cache for all session players
        prewarmPlayerInfo(Array.from(sessionPlayers.keys()));

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  // GET /player-info?steamid=<STEAMID64>
  if (req.method === 'GET' && req.url.startsWith('/player-info')) {
    const urlObj = new URL(req.url, 'http://127.0.0.1');
    const steamid = urlObj.searchParams.get('steamid') || '';

    if (!/^\d{17}$/.test(steamid)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Invalid steamid' }));
      return;
    }

    const faceitKey = req.headers['x-faceit-key'] ? String(req.headers['x-faceit-key']).trim() : '';
    const steamKey = req.headers['x-steam-key'] ? String(req.headers['x-steam-key']).trim() : '';
    recentApiKeys.faceitKey = faceitKey;
    recentApiKeys.steamApiKey = steamKey;

    fetchPlayerInfo(steamid, faceitKey, steamKey).then(data => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    }).catch(err => {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    });
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
});

const PORT = Number(process.env.GSI_PORT) || 3000;
server.listen(PORT, '127.0.0.1', () => {
  console.log(`CS2 GSI Server running at http://127.0.0.1:${PORT}`);
});
