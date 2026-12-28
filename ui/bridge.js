// Bridge between the desktop UI and the Tauri backend.
// In a regular browser (e.g. mock server tests) the same API falls back to fetch/localStorage.
(function () {
  const TAURI = window.__TAURI__;
  const isTauri = !!(TAURI && TAURI.core && typeof TAURI.core.invoke === 'function');
  const GSI_BASE_URL = 'http://127.0.0.1:3000';

  async function invoke(cmd, args) {
    return await TAURI.core.invoke(cmd, args || {});
  }

  async function fallbackResolveSteamId(input) {
    if (!input) return null;
    input = String(input).trim();
    if (!input) return null;

    let rawId = input;
    try {
      const url = new URL(input);
      if (url.hostname.includes('steamcommunity.com')) {
        const parts = url.pathname.split('/').filter(Boolean);
        if (parts.length >= 2) {
          if (parts[0] === 'profiles') return parts[1];
          if (parts[0] === 'id') rawId = parts[1];
        }
      }
    } catch (e) {}

    if (/^\d{17}$/.test(rawId)) return rawId;

    try {
      const response = await fetch(`https://steamcommunity.com/id/${rawId}/?xml=1`);
      const xmlText = await response.text();
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
      const node = xmlDoc.getElementsByTagName('steamID64')[0];
      if (node && node.textContent) return node.textContent.trim();
    } catch (err) {}

    return rawId;
  }

  async function fallbackGetSteamNickname(steamId) {
    if (!/^\d{17}$/.test(steamId)) return '';
    try {
      const res = await fetch(`https://steamcommunity.com/profiles/${steamId}/?xml=1`);
      const xmlText = await res.text();
      const xmlDoc = new DOMParser().parseFromString(xmlText, 'text/xml');
      const nameNode = xmlDoc.getElementsByTagName('steamID')[0];
      if (nameNode && nameNode.textContent) return nameNode.textContent.trim();
    } catch (err) {}
    return '';
  }

  const SETTINGS_KEYS = ['custom_tags', 'language', 'auto_paste', 'auto_open_trackers', 'auto_update', 'faceitApiKey', 'steamApiKey'];

  function legacyLocalNotes() {
    const result = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || SETTINGS_KEYS.includes(key)) continue;
      try {
        result[key] = JSON.parse(localStorage.getItem(key));
      } catch (e) {
        result[key] = localStorage.getItem(key);
      }
    }
    return result;
  }

  async function notesGetAllInternal() {
    if (isTauri) {
      const data = await invoke('notes_get_all');
      return data && typeof data === 'object' ? data : {};
    }
    return legacyLocalNotes();
  }

  window.CS2 = {
    isTauri,

    async getStatus() {
      if (isTauri) return await invoke('get_status');
      const res = await fetch(`${GSI_BASE_URL}/status`);
      return await res.json();
    },

    async getPlayerInfo(steamid, faceitApiKey, steamApiKey) {
      if (isTauri) {
        return await invoke('get_player_info', {
          steamid,
          faceitKey: faceitApiKey || '',
          steamApiKey: steamApiKey || ''
        });
      }
      const headers = {};
      if (faceitApiKey) headers['x-faceit-key'] = faceitApiKey;
      if (steamApiKey) headers['x-steam-key'] = steamApiKey;
      const res = await fetch(`${GSI_BASE_URL}/player-info?steamid=${encodeURIComponent(steamid)}`, { headers });
      if (!res.ok) return null;
      return await res.json();
    },

    async resolveSteamId(input) {
      if (isTauri) return await invoke('resolve_steam_id', { input: String(input || '') });
      return await fallbackResolveSteamId(input);
    },

    async getSteamNickname(steamid) {
      if (isTauri) return await invoke('get_steam_nickname', { steamid: String(steamid || '') });
      return await fallbackGetSteamNickname(steamid);
    },

    async openTracker(url) {
      if (isTauri) {
        try {
          return await invoke('open_tracker', { url });
        } catch (err) {
          console.error('open_tracker failed:', err);
          return;
        }
      }
      if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
        chrome.tabs.create({ url });
      } else {
        window.open(url, '_blank', 'noopener');
      }
    },

    async openTrackers(urls, options = {}) {
      if (isTauri) {
        return await invoke('open_trackers_overlay', {
          urls: Array.isArray(urls) ? urls : [],
          maxTabs: Math.max(0, Number(options && options.maxTabs) || 0),
          closeOld: !!(options && options.closeOld)
        });
      }
      return null;
    },

    async openExternal(url) {
      if (isTauri) {
        try {
          return await invoke('open_external', { url });
        } catch (err) {
          console.error('open_external failed:', err);
          return;
        }
      }
      if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
        chrome.tabs.create({ url });
      } else {
        window.open(url, '_blank', 'noopener');
      }
    },

    async readClipboard() {
      if (isTauri) return await invoke('read_clipboard');
      return await navigator.clipboard.readText();
    },

    async writeClipboard(text) {
      if (isTauri) return await invoke('write_clipboard', { text: String(text || '') });
      return await navigator.clipboard.writeText(String(text || ''));
    },

    async getAutostart() {
      if (isTauri) {
        try {
          return !!(await invoke('get_autostart'));
        } catch (err) {
          console.error('get_autostart failed:', err);
          return null;
        }
      }
      return null;
    },

    async setAutostart(enabled) {
      if (isTauri) return !!(await invoke('set_autostart', { enabled: !!enabled }));
      return null;
    },

    async getAppVersion() {
      if (isTauri) {
        try {
          return await invoke('get_app_version');
        } catch (err) {
          console.error('get_app_version failed:', err);
          return '';
        }
      }
      return '';
    },

    async checkUpdate() {
      if (isTauri) return await invoke('update_check');
      return { available: false, currentVersion: '', error: 'Обновления доступны только в десктоп-приложении' };
    },

    async installUpdate() {
      if (isTauri) return await invoke('update_install');
      return null;
    },

    onUpdateProgress(handler) {
      if (isTauri && TAURI.event && typeof TAURI.event.listen === 'function') {
        return TAURI.event.listen('update-progress', event => handler(event.payload));
      }
      return Promise.resolve(() => {});
    },

    async getCustomTags() {
      if (isTauri) {
        try {
          return await invoke('get_custom_tags');
        } catch (err) {
          console.error('get_custom_tags failed:', err);
          return null;
        }
      }
      return null;
    },

    async setCustomTags(tags) {
      if (isTauri) return await invoke('set_custom_tags', { tags: Array.isArray(tags) ? tags : [] });
      return null;
    },

    async checkApiKey(kind, key) {
      if (isTauri) {
        return await invoke('check_api_key', {
          kind: String(kind || ''),
          key: String(key || '')
        });
      }
      return null;
    },

    async cloudGetConfig() {
      if (isTauri) {
        try {
          return await invoke('cloud_get_config');
        } catch (err) {
          console.error('cloud_get_config failed:', err);
          return null;
        }
      }
      return null;
    },

    async cloudSetConfig(enabled, token, folder) {
      if (isTauri) {
        return await invoke('cloud_set_config', {
          enabled: !!enabled,
          token: String(token || ''),
          folder: String(folder || '')
        });
      }
      return null;
    },

    async cloudCheckToken(token) {
      if (isTauri) {
        return await invoke('cloud_check_token', {
          token: String(token || '')
        });
      }
      return null;
    },

    async cloudSyncNow() {
      if (isTauri) {
        return await invoke('cloud_sync_now');
      }
      return null;
    },

    async notesGetAll() {
      return await notesGetAllInternal();
    },

    async notesGet(identifiers) {
      const ids = Array.isArray(identifiers) ? identifiers : [identifiers];
      const all = await notesGetAllInternal();
      const result = {};
      ids.forEach(id => {
        if (id && Object.prototype.hasOwnProperty.call(all, id)) result[id] = all[id];
      });
      return result;
    },

    async notesSet(key, value) {
      if (isTauri) return await invoke('notes_set', { key, value });
      localStorage.setItem(key, JSON.stringify(value));
    },

    async notesRemove(key) {
      if (isTauri) return await invoke('notes_remove', { key });
      localStorage.removeItem(key);
    },

    async notesSetMany(notes) {
      if (isTauri) return await invoke('notes_set_many', { notes });
      Object.entries(notes || {}).forEach(([key, value]) => {
        localStorage.setItem(key, JSON.stringify(value));
      });
    },

    async notesRecordView(steamid, source) {
      if (isTauri) return await invoke('notes_record_view', { steamid, source });
      return null;
    },

    async notesRestoreBackup() {
      if (isTauri) {
        try {
          return await invoke('notes_restore_backup');
        } catch (err) {
          console.error('notes_restore_backup failed:', err);
          return null;
        }
      }
      return null;
    },

    async secureGetKey(kind) {
      if (isTauri) {
        try {
          return await invoke('secure_get_key', { kind: String(kind || '') });
        } catch (err) {
          console.error('secure_get_key failed:', err);
          return '';
        }
      }
      return '';
    },

    async secureSetKey(kind, value) {
      if (isTauri) {
        try {
          await invoke('secure_set_key', { kind: String(kind || ''), value: String(value || '') });
          return true;
        } catch (err) {
          console.error('secure_set_key failed:', err);
          return false;
        }
      }
      return false;
    },

    async recentPlayersGet() {
      if (isTauri) {
        try {
          const res = await invoke('recent_players_get');
          return Array.isArray(res) ? res : [];
        } catch (err) {
          console.error('recent_players_get failed:', err);
          return [];
        }
      }
      return [];
    },

    async recentPlayersClear() {
      if (isTauri) {
        try {
          return await invoke('recent_players_clear');
        } catch (err) {
          console.error('recent_players_clear failed:', err);
          return false;
        }
      }
      return false;
    },

    async overlayDiagnostics() {
      if (isTauri) {
        try {
          return await invoke('overlay_diagnostics');
        } catch (err) {
          console.error('overlay_diagnostics failed:', err);
          return null;
        }
      }
      return null;
    },

    async readAppLogTail(lines) {
      if (isTauri) {
        try {
          return await invoke('read_app_log_tail', { lines: Number(lines) || 150 });
        } catch (err) {
          console.error('read_app_log_tail failed:', err);
          return '';
        }
      }
      return '';
    },

    // One-time migration of notes saved by older builds in localStorage (WebView2)
    // into the Rust JSON store (`notes.json`).
    async migrateLegacyNotes() {
      if (!isTauri) return 0;
      const legacy = legacyLocalNotes();
      const keys = Object.keys(legacy);
      if (!keys.length) return 0;

      const existing = await notesGetAllInternal();
      const toMigrate = {};
      keys.forEach(key => {
        if (!Object.prototype.hasOwnProperty.call(existing, key)) {
          toMigrate[key] = legacy[key];
        }
      });
      if (Object.keys(toMigrate).length) {
        await invoke('notes_set_many', { notes: toMigrate });
      }
      keys.forEach(key => localStorage.removeItem(key));
      return keys.length;
    },

    async hideWindow() {
      if (isTauri) return await invoke('hide_window');
      window.close();
    },

    async getCurrentProfileUrl() {
      if (isTauri) {
        try {
          return await invoke('get_overlay_profile');
        } catch (err) {
          return null;
        }
      }
      if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.query) {
        return await new Promise(resolve => {
          chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
            resolve(tabs && tabs[0] && tabs[0].url ? tabs[0].url : null);
          });
        });
      }
      return null;
    },

    async saveTextFile(fileName, content) {
      if (isTauri) {
        try {
          return await invoke('save_text_file', { fileName, content });
        } catch (err) {
          console.error('save_text_file failed:', err);
          alert('Не удалось сохранить файл: ' + err);
          return null;
        }
      }
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(content);
      const anchor = document.createElement('a');
      anchor.setAttribute('href', dataStr);
      anchor.setAttribute('download', fileName);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      return fileName;
    },

    async loadTextFile() {
      if (isTauri) {
        try {
          return await invoke('load_text_file');
        } catch (err) {
          console.error('load_text_file failed:', err);
          alert('Не удалось открыть файл: ' + err);
          return null;
        }
      }
      return null;
    },

    async saveGsiConfig(content) {
      if (isTauri) {
        try {
          return await invoke('save_gsi_config', { content });
        } catch (err) {
          console.error('save_gsi_config failed:', err);
          alert('Не удалось сохранить конфиг: ' + err);
          return null;
        }
      }
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gamestate_integration_checker.cfg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return 'gamestate_integration_checker.cfg';
    },

    onOverlayProfile(handler) {
      if (isTauri && TAURI.event && typeof TAURI.event.listen === 'function') {
        return TAURI.event.listen('overlay-profile', event => handler(event.payload));
      }
      return Promise.resolve(() => {});
    }
  };
})();
