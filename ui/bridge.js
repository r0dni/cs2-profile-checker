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
