
  // Single place for the local GSI server address (keep in sync with gsi/server.js, cfg and manifest).
  const GSI_PORT = 3000;
  const GSI_BASE_URL = `http://127.0.0.1:${GSI_PORT}`;

  // Browser shortcuts (F3 find bar, F5, Ctrl+F, ...) are disabled for the
  // WebView2 window via `browserAcceleratorKeys: false`; also block F3 in JS
  // so regular browser/mock runs do not open the find bar either.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F3') {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  /**
   * Fetch /player-info from local GSI server and render info badges into container.
   * Returns the parsed data object or null if unavailable.
   * Silent on failure (server may be offline).
   */
  async function fetchPlayerInfoBadges(steamId, badgesContainer) {
    if (!steamId || !/^\d{17}$/.test(steamId)) return null;
    try {
      // Get stored API keys to forward to the backend
      const keys = await new Promise(resolve => {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(['faceitApiKey', 'steamApiKey'], resolve);
        } else {
          resolve({
            faceitApiKey: localStorage.getItem('faceitApiKey') || '',
            steamApiKey: localStorage.getItem('steamApiKey') || ''
          });
        }
      });

      const info = await window.CS2.getPlayerInfo(
        steamId,
        (keys.faceitApiKey || '').trim(),
        (keys.steamApiKey || '').trim()
      );
      if (!info || !info.ok) return null;

      // Render badges into supplied container
      if (badgesContainer) {
        badgesContainer.innerHTML = '';

        // Privacy badge
        if (info.privacyState && info.privacyState !== 'public') {
          const b = document.createElement('span');
          b.className = 'pi-badge pi-badge--muted';
          b.textContent = '🔒 Профиль скрыт';
          badgesContainer.appendChild(b);
        }

        // VAC / Game Ban badge
        const vacBadge = document.createElement('span');
        const hasBan = info.vacBanned === 1 || (info.steamBans && (info.steamBans.vacBanned || info.steamBans.numberOfVACBans > 0 || info.steamBans.numberOfGameBans > 0));
        if (hasBan) {
          vacBadge.className = 'pi-badge pi-badge--danger';
          if (info.steamBans && info.steamBans.daysSinceLastBan > 0) {
            vacBadge.textContent = `🚫 BAN (${info.steamBans.daysSinceLastBan} дн. назад)`;
          } else {
            vacBadge.textContent = '🚫 VAC BAN';
          }
        } else {
          vacBadge.className = 'pi-badge pi-badge--success';
          vacBadge.textContent = '✅ VAC: Чисто';
        }
        badgesContainer.appendChild(vacBadge);

        // Account age badge
        if (info.memberSince) {
          const yearMatch = String(info.memberSince).match(/\d{4}/);
          const yearStr = yearMatch ? yearMatch[0] : info.memberSince;
          const b = document.createElement('span');
          b.className = 'pi-badge pi-badge--info';
          b.textContent = `📅 Акк: ${yearStr}`;
          badgesContainer.appendChild(b);
        }

        // CS2 hours badge
        const hoursB = document.createElement('span');
        hoursB.className = 'pi-badge pi-badge--info';
        if (info.cs2Hours !== null && info.cs2Hours !== undefined) {
          hoursB.textContent = `🎮 ${info.cs2Hours} ч.`;
        } else if (info.privacyState !== 'public') {
          hoursB.textContent = '🎮 Часы скрыты';
        } else {
          hoursB.textContent = '🎮 CS2: н/д';
        }
        badgesContainer.appendChild(hoursB);

        // FACEIT badge
        if (info.faceit && (info.faceit.level || info.faceit.elo)) {
          const fb = document.createElement('span');
          const lvl = Number(info.faceit.level) || 0;
          if (lvl >= 8) {
            fb.className = 'pi-badge pi-badge--faceit-high';
          } else if (lvl >= 4) {
            fb.className = 'pi-badge pi-badge--faceit-mid';
          } else {
            fb.className = 'pi-badge pi-badge--faceit-low';
          }
          const eloStr = info.faceit.elo ? ` • ${info.faceit.elo} ELO` : '';
          const wrStr = info.faceit.winRate ? ` (${info.faceit.winRate}%)` : '';
          fb.textContent = `FACEIT LVL ${info.faceit.level || '?'}${eloStr}${wrStr}`;
          badgesContainer.appendChild(fb);
        }
      }

      return info;
    } catch (e) {
      // Server offline or request aborted — silent
      return null;
    }
  }

  async function fetchSteamNickname(steamId) {
    if (!/^\d{17}$/.test(steamId)) return '';
    try {
      const name = await window.CS2.getSteamNickname(steamId);
      if (name) return sanitizeNickname(name);
    } catch (e) {
      console.error('Error fetching steam nickname:', e);
    }
    return '';
  }

  function sanitizeNickname(name) {
    if (!name) return 'No Nickname';
    const trimmed = name.trim();
    if (!trimmed) return 'Invisible Name';
    return trimmed;
  }
const i18n = {
  ru: {
    appTitle: "CS2 Profile Checker",
    tabProfile: "Профиль",
    tabLive: "🎮 Live Матч",
    profileLabel: "Steam ID / Ссылка на профиль",
    profilePlaceholder: "Введите Steam ID или ссылку...",
    errorMsg: "Введите корректный Steam ID или URL.",
    trackersTitle: "Трекеры",
    noteTitle: "Заметка по игроку",
    notePlaceholder: "Заметка по игроку (подозрение в софте, твинк...)",
    deleteNoteBtn: "Удалить заметку",
    exportBtn: "📥 Экспорт",
    importBtn: "📤 Импорт",
    viewAllNotesBtn: "📋 Все заметки",
    settingsTitle: "Настройки",
    langLabel: "Язык интерфейса",
    autostartLabel: "Запускать при входе в Windows (свёрнуто в трей)",
    autostartError: "Не удалось изменить автозапуск",
    autoPasteLabel: "Авто-вставка из буфера при открытии",
    updatesTitle: "Обновления приложения",
    autoUpdateLabel: "Автоматически проверять и устанавливать обновления",
    checkUpdateBtn: "Проверить обновления",
    installUpdateBtn: "Установить обновление",
    updateCurrentVersion: "Текущая версия",
    updateNewVersion: "Доступно обновление",
    updateChecking: "Проверяю обновления...",
    updateUpToDate: "Установлена последняя версия",
    updateDownloading: "Скачивание обновления",
    updateInstalling: "Установка обновления и перезапуск...",
    updateError: "Не удалось проверить обновления",
    updateNoRelease: "Релиз с обновлениями ещё не опубликован на GitHub",
    updateInstallError: "Не удалось установить обновление",
    updateNotesLabel: "Что нового",
    autoOpenTitle: "Авто-открытие трекеров при вводе ID",
    overlayUnavailable: "Steam Overlay недоступен — трекеры не открыты. Запустите CS2/Steam и откройте оверлей.",
    trackerOpenPartial: "Не удалось открыть часть вкладок в Steam Overlay.",
    notesTabNotes: "Заметки",
    notesTabViewed: "Просмотренные",
    noViewedFound: "Просмотренных профилей пока нет",
    viewedBadge: "Просмотрен",
    viewSourceOverlay: "оверлей Steam",
    viewSourceInput: "ввод ID",
    viewHistoryTitle: "История просмотров:",
    tagsManagerLabel: "Конструктор быстрых тегов",
    addTagBtn: "Добавить",
    tagNamePlaceholder: "Имя тега...",
    allNotesTitle: "Сохраненные заметки",
    searchPlaceholder: "Поиск по SteamID или заметке...",
    clipboardEmpty: "Буфер обмена пуст.",
    clipboardError: "Не удалось прочитать буфер обмена.",
    notSteamTab: "В оверлее Steam сейчас нет открытого профиля.",
    savedStatus: "Сохранено",
    savingStatus: "Сохранение...",
    deletedStatus: "Удалено",
    enterIdStatus: "Введите ID игрока",
    importedSuccess: "Заметки успешно импортированы!",
    importError: "Ошибка при чтении JSON файла.",
    invalidBackup: "Неверный формат файла бэкапа.",
    noNotesFound: "Заметки не найдены",
    tagNameRequired: "Введите имя тега.",
    gsiWaiting: `Ожидание подключения к GSI (порт ${GSI_PORT})...`,
    gsiConnected: "Подключено к CS2 (GSI Active)",
    gsiDisconnected: "Отключено от GSI",
    teamT: "Команда T",
    teamCT: "Команда CT",
    noPlayersLive: "Нет данных об игроках",
    mapLabel: "Карта: ",
    scoreLabel: "Счет: ",
    gsiHelperTitle: "GSI сервер не запущен",
    gsiHelperDesc: "Для работы Live-матча запустите локальный сервер и настройте конфиг игры:",
    gsiCopyCmdBtn: "📋 Скопировать команду запуска",
    gsiCopyCmdSuccess: "Скопировано!",
    gsiDownloadCfgBtn: "📥 Скачать конфиг CS2",
    gsiInstallPathLabel: "Путь установки:",
    apiKeysTitle: "API-ключи (опционально)",
    apiKeySaved: "Сохранено",
    faceitKeyHelp: "Даёт FACEIT-бейдж: уровень, ELO и winrate. Без ключа FACEIT не запрашивается.",
    steamKeyHelp: "Даёт детальные баны (VAC/Game Ban) и часы CS2. Без ключа часы CS2 будут «н/д».",
    checkKeyBtn: "Проверить",
    getKeyLinkBtn: "Где получить ключ",
    keyChecking: "Проверка...",
    keyEmpty: "Сначала вставьте ключ",
    keyValid: "Ключ работает",
    keyInvalid: "Ключ не принят",
    keyCheckFailed: "Проверка недоступна",
    cloudTitle: "Облачная синхронизация (Яндекс.Диск)",
    yandexSyncEnable: "Автосинхронизация с Яндекс.Диском",
    yandexTokenLabel: "OAuth-токен Яндекс.Диска",
    yandexSyncHelp: "Заметки, история просмотров и теги сохраняются в папке приложения на Яндекс.Диске (раздел «Приложения»). API-ключи и токен в облако не отправляются.",
    syncNowBtn: "Синхронизировать",
    yandexTokenLinkBtn: "Как получить токен",
    cloudCheckingToken: "Проверяю токен...",
    cloudTokenEmpty: "Сначала вставьте OAuth-токен",
    cloudTokenValid: "Токен работает",
    cloudTokenInvalid: "Токен не принят",
    cloudCheckFailed: "Проверка недоступна",
    cloudSyncing: "Синхронизация...",
    cloudSynced: "Синхронизировано",
    cloudSyncFailed: "Ошибка синхронизации",
    cloudAutoOff: "Автосинхронизация выключена",
    cloudLastSync: "Последняя синхронизация: ",
    cloudNeverSynced: "Синхронизация ещё не выполнялась",
    cloudCounts: "Заметок: {notes}, тегов: {tags}",
    cloudErrorNoToken: "Токен не указан",
    cloudErrorInvalidToken: "Токен не принят Яндексом",
    cloudErrorForbidden: "Недостаточно прав токена: нужен доступ к папке приложения (cloud_api:disk.app_folder) или чтение/запись/информация о Диске",
    cloudErrorNetwork: "Нет связи с Яндекс.Диском",
    cloudErrorInvalidRemote: "Файл в облаке повреждён — синхронизация остановлена, данные не перезаписаны",
    cloudErrorGeneric: "Не удалось синхронизировать",
    hotkeysTitle: "Горячие клавиши",
    hotkeyToggleWindow: "Показать/скрыть окно приложения (работает даже в игре)",
    hotkeyOverlaySave: "Сохранить заметку в панели поверх профиля Steam",
    hotkeysHint: "Если Ctrl+Shift+F8 уже занята другой программой, приложение автоматически пробует Ctrl+Alt+F8, затем F9. Клик по иконке в трее также показывает/скрывает окно.",
    recentBtn: "👥 Недавние",
    recentBtnTitle: "Недавние игроки",
    recentModalTitle: "Недавние игроки",
    recentEmpty: "Недавних игроков пока нет. Откройте профиль или сыграйте матч.",
    recentLoading: "Загрузка...",
    viewSourceMatch: "матч",
    recentOpenHint: "Открыть профиль в приложении"
  },
  en: {
    appTitle: "CS2 Profile Checker",
    tabProfile: "Profile",
    tabLive: "🎮 Live Match",
    profileLabel: "Steam ID / Profile URL",
    profilePlaceholder: "Enter Steam profile URL or ID...",
    errorMsg: "Please enter a valid Steam ID or URL.",
    trackersTitle: "Trackers",
    noteTitle: "Player Note",
    notePlaceholder: "Player note (suspicious, smurf...)",
    deleteNoteBtn: "Delete Note",
    exportBtn: "📥 Export",
    importBtn: "📤 Import",
    viewAllNotesBtn: "📋 All Notes",
    settingsTitle: "Settings",
    langLabel: "Language",
    autostartLabel: "Launch at Windows startup (minimized to tray)",
    autostartError: "Failed to change autostart",
    autoPasteLabel: "Auto-paste from clipboard on open",
    updatesTitle: "App updates",
    autoUpdateLabel: "Automatically check for and install updates",
    checkUpdateBtn: "Check for updates",
    installUpdateBtn: "Install update",
    updateCurrentVersion: "Current version",
    updateNewVersion: "Update available",
    updateChecking: "Checking for updates...",
    updateUpToDate: "You are on the latest version",
    updateDownloading: "Downloading update",
    updateInstalling: "Installing update and restarting...",
    updateError: "Failed to check for updates",
    updateNoRelease: "Update release is not published on GitHub yet",
    updateInstallError: "Failed to install update",
    updateNotesLabel: "What's new",
    autoOpenTitle: "Auto-open trackers on ID input",
    overlayUnavailable: "Steam Overlay is unavailable — trackers were not opened. Start CS2/Steam and open the overlay.",
    trackerOpenPartial: "Some tracker tabs could not be opened in Steam Overlay.",
    notesTabNotes: "Notes",
    notesTabViewed: "Viewed",
    noViewedFound: "No viewed profiles yet",
    viewedBadge: "Viewed",
    viewSourceOverlay: "Steam overlay",
    viewSourceInput: "ID input",
    viewHistoryTitle: "View history:",
    tagsManagerLabel: "Quick Tags Manager",
    addTagBtn: "Add",
    tagNamePlaceholder: "Tag name...",
    allNotesTitle: "Saved Notes",
    searchPlaceholder: "Search by SteamID or note...",
    clipboardEmpty: "Clipboard is empty.",
    clipboardError: "Failed to read clipboard.",
    notSteamTab: "No Steam profile is open in the overlay.",
    savedStatus: "Saved",
    savingStatus: "Saving...",
    deletedStatus: "Deleted",
    enterIdStatus: "Enter player ID",
    importedSuccess: "Notes successfully imported!",
    importError: "Error reading JSON file.",
    invalidBackup: "Invalid backup file format.",
    noNotesFound: "No notes found",
    tagNameRequired: "Tag name is required.",
    gsiWaiting: `Waiting for GSI connection (port ${GSI_PORT})...`,
    gsiConnected: "Connected to CS2 (GSI Active)",
    gsiDisconnected: "Disconnected from GSI",
    teamT: "Team T",
    teamCT: "Team CT",
    noPlayersLive: "No players data",
    mapLabel: "Map: ",
    scoreLabel: "Score: ",
    gsiHelperTitle: "GSI Server is offline",
    gsiHelperDesc: "To use Live Match, start the local server and set up the game config:",
    gsiCopyCmdBtn: "📋 Copy Launch Command",
    gsiCopyCmdSuccess: "Copied!",
    gsiDownloadCfgBtn: "📥 Download CS2 Config",
    gsiInstallPathLabel: "Install path:",
    apiKeysTitle: "API Keys (optional)",
    apiKeySaved: "Saved",
    faceitKeyHelp: "Enables the FACEIT badge: level, ELO and win rate. Without a key FACEIT is not queried.",
    steamKeyHelp: "Enables detailed bans (VAC/Game Ban) and CS2 hours. Without a key CS2 hours show as N/A.",
    checkKeyBtn: "Check",
    getKeyLinkBtn: "Where to get a key",
    keyChecking: "Checking...",
    keyEmpty: "Paste a key first",
    keyValid: "Key works",
    keyInvalid: "Key not accepted",
    keyCheckFailed: "Check unavailable",
    cloudTitle: "Cloud Sync (Yandex.Disk)",
    yandexSyncEnable: "Auto-sync with Yandex.Disk",
    yandexTokenLabel: "Yandex.Disk OAuth token",
    yandexSyncHelp: "Notes, view history and tags are stored in the app folder on Yandex.Disk (under “Apps”). API keys and the token are never uploaded.",
    syncNowBtn: "Sync now",
    yandexTokenLinkBtn: "How to get a token",
    cloudCheckingToken: "Checking token...",
    cloudTokenEmpty: "Paste an OAuth token first",
    cloudTokenValid: "Token works",
    cloudTokenInvalid: "Token not accepted",
    cloudCheckFailed: "Check unavailable",
    cloudSyncing: "Syncing...",
    cloudSynced: "Synced",
    cloudSyncFailed: "Sync failed",
    cloudAutoOff: "Auto-sync is off",
    cloudLastSync: "Last sync: ",
    cloudNeverSynced: "Not synced yet",
    cloudCounts: "Notes: {notes}, tags: {tags}",
    cloudErrorNoToken: "Token is not set",
    cloudErrorInvalidToken: "Token was rejected by Yandex",
    cloudErrorForbidden: "Token lacks permissions: app-folder access (cloud_api:disk.app_folder) or full Disk read/write/info is required",
    cloudErrorNetwork: "Cannot reach Yandex.Disk",
    cloudErrorInvalidRemote: "Cloud file is damaged — sync stopped, data not overwritten",
    cloudErrorGeneric: "Sync failed",
    hotkeysTitle: "Hotkeys",
    hotkeyToggleWindow: "Show/hide the app window (works in-game too)",
    hotkeyOverlaySave: "Save the note in the panel over the Steam profile",
    hotkeysHint: "If Ctrl+Shift+F8 is taken by another app, the app falls back to Ctrl+Alt+F8, then F9. Clicking the tray icon also toggles the window.",
    recentBtn: "👥 Recent",
    recentBtnTitle: "Recent players",
    recentModalTitle: "Recent players",
    recentEmpty: "No recent players yet. Open a profile or play a match.",
    recentLoading: "Loading...",
    viewSourceMatch: "match",
    recentOpenHint: "Open profile in the app"
  }
};

const DEFAULT_TAGS = [
  { name: "Софт", color: "danger" },
  { name: "Токсик", color: "danger" },
  { name: "Твинк", color: "warning" },
  { name: "Хороший игрок", color: "success" }
];

const storage = {
  get(keys, callback) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(keys, (res) => {
        if (chrome.runtime.lastError) {
          chrome.storage.local.get(keys, callback);
        } else {
          callback(res);
        }
      });
    } else if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(keys, callback);
    } else {
      // Fallback for standalone mock/browser testing
      const result = {};
      const keyArr = Array.isArray(keys) ? keys : (typeof keys === 'string' ? [keys] : (keys === null ? Object.keys(localStorage) : Object.keys(keys || {})));
      keyArr.forEach(k => {
        try {
          const item = localStorage.getItem(k);
          if (item !== null) result[k] = JSON.parse(item);
        } catch (e) {
          result[k] = localStorage.getItem(k);
        }
      });
      if (callback) callback(result);
    }
  },
  set(items, callback) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.set(items, () => {
        if (chrome.runtime.lastError) {
          chrome.storage.local.set(items, callback);
        } else if (callback) {
          callback();
        }
      });
    } else if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set(items, callback);
    } else {
      if (items) {
        Object.entries(items).forEach(([k, v]) => {
          localStorage.setItem(k, JSON.stringify(v));
        });
      }
      if (callback) callback();
    }
  },
  remove(keys, callback) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.remove(keys, () => {
        if (chrome.runtime.lastError) {
          chrome.storage.local.remove(keys, callback);
        } else if (callback) {
          callback();
        }
      });
    } else if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.remove(keys, callback);
    } else {
      const keyArr = Array.isArray(keys) ? keys : [keys];
      keyArr.forEach(k => localStorage.removeItem(k));
      if (callback) callback();
    }
  }
};

async function resolveToSteamID64(input) {
  if (!input) return null;
  try {
    return await window.CS2.resolveSteamId(input);
  } catch (e) {
    return null;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  if (window.innerWidth > 420) {
    document.body.classList.add('detached');
  }
  const profileInput = document.getElementById('profileInput');
  const clearInputBtn = document.getElementById('clearInputBtn');
  const errorMsg = document.getElementById('errorMsg');
  const trackerNotice = document.getElementById('trackerNotice');
  const profileViewInfo = document.getElementById('profileViewInfo');
  const pasteClipboardBtn = document.getElementById('pasteClipboardBtn');
  const tabUrlBtn = document.getElementById('tabUrlBtn');
  const cstrackerBtn = document.getElementById('cstrackerBtn');
  const cs2trackerBtn = document.getElementById('cs2trackerBtn');
  const faceitFinderBtn = document.getElementById('faceitFinderBtn');
  const csstatsBtn = document.getElementById('csstatsBtn');
  const playerNote = document.getElementById('playerNote');
  const noteStatus = document.getElementById('noteStatus');
  const deleteNoteBtn = document.getElementById('deleteNoteBtn');
  const tagsContainer = document.getElementById('tagsContainer');
  const exportBtn = document.getElementById('exportBtn');
  const importBtn = document.getElementById('importBtn');
  const importFileInput = document.getElementById('importFileInput');
  const viewAllNotesBtn = document.getElementById('viewAllNotesBtn');
  const allNotesModal = document.getElementById('allNotesModal');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const modalSearchInput = document.getElementById('modalSearchInput');
  const notesListContainer = document.getElementById('notesListContainer');
  const notesTabNotesBtn = document.getElementById('notesTabNotesBtn');
  const notesTabViewedBtn = document.getElementById('notesTabViewedBtn');
  const recentModal = document.getElementById('recentModal');
  const closeRecentModalBtn = document.getElementById('closeRecentModalBtn');
  const recentListContainer = document.getElementById('recentListContainer');
  const recentHeaderBtn = document.getElementById('recentHeaderBtn');

  // Tabs
  const profileTabBtn = document.getElementById('profileTabBtn');
  const liveTabBtn = document.getElementById('liveTabBtn');
  const profileScreen = document.getElementById('profileScreen');
  const liveMatchScreen = document.getElementById('liveMatchScreen');
  const gsiHelperCard = document.getElementById('gsiHelperCard');
  const gsiCopyCmdBtn = document.getElementById('gsiCopyCmdBtn');
  const gsiDownloadCfgBtn = document.getElementById('gsiDownloadCfgBtn');

  // GSI Helper Actions
  if (gsiCopyCmdBtn) {
    let copyTimer = null;
    gsiCopyCmdBtn.addEventListener('click', async () => {
      const cmd = 'node C:\\Users\\Tomahawk\\cs2-profile-checker\\gsi\\server.js';
      const dict = i18n[currentLang] || i18n.ru;
      try {
        await window.CS2.writeClipboard(cmd);
        gsiCopyCmdBtn.textContent = dict.gsiCopyCmdSuccess || 'Скопировано!';
        if (copyTimer) clearTimeout(copyTimer);
        copyTimer = setTimeout(() => {
          gsiCopyCmdBtn.textContent = dict.gsiCopyCmdBtn || '📋 Скопировать команду запуска';
        }, 2000);
      } catch (err) {
        console.error('Failed to copy launch command:', err);
      }
    });
  }

  if (gsiDownloadCfgBtn) {
    gsiDownloadCfgBtn.addEventListener('click', async () => {
      const cfgContent = '"CS2 Profile Checker GSI"\n' +
        '{\n' +
        '  "uri"                  "' + GSI_BASE_URL + '"\n' +
        '  "timeout"              "5.0"\n' +
        '  "buffer"               "0.2"\n' +
        '  "throttle"             "0.5"\n' +
        '  "heartbeat"            "10.0"\n' +
        '  "auth"\n' +
        '  {\n' +
        '    "token"              "CS2_CHECKER_TOKEN"\n' +
        '  }\n' +
        '  "data"\n' +
        '  {\n' +
        '    "provider"           "1"\n' +
        '    "map"                "1"\n' +
        '    "round"              "1"\n' +
        '    "player"             "1"\n' +
        '    "player_id"          "1"\n' +
        '    "player_state"       "1"\n' +
        '    "player_weapons"     "1"\n' +
        '    "player_match_stats" "1"\n' +
        '    "allplayers_id"      "1"\n' +
        '    "allplayers_state"   "1"\n' +
        '    "allplayers_weapons" "1"\n' +
        '    "allplayers_match_stats" "1"\n' +
        '  }\n' +
        '}\n';
      await window.CS2.saveGsiConfig(cfgContent);
    });
  }

  // Live match elements
  const gsiIndicator = document.getElementById('gsiIndicator');
  const gsiStatusText = document.getElementById('gsiStatusText');
  const debugInfo = document.getElementById('debugInfo');
  const matchInfoCard = document.getElementById('matchInfoCard');
  const matchMap = document.getElementById('matchMap');
  const matchScore = document.getElementById('matchScore');
  const teamTList = document.getElementById('teamTList');
  const teamCTList = document.getElementById('teamCTList');

  // Settings elements
  const detachBtn = document.getElementById('detachBtn');
  if (detachBtn) {
    if (window.CS2 && window.CS2.isTauri) {
      detachBtn.title = 'Свернуть в трей (Ctrl+Shift+F8 — показать/скрыть)';
      detachBtn.textContent = '–';
      detachBtn.addEventListener('click', () => {
        window.CS2.hideWindow();
      });
    } else {
      detachBtn.addEventListener('click', () => {
        if (typeof chrome !== 'undefined' && chrome.windows) {
          chrome.windows.create({
            url: chrome.runtime.getURL('popup.html'),
            type: 'popup',
            width: 520, height: 680
          });
          window.close();
        }
      });
    }
  }
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsModal = document.getElementById('settingsModal');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const langSelect = document.getElementById('langSelect');
  const autostartCheckbox = document.getElementById('autostartCheckbox');
  const autostartStatus = document.getElementById('autostartStatus');
  const autoPasteCheckbox = document.getElementById('autoPasteCheckbox');
  const autoUpdateCheckbox = document.getElementById('autoUpdateCheckbox');
  const checkUpdateBtn = document.getElementById('checkUpdateBtn');
  const installUpdateBtn = document.getElementById('installUpdateBtn');
  const updateStatus = document.getElementById('updateStatus');
  const updateDetails = document.getElementById('updateDetails');
  
  const autoOpenCstracker = document.getElementById('autoOpenCstracker');
  const autoOpenCs2tracker = document.getElementById('autoOpenCs2tracker');
  const autoOpenFaceit = document.getElementById('autoOpenFaceit');
  const autoOpenCsstats = document.getElementById('autoOpenCsstats');

  // API Keys inputs
  const faceitApiKeyInput = document.getElementById('faceitApiKeyInput');
  const toggleFaceitKeyBtn = document.getElementById('toggleFaceitKeyBtn');
  const steamApiKeyInput = document.getElementById('steamApiKeyInput');
  const toggleSteamKeyBtn = document.getElementById('toggleSteamKeyBtn');
  const apiKeysStatus = document.getElementById('apiKeysStatus');
  const faceitCheckBtn = document.getElementById('faceitCheckBtn');
  const steamCheckBtn = document.getElementById('steamCheckBtn');
  const faceitKeyStatus = document.getElementById('faceitKeyStatus');
  const steamKeyStatus = document.getElementById('steamKeyStatus');

  // Yandex.Disk cloud sync controls
  const yandexSyncEnabled = document.getElementById('yandexSyncEnabled');
  const yandexTokenInput = document.getElementById('yandexTokenInput');
  const toggleYandexTokenBtn = document.getElementById('toggleYandexTokenBtn');
  const yandexCheckBtn = document.getElementById('yandexCheckBtn');
  const yandexSyncBtn = document.getElementById('yandexSyncBtn');
  const yandexSyncStatus = document.getElementById('yandexSyncStatus');
  const yandexSyncDetails = document.getElementById('yandexSyncDetails');

  const customTagsList = document.getElementById('customTagsList');
  const newTagName = document.getElementById('newTagName');
  const newTagColor = document.getElementById('newTagColor');
  const addTagBtn = document.getElementById('addTagBtn');

  let currentLang = 'ru';
  let autoPasteEnabled = true;
  let autoUpdateEnabled = true;
  let updateBusy = false;
  let pendingUpdate = null;
  let lastUpdateInfo = null;
  let updateCheckTimer = null;
  let autoOpenSettings = { cstracker: false, cs2tracker: false, faceit: false, csstats: false };
  let customTags = [...DEFAULT_TAGS];
  let debounceTimer = null;
  let lastAutoOpenedId = null;
  let lastOverlayTrackerId = null;
  let trackerOpenQueue = Promise.resolve();
  let notesListMode = 'notes';
  let currentProfileIdentifier = null;
  let lastRecordedViewKey = null;
  let lastRecordedViewAt = 0;
  let gsiPollInterval = null;

  // Tab switching
  profileTabBtn.addEventListener('click', () => {
    profileTabBtn.classList.add('active');
    liveTabBtn.classList.remove('active');
    profileScreen.classList.remove('hidden');
    liveMatchScreen.classList.add('hidden');
    stopGsiPolling();
  });

  liveTabBtn.addEventListener('click', () => {
    liveTabBtn.classList.add('active');
    profileTabBtn.classList.remove('active');
    liveMatchScreen.classList.remove('hidden');
    profileScreen.classList.add('hidden');
    startGsiPolling();
  });

  async function processInputAndLoad(inputVal, triggerOpen = false, source = 'input') {
    const resolvedId = await resolveToSteamID64(inputVal);
    if (resolvedId) {
      await recordProfileView(resolvedId, source);
      loadNoteForIdentifier(resolvedId);
      if (triggerOpen) {
        triggerAutoOpen(resolvedId, { source });
      }
    }
    return resolvedId;
  }

  async function applyOverlayProfileUrl(url) {
    if (!url || !url.includes('steamcommunity.com')) return;
    profileTabBtn.click();
    profileInput.value = url;
    errorMsg.classList.add('hidden');
    profileInput.classList.remove('error');
    await processInputAndLoad(url, true, 'overlay');
  }

  async function loadOverlayProfileIfAny() {
    if (!window.CS2 || !window.CS2.getCurrentProfileUrl) return;
    try {
      const url = await window.CS2.getCurrentProfileUrl();
      if (url && url.includes('steamcommunity.com')) {
        await applyOverlayProfileUrl(url);
      }
    } catch (e) {}
  }

  // Migrate notes from legacy localStorage into the Rust store, then load settings
  if (window.CS2 && window.CS2.migrateLegacyNotes) {
    try {
      await window.CS2.migrateLegacyNotes();
    } catch (e) {
      console.error('Legacy notes migration failed:', e);
    }
  }

  storage.get(['language', 'auto_paste', 'auto_open_trackers', 'custom_tags', 'auto_update'], async (res) => {
    if (res.language) currentLang = res.language;
    if (res.auto_paste !== undefined) autoPasteEnabled = res.auto_paste;
    if (res.auto_update !== undefined) autoUpdateEnabled = res.auto_update;
    if (res.auto_open_trackers) autoOpenSettings = { ...autoOpenSettings, ...res.auto_open_trackers };
    // In the desktop app `tags.json` (Rust) is the source of truth so cloud
    // sync changes are not overwritten by a stale localStorage copy.
    let backendTagsLoaded = false;
    if (window.CS2 && window.CS2.isTauri && window.CS2.getCustomTags) {
      try {
        const backendTags = await window.CS2.getCustomTags();
        if (Array.isArray(backendTags)) {
          customTags = backendTags;
          backendTagsLoaded = true;
          storage.set({ custom_tags: customTags });
        }
      } catch (e) {
        console.error('getCustomTags failed:', e);
      }
    }
    if (!backendTagsLoaded && res.custom_tags && Array.isArray(res.custom_tags)) {
      customTags = res.custom_tags;
    }

    langSelect.value = currentLang;
    autoPasteCheckbox.checked = autoPasteEnabled;
    if (autoUpdateCheckbox) autoUpdateCheckbox.checked = autoUpdateEnabled;
    autoOpenCstracker.checked = autoOpenSettings.cstracker;
    autoOpenCs2tracker.checked = autoOpenSettings.cs2tracker;
    autoOpenFaceit.checked = autoOpenSettings.faceit;
    autoOpenCsstats.checked = autoOpenSettings.csstats;

    // Load API Keys from chrome.storage.local
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['faceitApiKey', 'steamApiKey'], (keyRes) => {
        if (faceitApiKeyInput && keyRes.faceitApiKey) faceitApiKeyInput.value = keyRes.faceitApiKey;
        if (steamApiKeyInput && keyRes.steamApiKey) steamApiKeyInput.value = keyRes.steamApiKey;
      });
    } else {
      if (faceitApiKeyInput) faceitApiKeyInput.value = localStorage.getItem('faceitApiKey') || '';
      if (steamApiKeyInput) steamApiKeyInput.value = localStorage.getItem('steamApiKey') || '';
    }

    applyI18n(currentLang);
    renderQuickTags();
    renderCustomTagsSettings();
    await syncCustomTagsToBackend();
    await initAutostartControl();
    await initUpdateControls();
    await refreshCloudConfig();

    if (autoPasteEnabled) {
      try {
        const clipboardText = await window.CS2.readClipboard();
        if (clipboardText) {
          const cleaned = clipboardText.trim();
          if (cleaned.includes('steamcommunity.com') || /^\d{17}$/.test(cleaned) || /^[a-zA-Z0-9_-]{3,}$/.test(cleaned)) {
            profileInput.value = cleaned;
            await processInputAndLoad(cleaned, true);
          }
        }
      } catch (err) {}
    }

    await loadOverlayProfileIfAny();
  });

  function applyI18n(lang) {
    const dict = i18n[lang] || i18n.ru;
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) {
        el.textContent = dict[key];
      }
    });
    if (dict.profilePlaceholder) profileInput.placeholder = dict.profilePlaceholder;
    if (dict.notePlaceholder) playerNote.placeholder = dict.notePlaceholder;
    if (dict.tagNamePlaceholder) newTagName.placeholder = dict.tagNamePlaceholder;
    if (dict.searchPlaceholder) modalSearchInput.placeholder = dict.searchPlaceholder;
    if (dict.recentBtnTitle && recentHeaderBtn) recentHeaderBtn.title = dict.recentBtnTitle;
    if (lastUpdateInfo) renderUpdateDetails(lastUpdateInfo);
  }

  langSelect.addEventListener('change', () => {
    currentLang = langSelect.value;
    storage.set({ language: currentLang }, () => {
      applyI18n(currentLang);
    });
  });

  autoPasteCheckbox.addEventListener('change', () => {
    autoPasteEnabled = autoPasteCheckbox.checked;
    storage.set({ auto_paste: autoPasteEnabled });
  });

  // Autostart (Windows startup) toggle. The OS registry is the source of truth.
  let autostartStatusTimer = null;
  function showAutostartStatus(text, isError) {
    if (!autostartStatus) return;
    autostartStatus.textContent = text || '';
    autostartStatus.style.color = isError ? '#ff6b6b' : '';
    if (autostartStatusTimer) clearTimeout(autostartStatusTimer);
    if (text && !isError) {
      autostartStatusTimer = setTimeout(() => {
        if (autostartStatus) autostartStatus.textContent = '';
      }, 2000);
    }
  }

  async function initAutostartControl() {
    if (!autostartCheckbox) return;
    if (!window.CS2 || !window.CS2.isTauri || !window.CS2.getAutostart) {
      autostartCheckbox.disabled = true;
      return;
    }
    try {
      const enabled = await window.CS2.getAutostart();
      if (enabled === null || enabled === undefined) {
        autostartCheckbox.disabled = true;
        return;
      }
      autostartCheckbox.disabled = false;
      autostartCheckbox.checked = !!enabled;
    } catch (err) {
      console.error('Failed to load autostart state:', err);
      autostartCheckbox.disabled = true;
    }
  }

  if (autostartCheckbox) {
    autostartCheckbox.addEventListener('change', async () => {
      const dict = i18n[currentLang] || i18n.ru;
      const desired = autostartCheckbox.checked;
      autostartCheckbox.disabled = true;
      try {
        const actual = await window.CS2.setAutostart(desired);
        if (actual === null || actual === undefined) {
          autostartCheckbox.checked = !desired;
          return;
        }
        autostartCheckbox.checked = !!actual;
        showAutostartStatus(`✓ ${dict.savedStatus || 'Сохранено'}`, false);
      } catch (err) {
        console.error('Failed to set autostart:', err);
        autostartCheckbox.checked = !desired;
        showAutostartStatus(dict.autostartError || 'Не удалось изменить автозапуск', true);
      } finally {
        autostartCheckbox.disabled = false;
      }
    });
  }

  // App updates (Tauri updater, GitHub Releases latest.json)
  function showUpdateStatus(text, isError) {
    if (!updateStatus) return;
    updateStatus.textContent = text || '';
    updateStatus.style.color = isError ? '#ff6b6b' : '';
  }

  function friendlyUpdateError(raw) {
    const text = String(raw || '');
    const dict = i18n[currentLang] || i18n.ru;
    if (/release JSON|valid release|404|not found/i.test(text)) {
      return dict.updateNoRelease || 'Релиз с обновлениями ещё не опубликован на GitHub';
    }
    return text || dict.updateError;
  }

  function renderUpdateDetails(info) {
    if (!updateDetails || !info) return;
    const dict = i18n[currentLang] || i18n.ru;
    const parts = [];
    if (info.currentVersion) {
      parts.push(`${dict.updateCurrentVersion || 'Текущая версия'}: ${info.currentVersion}`);
    }
    if (info.available && info.version) {
      parts.push(`${dict.updateNewVersion || 'Доступно обновление'}: ${info.version}`);
    }
    let line = parts.join(' · ');
    if (info.available && info.notes) {
      line += (line ? ' — ' : '') + `${dict.updateNotesLabel || 'Что нового'}: ${info.notes}`;
    }
    updateDetails.textContent = line;
    lastUpdateInfo = info;
  }

  function setUpdateButtonsState() {
    if (checkUpdateBtn) checkUpdateBtn.disabled = updateBusy;
    if (installUpdateBtn) {
      const showInstall = !!pendingUpdate && !!pendingUpdate.available && !updateBusy;
      installUpdateBtn.classList.toggle('hidden', !showInstall);
      installUpdateBtn.disabled = updateBusy;
    }
  }

  async function installPendingUpdate() {
    if (updateBusy || !pendingUpdate || !pendingUpdate.available) return;
    if (!window.CS2 || !window.CS2.isTauri || !window.CS2.installUpdate) return;
    const dict = i18n[currentLang] || i18n.ru;
    updateBusy = true;
    setUpdateButtonsState();
    showUpdateStatus(dict.updateInstalling, false);
    try {
      await window.CS2.installUpdate();
      // On Windows the updater exits the process and the installer restarts the app.
      showUpdateStatus(dict.updateInstalling, false);
    } catch (err) {
      updateBusy = false;
      const message = err && err.message ? err.message : String(err || '');
      showUpdateStatus(`${dict.updateInstallError}${message ? ': ' + message : ''}`, true);
      setUpdateButtonsState();
    }
  }

  async function runUpdateCheck(auto) {
    if (updateBusy) return;
    if (!window.CS2 || !window.CS2.isTauri || !window.CS2.checkUpdate) return;
    const dict = i18n[currentLang] || i18n.ru;
    if (!auto) {
      pendingUpdate = null;
      setUpdateButtonsState();
      showUpdateStatus(dict.updateChecking, false);
    }
    try {
      const res = await window.CS2.checkUpdate();
      if (!res) {
        if (!auto) showUpdateStatus(dict.updateError, true);
        return;
      }
      renderUpdateDetails(res);
      if (res.error) {
        pendingUpdate = null;
        setUpdateButtonsState();
        if (!auto) showUpdateStatus(`${dict.updateError}: ${friendlyUpdateError(res.error)}`, true);
        return;
      }
      if (res.available) {
        pendingUpdate = res;
        setUpdateButtonsState();
        if (auto && autoUpdateEnabled) {
          await installPendingUpdate();
        } else {
          showUpdateStatus(`${dict.updateNewVersion || 'Доступно обновление'}: ${res.version}`, false);
        }
      } else {
        pendingUpdate = null;
        setUpdateButtonsState();
        if (!auto) showUpdateStatus(dict.updateUpToDate, false);
        else showUpdateStatus('', false);
      }
    } catch (err) {
      console.error('Update check failed:', err);
      const message = err && err.message ? err.message : String(err || '');
      if (!auto) showUpdateStatus(`${dict.updateError}${message ? ': ' + friendlyUpdateError(message) : ''}`, true);
    }
  }

  async function initUpdateControls() {
    if (!window.CS2 || !window.CS2.isTauri) {
      if (autoUpdateCheckbox) autoUpdateCheckbox.disabled = true;
      if (checkUpdateBtn) checkUpdateBtn.disabled = true;
      return;
    }
    if (window.CS2.getAppVersion) {
      try {
        const version = await window.CS2.getAppVersion();
        if (version && updateDetails) {
          const dict = i18n[currentLang] || i18n.ru;
          updateDetails.textContent = `${dict.updateCurrentVersion}: ${version}`;
        }
      } catch (err) {}
    }
    if (window.CS2.onUpdateProgress) {
      window.CS2.onUpdateProgress((progress) => {
        if (!progress) return;
        const dict = i18n[currentLang] || i18n.ru;
        if (progress.stage === 'downloading') {
          if (progress.total) {
            const percent = Math.max(0, Math.min(100, Math.round((progress.downloaded / progress.total) * 100)));
            showUpdateStatus(`${dict.updateDownloading}: ${percent}%`, false);
          } else {
            showUpdateStatus(dict.updateDownloading, false);
          }
        } else if (progress.stage === 'installing') {
          showUpdateStatus(dict.updateInstalling, false);
        }
      });
    }
    if (checkUpdateBtn) {
      checkUpdateBtn.addEventListener('click', () => runUpdateCheck(false));
    }
    if (installUpdateBtn) {
      installUpdateBtn.addEventListener('click', () => installPendingUpdate());
    }
    if (autoUpdateCheckbox) {
      autoUpdateCheckbox.addEventListener('change', () => {
        autoUpdateEnabled = autoUpdateCheckbox.checked;
        storage.set({ auto_update: autoUpdateEnabled });
      });
    }
    setUpdateButtonsState();
    // Auto-check shortly after startup, then every 6 hours.
    if (updateCheckTimer) clearInterval(updateCheckTimer);
    setTimeout(() => {
      if (autoUpdateEnabled) runUpdateCheck(true);
    }, 4000);
    updateCheckTimer = setInterval(() => {
      if (autoUpdateEnabled) runUpdateCheck(true);
    }, 6 * 60 * 60 * 1000);
  }

  function saveAutoOpenSettings() {
    autoOpenSettings = {
      cstracker: autoOpenCstracker.checked,
      cs2tracker: autoOpenCs2tracker.checked,
      faceit: autoOpenFaceit.checked,
      csstats: autoOpenCsstats.checked
    };
    storage.set({ auto_open_trackers: autoOpenSettings });
  }

  autoOpenCstracker.addEventListener('change', saveAutoOpenSettings);
  autoOpenCs2tracker.addEventListener('change', saveAutoOpenSettings);
  autoOpenFaceit.addEventListener('change', saveAutoOpenSettings);
  autoOpenCsstats.addEventListener('change', saveAutoOpenSettings);

  // API Keys password visibility toggle and auto-save
  let apiKeyStatusTimer = null;
  function showApiKeySavedIndicator() {
    if (!apiKeysStatus) return;
    const dict = i18n[currentLang] || i18n.ru;
    apiKeysStatus.textContent = `✓ ${dict.apiKeySaved || 'Сохранено'}`;
    if (apiKeyStatusTimer) clearTimeout(apiKeyStatusTimer);
    apiKeyStatusTimer = setTimeout(() => {
      if (apiKeysStatus) apiKeysStatus.textContent = '';
    }, 2000);
  }

  function saveApiKey(keyName, value) {
    const trimmed = value.trim();
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ [keyName]: trimmed }, () => {
        showApiKeySavedIndicator();
      });
    } else {
      localStorage.setItem(keyName, trimmed);
      showApiKeySavedIndicator();
    }
  }

  if (faceitApiKeyInput) {
    faceitApiKeyInput.addEventListener('change', () => {
      saveApiKey('faceitApiKey', faceitApiKeyInput.value);
    });
    faceitApiKeyInput.addEventListener('blur', () => {
      saveApiKey('faceitApiKey', faceitApiKeyInput.value);
    });
  }

  if (toggleFaceitKeyBtn && faceitApiKeyInput) {
    toggleFaceitKeyBtn.addEventListener('click', () => {
      if (faceitApiKeyInput.type === 'password') {
        faceitApiKeyInput.type = 'text';
        toggleFaceitKeyBtn.textContent = '🔒';
      } else {
        faceitApiKeyInput.type = 'password';
        toggleFaceitKeyBtn.textContent = '👁️';
      }
    });
  }

  if (steamApiKeyInput) {
    steamApiKeyInput.addEventListener('change', () => {
      saveApiKey('steamApiKey', steamApiKeyInput.value);
    });
    steamApiKeyInput.addEventListener('blur', () => {
      saveApiKey('steamApiKey', steamApiKeyInput.value);
    });
  }

  if (toggleSteamKeyBtn && steamApiKeyInput) {
    toggleSteamKeyBtn.addEventListener('click', () => {
      if (steamApiKeyInput.type === 'password') {
        steamApiKeyInput.type = 'text';
        toggleSteamKeyBtn.textContent = '🔒';
      } else {
        steamApiKeyInput.type = 'password';
        toggleSteamKeyBtn.textContent = '👁️';
      }
    });
  }

  async function checkApiKey(kind, inputEl, buttonEl, statusEl) {
    if (!inputEl || !buttonEl || !statusEl) return;
    const dict = i18n[currentLang] || i18n.ru;
    statusEl.style.color = '';
    const key = (inputEl.value || '').trim();
    if (!key) {
      statusEl.textContent = dict.keyEmpty || 'Сначала вставьте ключ';
      statusEl.style.color = '#ff6b6b';
      return;
    }
    if (!window.CS2 || !window.CS2.checkApiKey) {
      statusEl.textContent = dict.keyCheckFailed || 'Проверка недоступна';
      statusEl.style.color = '#ff6b6b';
      return;
    }
    buttonEl.disabled = true;
    statusEl.textContent = dict.keyChecking || 'Проверка...';
    try {
      const res = await window.CS2.checkApiKey(kind, key);
      if (res && res.ok) {
        statusEl.textContent = `✓ ${res.message || dict.keyValid || 'Ключ работает'}`;
        statusEl.style.color = '#4cd137';
      } else {
        const detail = res && res.message ? ` (${res.message})` : '';
        statusEl.textContent = `${dict.keyInvalid || 'Ключ не принят'}${detail}`;
        statusEl.style.color = '#ff6b6b';
      }
    } catch (err) {
      console.error('checkApiKey failed:', err);
      statusEl.textContent = `${dict.keyCheckFailed || 'Проверка недоступна'}${err ? ` (${err})` : ''}`;
      statusEl.style.color = '#ff6b6b';
    } finally {
      buttonEl.disabled = false;
    }
  }

  if (faceitCheckBtn) {
    faceitCheckBtn.addEventListener('click', () => {
      checkApiKey('faceit', faceitApiKeyInput, faceitCheckBtn, faceitKeyStatus);
    });
  }
  if (steamCheckBtn) {
    steamCheckBtn.addEventListener('click', () => {
      checkApiKey('steam', steamApiKeyInput, steamCheckBtn, steamKeyStatus);
    });
  }
  if (settingsModal) {
    settingsModal.querySelectorAll('.api-key-link-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const url = btn.getAttribute('data-url');
        if (url && window.CS2 && window.CS2.openExternal) {
          window.CS2.openExternal(url);
        }
      });
    });
  }

  function cloudErrorText(code) {
    const dict = i18n[currentLang] || i18n.ru;
    const map = {
      no_token: dict.cloudErrorNoToken,
      invalid_token: dict.cloudErrorInvalidToken,
      forbidden: dict.cloudErrorForbidden,
      network: dict.cloudErrorNetwork,
      invalid_remote_json: dict.cloudErrorInvalidRemote
    };
    if (map[code]) return map[code];
    if (code && String(code).startsWith('http_')) {
      return `${dict.cloudErrorGeneric} (HTTP ${String(code).slice(5)})`;
    }
    return dict.cloudErrorGeneric;
  }

  function showCloudStatus(text, isError) {
    if (!yandexSyncStatus) return;
    yandexSyncStatus.textContent = text || '';
    yandexSyncStatus.style.color = isError ? '#ff6b6b' : (text && text.startsWith('✓') ? '#4cd137' : '');
  }

  function renderCloudDetails(cfg) {
    if (!yandexSyncDetails) return;
    if (!cfg) {
      yandexSyncDetails.textContent = '';
      return;
    }
    const dict = i18n[currentLang] || i18n.ru;
    const parts = [];
    if (cfg.lastSyncAt) {
      const when = formatViewDate(cfg.lastSyncAt);
      parts.push(`${dict.cloudLastSync}${when}`);
    } else {
      parts.push(dict.cloudNeverSynced);
    }
    if (cfg.lastStatus === 'error' && cfg.lastError) {
      parts.push(`${dict.cloudSyncFailed}: ${cloudErrorText(cfg.lastError)}`);
    }
    yandexSyncDetails.textContent = parts.join(' · ');
  }

  async function refreshCloudConfig() {
    if (!window.CS2 || !window.CS2.cloudGetConfig) return null;
    try {
      const cfg = await window.CS2.cloudGetConfig();
      if (!cfg) return null;
      if (yandexSyncEnabled) yandexSyncEnabled.checked = !!cfg.enabled;
      if (yandexTokenInput && document.activeElement !== yandexTokenInput) {
        yandexTokenInput.value = cfg.token || '';
      }
      renderCloudDetails(cfg);
      if (cfg.lastStatus === 'error' && cfg.lastError) {
        const dict = i18n[currentLang] || i18n.ru;
        showCloudStatus(`${dict.cloudSyncFailed}: ${cloudErrorText(cfg.lastError)}`, true);
      }
      return cfg;
    } catch (err) {
      console.error('cloudGetConfig failed:', err);
      return null;
    }
  }

  async function saveCloudConfig(enabled, token) {
    if (!window.CS2 || !window.CS2.cloudSetConfig) return null;
    try {
      return await window.CS2.cloudSetConfig(enabled, token);
    } catch (err) {
      console.error('cloudSetConfig failed:', err);
      throw err;
    }
  }

  async function refreshCustomTagsFromBackend() {
    if (!window.CS2 || !window.CS2.isTauri || !window.CS2.getCustomTags) return;
    try {
      const backendTags = await window.CS2.getCustomTags();
      if (Array.isArray(backendTags)) {
        customTags = backendTags;
        storage.set({ custom_tags: customTags });
        renderQuickTags();
        renderCustomTagsSettings();
      }
    } catch (err) {
      console.error('refreshCustomTagsFromBackend failed:', err);
    }
  }

  async function checkYandexToken() {
    const dict = i18n[currentLang] || i18n.ru;
    const token = (yandexTokenInput.value || '').trim();
    if (!token) {
      showCloudStatus(dict.cloudTokenEmpty, true);
      return;
    }
    if (!window.CS2 || !window.CS2.cloudCheckToken) {
      showCloudStatus(dict.cloudCheckFailed, true);
      return;
    }
    yandexCheckBtn.disabled = true;
    showCloudStatus(dict.cloudCheckingToken, false);
    try {
      await saveCloudConfig(!!(yandexSyncEnabled && yandexSyncEnabled.checked), token);
      const res = await window.CS2.cloudCheckToken(token);
      if (res && res.ok) {
        showCloudStatus(`✓ ${res.message || dict.cloudTokenValid}`, false);
        const cfg = await window.CS2.cloudGetConfig();
        renderCloudDetails(cfg);
      } else {
        const detail = res && res.message && res.message !== res.code ? ` (${res.message})` : '';
        showCloudStatus(`${cloudErrorText(res && res.code)}${detail}`, true);
      }
    } catch (err) {
      showCloudStatus(`${dict.cloudCheckFailed}${err ? ` (${err})` : ''}`, true);
    } finally {
      yandexCheckBtn.disabled = false;
    }
  }

  async function syncYandexNow(autoEnable = true) {
    const dict = i18n[currentLang] || i18n.ru;
    const token = (yandexTokenInput.value || '').trim();
    if (!token) {
      showCloudStatus(dict.cloudTokenEmpty, true);
      return;
    }
    if (!window.CS2 || !window.CS2.cloudSyncNow) {
      showCloudStatus(dict.cloudCheckFailed, true);
      return;
    }
    yandexSyncBtn.disabled = true;
    yandexCheckBtn.disabled = true;
    showCloudStatus(dict.cloudSyncing, false);
    try {
      await saveCloudConfig(!!(yandexSyncEnabled && yandexSyncEnabled.checked), token);
      const res = await window.CS2.cloudSyncNow();
      if (res && res.ok) {
        if (autoEnable && yandexSyncEnabled && !yandexSyncEnabled.checked) {
          yandexSyncEnabled.checked = true;
          await saveCloudConfig(true, token);
        }
        const counts = currentLang === 'en'
          ? `Notes: ${res.notesCount}, tags: ${res.tagsCount}`
          : `Заметок: ${res.notesCount}, тегов: ${res.tagsCount}`;
        showCloudStatus(`✓ ${dict.cloudSynced} · ${counts}`, false);
        const cfg = await window.CS2.cloudGetConfig();
        renderCloudDetails(cfg);
        await refreshCustomTagsFromBackend();
        if (currentProfileIdentifier) loadNoteForIdentifier(currentProfileIdentifier);
      } else {
        const detail = res && res.message && res.message !== res.code ? ` (${res.message})` : '';
        showCloudStatus(`${cloudErrorText(res && res.code)}${detail}`, true);
        const cfg = await window.CS2.cloudGetConfig();
        if (cfg) renderCloudDetails(cfg);
      }
    } catch (err) {
      showCloudStatus(`${dict.cloudSyncFailed}${err ? ` (${err})` : ''}`, true);
    } finally {
      yandexSyncBtn.disabled = false;
      yandexCheckBtn.disabled = false;
    }
  }

  async function saveYandexTokenField() {
    if (!yandexTokenInput) return;
    const token = (yandexTokenInput.value || '').trim();
    try {
      if (!token && yandexSyncEnabled) yandexSyncEnabled.checked = false;
      await saveCloudConfig(!!(yandexSyncEnabled && yandexSyncEnabled.checked), token);
    } catch (err) {
      console.error('Saving Yandex token failed:', err);
    }
  }

  if (yandexSyncEnabled) {
    yandexSyncEnabled.addEventListener('change', async () => {
      const dict = i18n[currentLang] || i18n.ru;
      const token = (yandexTokenInput.value || '').trim();
      if (yandexSyncEnabled.checked && !token) {
        yandexSyncEnabled.checked = false;
        showCloudStatus(dict.cloudTokenEmpty, true);
        return;
      }
      try {
        await saveCloudConfig(yandexSyncEnabled.checked, token);
        if (yandexSyncEnabled.checked) {
          await syncYandexNow(false);
        } else {
          showCloudStatus(dict.cloudAutoOff, false);
        }
      } catch (err) {
        showCloudStatus(`${dict.cloudSyncFailed}${err ? ` (${err})` : ''}`, true);
      }
    });
  }

  if (yandexTokenInput) {
    yandexTokenInput.addEventListener('change', saveYandexTokenField);
    yandexTokenInput.addEventListener('blur', saveYandexTokenField);
  }

  if (toggleYandexTokenBtn && yandexTokenInput) {
    toggleYandexTokenBtn.addEventListener('click', () => {
      if (yandexTokenInput.type === 'password') {
        yandexTokenInput.type = 'text';
        toggleYandexTokenBtn.textContent = '🔒';
      } else {
        yandexTokenInput.type = 'password';
        toggleYandexTokenBtn.textContent = '👁️';
      }
    });
  }

  if (yandexCheckBtn) {
    yandexCheckBtn.addEventListener('click', () => {
      checkYandexToken();
    });
  }
  if (yandexSyncBtn) {
    yandexSyncBtn.addEventListener('click', () => {
      syncYandexNow(true);
    });
  }

  settingsBtn.addEventListener('click', () => {
    settingsModal.classList.remove('hidden');
    initAutostartControl();
    refreshCloudConfig();
    refreshCustomTagsFromBackend();
  });
  closeSettingsBtn.addEventListener('click', () => settingsModal.classList.add('hidden'));
  settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) settingsModal.classList.add('hidden');
  });

  function formatViewDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString(currentLang === 'en' ? 'en-GB' : 'ru-RU');
  }

  function viewSourceLabel(source) {
    const dict = i18n[currentLang] || i18n.ru;
    if (source === 'match') return dict.viewSourceMatch || 'матч';
    if (source === 'overlay') return dict.viewSourceOverlay || 'оверлей Steam';
    if (source === 'input') return dict.viewSourceInput || 'ввод ID';
    return source || '';
  }

  function getEntryViews(entry) {
    if (!entry || typeof entry !== 'object') return [];
    return Array.isArray(entry.views) ? entry.views.filter(v => v && typeof v === 'object') : [];
  }

  function getEntryViewCount(entry) {
    if (!entry || typeof entry !== 'object') return 0;
    const count = Number(entry.viewCount);
    if (Number.isFinite(count) && count > 0) return count;
    return getEntryViews(entry).length;
  }

  function renderProfileViewInfo(entry) {
    if (!profileViewInfo) return;
    profileViewInfo.innerHTML = '';
    const views = getEntryViews(entry);
    const count = getEntryViewCount(entry);
    const lastAt = (entry && typeof entry === 'object' && entry.lastViewedAt) ||
      (views.length ? views[views.length - 1].at : '');
    if (!entry || !count || !lastAt) {
      profileViewInfo.classList.add('hidden');
      return;
    }
    const dict = i18n[currentLang] || i18n.ru;
    const badge = document.createElement('span');
    badge.className = 'pi-badge pi-badge--viewed';
    let text = `👁 ${dict.viewedBadge || 'Просмотрен'}: ${formatViewDate(lastAt)}`;
    if (count > 1) text += currentLang === 'en' ? ` (${count}×)` : ` (${count} раз)`;
    badge.textContent = text;
    if (views.length) {
      const lines = views.map(v => `${formatViewDate(v.at)} — ${viewSourceLabel(v.source)}`);
      badge.title = `${dict.viewHistoryTitle || 'История просмотров:'}\n${lines.join('\n')}`;
    }
    profileViewInfo.appendChild(badge);
    profileViewInfo.classList.remove('hidden');
  }

  function clearProfileViewInfo() {
    if (!profileViewInfo) return;
    profileViewInfo.innerHTML = '';
    profileViewInfo.classList.add('hidden');
  }

  async function recordProfileView(identifier, source) {
    if (!identifier || !/^\d{17}$/.test(identifier)) return null;
    if (!window.CS2 || !window.CS2.notesRecordView) return null;
    const now = Date.now();
    if (lastRecordedViewKey === identifier && now - lastRecordedViewAt < 3000) return null;
    lastRecordedViewKey = identifier;
    lastRecordedViewAt = now;
    try {
      const updated = await window.CS2.notesRecordView(identifier, source);
      if (updated && currentProfileIdentifier === identifier) {
        renderProfileViewInfo(updated);
      }
      return updated;
    } catch (e) {
      console.error('notesRecordView failed:', e);
      return null;
    }
  }

  let trackerNoticeTimer = null;
  function hideTrackerNotice() {
    if (trackerNotice) trackerNotice.classList.add('hidden');
    if (trackerNoticeTimer) {
      clearTimeout(trackerNoticeTimer);
      trackerNoticeTimer = null;
    }
  }

  function showTrackerNotice(text) {
    if (!trackerNotice || !text) return;
    trackerNotice.textContent = text;
    trackerNotice.classList.remove('hidden');
    if (trackerNoticeTimer) clearTimeout(trackerNoticeTimer);
    trackerNoticeTimer = setTimeout(() => {
      if (trackerNotice) trackerNotice.classList.add('hidden');
    }, 8000);
  }

  function getEnabledTrackerUrls(identifier) {
    const urls = [];
    if (autoOpenSettings.cstracker) urls.push(`https://cstracker.gg/players/${identifier}`);
    if (autoOpenSettings.cs2tracker) urls.push(`https://cs2tracker.gg/stats/${identifier}`);
    if (autoOpenSettings.faceit) urls.push(`https://faceitfinder.com/profile/${identifier}`);
    if (autoOpenSettings.csstats) urls.push(`https://csstats.gg/player/${identifier}`);
    return urls;
  }

  function openTrackerUrlsInOverlay(urls) {
    if (!urls.length) return Promise.resolve();
    trackerOpenQueue = trackerOpenQueue
      .catch(() => {})
      .then(async () => {
        try {
          let result;
          if (window.CS2 && window.CS2.openTrackers) {
            result = await window.CS2.openTrackers(urls);
          } else if (window.CS2 && window.CS2.openTracker) {
            for (const url of urls) {
              await window.CS2.openTracker(url);
            }
            result = { opened: urls.length, skipped: 0, failed: 0 };
          }
          if (result && result.failed > 0) {
            const dict = i18n[currentLang] || i18n.ru;
            const allFailed = result.opened === 0 && result.skipped === 0;
            showTrackerNotice(allFailed
              ? (dict.overlayUnavailable || 'Steam Overlay недоступен — трекеры не открыты.')
              : (dict.trackerOpenPartial || 'Не удалось открыть часть вкладок в Steam Overlay.'));
          } else if (result !== null && result !== undefined) {
            hideTrackerNotice();
          }
        } catch (err) {
          console.error('openTrackers failed:', err);
          const dict = i18n[currentLang] || i18n.ru;
          showTrackerNotice(dict.overlayUnavailable || 'Steam Overlay недоступен — трекеры не открыты.');
        }
      });
    return trackerOpenQueue;
  }

  function triggerAutoOpen(identifier, options = {}) {
    if (!identifier) return;
    const fromOverlay = options.source === 'overlay';
    if (fromOverlay) {
      if (identifier === lastOverlayTrackerId) return;
      lastOverlayTrackerId = identifier;
      lastAutoOpenedId = identifier;
    } else {
      if (identifier === lastAutoOpenedId) return;
      lastAutoOpenedId = identifier;
    }
    const urls = getEnabledTrackerUrls(identifier);
    if (!urls.length) {
      if (fromOverlay) hideTrackerNotice();
      return;
    }
    openTrackerUrlsInOverlay(urls);
  }

  async function syncCustomTagsToBackend() {
    if (!window.CS2 || !window.CS2.setCustomTags) return;
    try {
      await window.CS2.setCustomTags(customTags);
    } catch (e) {
      console.error('setCustomTags failed:', e);
    }
  }

  function renderQuickTags() {
    tagsContainer.innerHTML = '';
    customTags.forEach(tag => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tag-btn';
      btn.setAttribute('data-color', tag.color);
      btn.setAttribute('data-tag', tag.name);
      btn.textContent = tag.name;
      btn.addEventListener('click', () => {
        const current = playerNote.value.trim();
        playerNote.value = current ? `${current}, ${tag.name}` : tag.name;
        playerNote.dispatchEvent(new Event('input'));
      });
      tagsContainer.appendChild(btn);
    });
  }

  function renderCustomTagsSettings() {
    customTagsList.innerHTML = '';
    customTags.forEach((tag, index) => {
      const item = document.createElement('div');
      item.className = 'custom-tag-item';

      const badge = document.createElement('span');
      badge.className = 'tag-badge';
      badge.setAttribute('data-color', tag.color || '');
      badge.textContent = tag.name;

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'delete-tag-btn';
      deleteBtn.setAttribute('data-index', String(index));
      deleteBtn.textContent = '✕';

      item.appendChild(badge);
      item.appendChild(deleteBtn);
      customTagsList.appendChild(item);
    });

    document.querySelectorAll('.delete-tag-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-index'), 10);
        customTags.splice(idx, 1);
        storage.set({ custom_tags: customTags }, () => {
          renderQuickTags();
          renderCustomTagsSettings();
          syncCustomTagsToBackend();
        });
      });
    });
  }

  addTagBtn.addEventListener('click', () => {
    const name = newTagName.value.trim();
    const color = newTagColor.value;
    const dict = i18n[currentLang] || i18n.ru;

    if (!name) {
      alert(dict.tagNameRequired || 'Tag name is required.');
      return;
    }

    customTags.push({ name, color });
    newTagName.value = '';
    storage.set({ custom_tags: customTags }, () => {
      renderQuickTags();
      renderCustomTagsSettings();
      syncCustomTagsToBackend();
    });
  });

  async function loadNoteForIdentifier(identifier) {
    currentProfileIdentifier = identifier || null;
    if (!identifier) {
      playerNote.value = '';
      noteStatus.textContent = '';
      // Clear profile-tab player-info badges
      const piBadgesProfile = document.getElementById('profilePiBadges');
      if (piBadgesProfile) piBadgesProfile.innerHTML = '';
      clearProfileViewInfo();
      return;
    }
    let result = {};
    try {
      result = await window.CS2.notesGet(identifier);
    } catch (e) {
      console.error('notesGet failed:', e);
    }
    {
      const val = result && result[identifier];
      let currentText = '';
      let currentLastName = '';
      let history = [];

      if (typeof val === 'string') {
        currentText = val;
      } else if (val && typeof val === 'object') {
        currentText = val.text || '';
        currentLastName = val.lastName || '';
        history = Array.isArray(val.namesHistory) ? val.namesHistory : [];
      }
      renderProfileViewInfo(val);

      playerNote.value = currentText;
      if (currentText.trim()) {
        playerNote.classList.add('expanded');
      } else {
        playerNote.classList.remove('expanded');
      }

      // Fetch and render player-info badges in Profile tab
      let profileInfo = null;
      if (/^\d{17}$/.test(identifier)) {
        const piBadgesProfile = document.getElementById('profilePiBadges');
        if (piBadgesProfile) {
          piBadgesProfile.innerHTML = '<span class="pi-badge pi-badge--muted">⏳ Загрузка...</span>';
          profileInfo = await fetchPlayerInfoBadges(identifier, piBadgesProfile);
        }
      }

      if (!currentLastName && /^\d{17}$/.test(identifier)) {
        try {
          let fetchedName = '';
          if (profileInfo && profileInfo.nickname) {
            fetchedName = sanitizeNickname(profileInfo.nickname);
          }
          if (!fetchedName) {
            fetchedName = await fetchSteamNickname(identifier);
          }
          if (fetchedName) {
            if (!history.includes(fetchedName)) history.push(fetchedName);
            const baseObj = (val && typeof val === 'object') ? { ...val } : {};
            const updatedObj = {
              ...baseObj,
              text: currentText,
              lastName: fetchedName,
              namesHistory: history,
              updatedAt: new Date().toISOString()
            };
            await window.CS2.notesSet(identifier, updatedObj);
          }
        } catch (e) {
          console.error('Error fetching steam name:', e);
        }
      }
    }
  }

  clearInputBtn.addEventListener('click', () => {
    profileInput.value = '';
    errorMsg.classList.add('hidden');
    profileInput.classList.remove('error');
    playerNote.value = '';
    noteStatus.textContent = '';
    lastAutoOpenedId = null;
    currentProfileIdentifier = null;
    lastRecordedViewKey = null;
    lastRecordedViewAt = 0;
    clearProfileViewInfo();
    hideTrackerNotice();
    profileInput.focus();
  });

  pasteClipboardBtn.addEventListener('click', async () => {
    const dict = i18n[currentLang] || i18n.ru;
    try {
      const text = await window.CS2.readClipboard();
      if (text) {
        const cleaned = text.trim();
        profileInput.value = cleaned;
        errorMsg.classList.add('hidden');
        profileInput.classList.remove('error');
        await processInputAndLoad(cleaned, true);
      } else {
        alert(dict.clipboardEmpty);
      }
    } catch (err) {
      alert(dict.clipboardError);
    }
  });

  if (window.CS2 && window.CS2.isTauri) {
    tabUrlBtn.title = 'Взять профиль из оверлея Steam';
  }

  tabUrlBtn.addEventListener('click', async () => {
    const dict = i18n[currentLang] || i18n.ru;
    const url = await window.CS2.getCurrentProfileUrl();
    if (url && url.includes('steamcommunity.com')) {
      profileInput.value = url;
      errorMsg.classList.add('hidden');
      profileInput.classList.remove('error');
      await processInputAndLoad(url, true, 'overlay');
    } else {
      alert(dict.notSteamTab);
    }
  });

  async function handleRedirect(urlBuilder) {
    const rawValue = profileInput.value;
    const identifier = await resolveToSteamID64(rawValue);

    if (!identifier) {
      errorMsg.classList.add('hidden');
      profileInput.classList.add('error');
      return;
    }

    errorMsg.classList.add('hidden');
    profileInput.classList.remove('error');

    const targetUrl = urlBuilder(identifier);
    await window.CS2.openTracker(targetUrl);
  }

  cstrackerBtn.addEventListener('click', async () => {
    await handleRedirect(id => `https://cstracker.gg/players/${id}`);
  });

  cs2trackerBtn.addEventListener('click', async () => {
    await handleRedirect(id => `https://cs2tracker.gg/stats/${id}`);
  });

  faceitFinderBtn.addEventListener('click', async () => {
    await handleRedirect(id => `https://faceitfinder.com/profile/${id}`);
  });

  csstatsBtn.addEventListener('click', async () => {
    await handleRedirect(id => `https://csstats.gg/player/${id}`);
  });

  function recentInitials(name) {
    const chars = Array.from((name || '?').trim()).filter(Boolean);
    if (!chars.length) return '?';
    return chars.slice(0, 2).join('').toUpperCase();
  }

  async function renderRecentPlayers() {
    if (!recentListContainer || !recentModal) return;
    const dict = i18n[currentLang] || i18n.ru;
    recentListContainer.innerHTML = '';
    const loading = document.createElement('div');
    loading.className = 'recent-empty';
    loading.textContent = dict.recentLoading || 'Загрузка...';
    recentListContainer.appendChild(loading);

    let items = [];
    if (window.CS2 && window.CS2.recentPlayersGet) {
      try {
        const res = await window.CS2.recentPlayersGet();
        if (Array.isArray(res)) items = res;
      } catch (err) {
        console.error('recentPlayersGet failed:', err);
      }
    }

    recentListContainer.innerHTML = '';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'recent-empty';
      empty.textContent = dict.recentEmpty || 'Недавних игроков пока нет.';
      recentListContainer.appendChild(empty);
      return;
    }

    items.forEach(item => {
      const sid = String(item.steamid || '');
      if (!/^\d{17}$/.test(sid)) return;
      const displayName = String(item.name || '').trim() || sid;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'recent-card';
      card.title = dict.recentOpenHint || 'Открыть профиль в приложении';

      const avatar = document.createElement('div');
      avatar.className = 'recent-avatar';
      avatar.textContent = recentInitials(displayName);

      const main = document.createElement('div');
      main.className = 'recent-main';

      const nameEl = document.createElement('div');
      nameEl.className = 'recent-name';
      nameEl.textContent = displayName;
      main.appendChild(nameEl);

      const metaParts = [];
      if (item.lastSeenAt) metaParts.push(formatViewDate(item.lastSeenAt));
      if (item.source) metaParts.push(viewSourceLabel(item.source));
      if (item.mode) metaParts.push(String(item.mode));
      if (item.map) metaParts.push(String(item.map).replace(/^(de_|cs_|ar_|fy_)/i, '').toUpperCase());
      const metaEl = document.createElement('div');
      metaEl.className = 'recent-meta';
      metaEl.textContent = metaParts.join(' · ');
      main.appendChild(metaEl);

      const noteText = item.note ? String(item.note).trim() : '';
      if (noteText) {
        const noteEl = document.createElement('div');
        noteEl.className = 'recent-note';
        noteEl.textContent = noteText;
        main.appendChild(noteEl);
      }

      card.appendChild(avatar);
      card.appendChild(main);
      card.addEventListener('click', async () => {
        recentModal.classList.add('hidden');
        profileTabBtn.click();
        const url = `https://steamcommunity.com/profiles/${sid}`;
        profileInput.value = url;
        errorMsg.classList.add('hidden');
        profileInput.classList.remove('error');
        await processInputAndLoad(url, false, 'input');
      });
      recentListContainer.appendChild(card);
    });
  }

  function openRecentModal() {
    if (!recentModal) return;
    recentModal.classList.remove('hidden');
    renderRecentPlayers();
  }

  const recentSteamBtn = document.getElementById('recentSteamBtn');
  if (recentSteamBtn) recentSteamBtn.addEventListener('click', openRecentModal);
  if (recentHeaderBtn) recentHeaderBtn.addEventListener('click', openRecentModal);
  if (closeRecentModalBtn) {
    closeRecentModalBtn.addEventListener('click', () => recentModal.classList.add('hidden'));
  }
  if (recentModal) {
    recentModal.addEventListener('click', (e) => {
      if (e.target === recentModal) recentModal.classList.add('hidden');
    });
  }

  profileInput.addEventListener('input', async () => {
    if (errorMsg && !errorMsg.classList.contains('hidden')) {
      errorMsg.classList.add('hidden');
      profileInput.classList.remove('error');
    }
    const val = profileInput.value;
    const identifier = await resolveToSteamID64(val);
    if (identifier && /^\d{17}$/.test(identifier)) {
      await recordProfileView(identifier, 'input');
    }
    loadNoteForIdentifier(identifier);
    
    if (identifier && (/^\d{17}$/.test(identifier) || val.includes('steamcommunity.com'))) {
      triggerAutoOpen(identifier);
    }
  });

  playerNote.addEventListener('focus', () => {
    playerNote.classList.add('expanded');
  });

  playerNote.addEventListener('blur', () => {
    if (!playerNote.value.trim()) {
      playerNote.classList.remove('expanded');
    }
  });

  playerNote.addEventListener('input', async () => {
    if (playerNote.value.trim()) {
      playerNote.classList.add('expanded');
    }
    const dict = i18n[currentLang] || i18n.ru;
    const identifier = await resolveToSteamID64(profileInput.value);
    if (!identifier) {
      noteStatus.textContent = dict.enterIdStatus;
      return;
    }

    const noteText = playerNote.value;
    noteStatus.textContent = dict.savingStatus;

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      let res = {};
      try {
        res = await window.CS2.notesGet(identifier);
      } catch (e) {
        console.error('notesGet failed:', e);
      }
      {
        const oldVal = res && res[identifier];
        let history = [];
        let lastN = '';

        if (typeof oldVal === 'object' && oldVal !== null) {
          history = Array.isArray(oldVal.namesHistory) ? [...oldVal.namesHistory] : (oldVal.name ? [oldVal.name] : []);
          lastN = oldVal.lastName || '';
        }

        if (!lastN) {
          lastN = await fetchSteamNickname(identifier);
        }

        if (lastN && !history.includes(lastN)) {
          history.push(lastN);
        }

        const baseObj = (oldVal && typeof oldVal === 'object') ? { ...oldVal } : {};
        const noteObj = {
          ...baseObj,
          text: noteText,
          lastName: lastN,
          namesHistory: history,
          updatedAt: new Date().toISOString()
        };

        try {
          await window.CS2.notesSet(identifier, noteObj);
          noteStatus.textContent = dict.savedStatus;
          setTimeout(() => {
            if (noteStatus.textContent === dict.savedStatus) noteStatus.textContent = '';
          }, 2000);
        } catch (e) {
          console.error('Saving note failed:', e);
        }
      }
    }, 500);
  });

  deleteNoteBtn.addEventListener('click', async () => {
    const dict = i18n[currentLang] || i18n.ru;
    const identifier = await resolveToSteamID64(profileInput.value);
    playerNote.classList.remove('expanded');
    if (!identifier) {
      playerNote.value = '';
      noteStatus.textContent = '';
      return;
    }

    try {
      let existing = {};
      try {
        existing = await window.CS2.notesGet(identifier);
      } catch (e) {
        console.error('notesGet failed:', e);
      }
      const entry = existing && existing[identifier];
      const hasViews = entry && typeof entry === 'object' &&
        (getEntryViewCount(entry) > 0 || getEntryViews(entry).length > 0);
      if (hasViews) {
        const updated = { ...entry, text: '', updatedAt: new Date().toISOString() };
        await window.CS2.notesSet(identifier, updated);
        if (currentProfileIdentifier === identifier) renderProfileViewInfo(updated);
      } else {
        await window.CS2.notesRemove(identifier);
      }
    } catch (e) {
      console.error('Deleting note failed:', e);
    }
    playerNote.value = '';
    playerNote.classList.remove('expanded');
    noteStatus.textContent = dict.deletedStatus;
    setTimeout(() => {
      if (noteStatus.textContent === dict.deletedStatus) {
        noteStatus.textContent = '';
      }
    }, 2000);
  });

  exportBtn.addEventListener('click', async () => {
    let items = {};
    try {
      items = await window.CS2.notesGetAll();
    } catch (e) {
      console.error('notesGetAll failed:', e);
    }
    const exportData = { ...items };
    delete exportData.custom_tags;
    delete exportData.language;
    delete exportData.auto_paste;
    delete exportData.auto_open_trackers;
    delete exportData.auto_update;
    delete exportData.faceitApiKey;
    delete exportData.steamApiKey;

    const content = JSON.stringify(exportData, null, 2);
    window.CS2.saveTextFile('cs2_notes_backup.json', content);
  });

  async function applyImportText(text) {
    const dict = i18n[currentLang] || i18n.ru;
    try {
      const importedData = JSON.parse(text);
      if (typeof importedData === 'object' && importedData !== null) {
        const excludeKeys = ['custom_tags', 'language', 'auto_paste', 'auto_open_trackers', 'auto_update', 'faceitApiKey', 'steamApiKey', 'yandexToken', 'yandexSyncEnabled'];
        const notesToImport = {};
        Object.entries(importedData).forEach(([key, value]) => {
          if (!excludeKeys.includes(key)) notesToImport[key] = value;
        });
        await window.CS2.notesSetMany(notesToImport);
        alert(dict.importedSuccess);
        const identifier = await resolveToSteamID64(profileInput.value);
        loadNoteForIdentifier(identifier);
      } else {
        alert(dict.invalidBackup);
      }
    } catch (err) {
      alert(dict.importError);
    }
  }

  importBtn.addEventListener('click', async () => {
    if (window.CS2 && window.CS2.isTauri) {
      const text = await window.CS2.loadTextFile();
      if (text) await applyImportText(text);
    } else {
      importFileInput.click();
    }
  });

  importFileInput.addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      await applyImportText(String(e.target.result || ''));
      importFileInput.value = '';
    };
    reader.readAsText(file);
  });

  async function renderNotesList(filterQuery = '') {
    notesListContainer.innerHTML = '';
    const dict = i18n[currentLang] || i18n.ru;

    let items = {};
    try {
      items = await window.CS2.notesGetAll();
    } catch (e) {
      console.error('notesGetAll failed:', e);
    }

    const excludeKeys = ['custom_tags', 'language', 'auto_paste', 'auto_open_trackers', 'auto_update', 'faceitApiKey', 'steamApiKey', 'yandexToken', 'yandexSyncEnabled'];
    const query = filterQuery.trim().toLowerCase();
    const entries = Object.keys(items)
      .filter(k => !excludeKeys.includes(k))
      .map(key => {
        const rawItem = items[key];
        let noteText = '';
        let lastName = '';
        let history = [];
        let views = [];
        let viewCount = 0;
        let lastViewedAt = '';
        if (typeof rawItem === 'string') {
          noteText = rawItem;
        } else if (rawItem && typeof rawItem === 'object') {
          noteText = rawItem.text || '';
          lastName = rawItem.lastName || '';
          history = Array.isArray(rawItem.namesHistory) ? rawItem.namesHistory : [];
          views = getEntryViews(rawItem);
          viewCount = getEntryViewCount(rawItem);
          lastViewedAt = rawItem.lastViewedAt || (views.length ? views[views.length - 1].at : '');
        }
        return { key, rawItem, noteText, lastName, history, views, viewCount, lastViewedAt };
      })
      .filter(entry => notesListMode === 'viewed'
        ? (entry.viewCount > 0 || entry.views.length > 0)
        : entry.noteText.trim().length > 0)
      .filter(entry => {
        if (!query) return true;
        return entry.key.toLowerCase().includes(query) ||
          entry.noteText.toLowerCase().includes(query) ||
          entry.lastName.toLowerCase().includes(query) ||
          entry.history.join(' ').toLowerCase().includes(query);
      });

    if (notesListMode === 'viewed') {
      entries.sort((a, b) => String(b.lastViewedAt || '').localeCompare(String(a.lastViewedAt || '')));
    }

    if (entries.length === 0) {
      const emptyText = notesListMode === 'viewed'
        ? (dict.noViewedFound || 'Просмотренных профилей пока нет')
        : dict.noNotesFound;
      notesListContainer.innerHTML = `<div class="no-notes">${emptyText}</div>`;
      return;
    }

    entries.forEach(entry => {
      const { key, noteText, lastName, history, views, viewCount, lastViewedAt } = entry;
      const itemEl = document.createElement('div');
      itemEl.className = 'note-item';

      const idDiv = document.createElement('div');
      idDiv.className = 'note-item-id';
      idDiv.style.cssText = 'color: #ff9900; font-weight: bold;';
      idDiv.textContent = key;

      if (lastName) {
        const nameSpan = document.createElement('span');
        nameSpan.style.cssText = 'color: #4cd137; font-weight: bold; margin-left: 6px;';
        nameSpan.textContent = `(${lastName})`;
        idDiv.appendChild(nameSpan);
      }
      itemEl.appendChild(idDiv);

      if (noteText.trim()) {
        const textDiv = document.createElement('div');
        textDiv.className = 'note-item-text';
        textDiv.style.cssText = 'color: #ddd; margin-top: 2px;';
        textDiv.textContent = noteText;
        itemEl.appendChild(textDiv);
      }

      if (history.length > 1) {
        const akaDiv = document.createElement('div');
        akaDiv.className = 'note-item-aka';
        akaDiv.style.cssText = 'font-size: 10px; color: #aaa; margin-top: 3px;';
        akaDiv.textContent = `📜 AKA: ${history.join(' ➔ ')}`;
        itemEl.appendChild(akaDiv);
      }

      if (viewCount > 0) {
        const summaryDiv = document.createElement('div');
        summaryDiv.className = 'note-item-view-summary';
        let summary = `👁 ${dict.viewedBadge || 'Просмотрен'}: ${formatViewDate(lastViewedAt)}`;
        if (viewCount > 1) summary += currentLang === 'en' ? ` (${viewCount}×)` : ` (${viewCount} раз)`;
        summaryDiv.textContent = summary;
        itemEl.appendChild(summaryDiv);
        if (notesListMode === 'viewed' && views.length) {
          const viewsDiv = document.createElement('div');
          viewsDiv.className = 'note-item-views';
          views.slice().reverse().forEach(v => {
            const line = document.createElement('div');
            line.className = 'view-line';
            line.textContent = `${formatViewDate(v.at)} — ${viewSourceLabel(v.source)}`;
            viewsDiv.appendChild(line);
          });
          itemEl.appendChild(viewsDiv);
        }
      }

      itemEl.addEventListener('click', async () => {
        profileInput.value = key;
        await recordProfileView(key, 'input');
        loadNoteForIdentifier(key);
        triggerAutoOpen(key);
        allNotesModal.classList.add('hidden');
      });
      notesListContainer.appendChild(itemEl);
    });
  }

  function setNotesTabMode(mode) {
    notesListMode = mode === 'viewed' ? 'viewed' : 'notes';
    if (notesTabNotesBtn) notesTabNotesBtn.classList.toggle('active', notesListMode === 'notes');
    if (notesTabViewedBtn) notesTabViewedBtn.classList.toggle('active', notesListMode === 'viewed');
  }

  if (notesTabNotesBtn) {
    notesTabNotesBtn.addEventListener('click', () => {
      setNotesTabMode('notes');
      renderNotesList(modalSearchInput.value);
    });
  }
  if (notesTabViewedBtn) {
    notesTabViewedBtn.addEventListener('click', () => {
      setNotesTabMode('viewed');
      renderNotesList(modalSearchInput.value);
    });
  }

  viewAllNotesBtn.addEventListener('click', () => {
    modalSearchInput.value = '';
    renderNotesList();
    allNotesModal.classList.remove('hidden');
  });

  closeModalBtn.addEventListener('click', () => {
    allNotesModal.classList.add('hidden');
  });

  allNotesModal.addEventListener('click', (e) => {
    if (e.target === allNotesModal) {
      allNotesModal.classList.add('hidden');
    }
  });

  modalSearchInput.addEventListener('input', () => {
    renderNotesList(modalSearchInput.value);
  });

  // GSI Polling (3 seconds interval)
  function startGsiPolling() {
    if (gsiPollInterval) clearInterval(gsiPollInterval);
    pollGsiState();
    gsiPollInterval = setInterval(pollGsiState, 3000);
  }

  function stopGsiPolling() {
    if (gsiPollInterval) {
      clearInterval(gsiPollInterval);
      gsiPollInterval = null;
    }
  }

  async function pollGsiState() {
    const dict = i18n[currentLang] || i18n.ru;
    try {
      const data = await window.CS2.getStatus();

      if (data && data.connected) {
        gsiIndicator.className = 'gsi-dot connected';
        gsiStatusText.textContent = dict.gsiConnected;
        if (gsiHelperCard) gsiHelperCard.classList.add('hidden');
        if (debugInfo) {
          debugInfo.textContent = `Players: ${(data.players || []).length} | GSI Keys: ${(data.rawKeys || []).join(', ')}`;
        }

        if (data.map) {
          matchInfoCard.classList.remove('hidden');
          const mapName = (data.map.name || data.map.mode || 'CS2 Match').replace(/^(de_|cs_|ar_|fy_)/i, '').toUpperCase();
          matchMap.textContent = `${dict.mapLabel}${mapName}`;
          matchScore.textContent = `${dict.scoreLabel}CT ${data.map.score_ct || 0} : T ${data.map.score_t || 0}`;
        }

        renderLiveTeams(data.players || []);
      } else {
        gsiIndicator.className = 'gsi-dot disconnected';
        gsiStatusText.textContent = dict.gsiWaiting;
        if (debugInfo) {
          debugInfo.textContent = 'GSI Keys: none (Disconnected)';
        }
        matchInfoCard.classList.add('hidden');
        teamTList.innerHTML = `<div class="no-notes">${dict.noPlayersLive}</div>`;
        teamCTList.innerHTML = `<div class="no-notes">${dict.noPlayersLive}</div>`;
        if (gsiHelperCard) gsiHelperCard.classList.add('hidden');
      }
    } catch (e) {
      gsiIndicator.className = 'gsi-dot disconnected';
      gsiStatusText.textContent = dict.gsiWaiting;
      if (debugInfo) {
        debugInfo.textContent = 'GSI Keys: none (Disconnected / Server Off)';
      }
      matchInfoCard.classList.add('hidden');
      teamTList.innerHTML = `<div class="no-notes">${dict.noPlayersLive}</div>`;
      teamCTList.innerHTML = `<div class="no-notes">${dict.noPlayersLive}</div>`;
      if (gsiHelperCard) gsiHelperCard.classList.remove('hidden');
    }
  }

  const expandedPlayerIds = new Set();

  async function renderLiveTeams(players) {
    try {
      const steamIds = players.map(p => p.steamid || p.steamId);
      let notesMap = {};
      try {
        notesMap = await window.CS2.notesGet(steamIds);
      } catch (e) {
        console.error('notesGet failed:', e);
      }
      {
        try {
          teamTList.innerHTML = '';
          teamCTList.innerHTML = '';

          const tPlayers = players.filter(p => p.team === 'T');
          const ctPlayers = players.filter(p => p.team === 'CT');

          if (tPlayers.length === 0) {
            const noNote = document.createElement('div');
            noNote.className = 'no-notes';
            noNote.textContent = '-';
            teamTList.appendChild(noNote);
          } else {
            tPlayers.forEach(p => renderPlayerCard(p, teamTList, notesMap ? notesMap[p.steamid || p.steamId] : null));
          }

          if (ctPlayers.length === 0) {
            const noNote = document.createElement('div');
            noNote.className = 'no-notes';
            noNote.textContent = '-';
            teamCTList.appendChild(noNote);
          } else {
            ctPlayers.forEach(p => renderPlayerCard(p, teamCTList, notesMap ? notesMap[p.steamid || p.steamId] : null));
          }
        } catch (e) {
          console.error('GSI Render error:', e);
        }
      }
    } catch (e) {
      console.error('GSI Render error:', e);
    }
  }

  function renderPlayerCard(player, container, noteData) {
    try {
      const card = document.createElement('div');
      const hp = player.hp !== undefined ? player.hp : 100;
      const isDead = hp === 0;
      card.className = `live-player-card${isDead ? ' dead' : ''}`;

      const sid = player.steamid || player.steamId;
      if (sid && expandedPlayerIds.has(String(sid))) {
        card.classList.add('expanded');
      }

      card.addEventListener('click', (e) => {
        if (e.target.closest('.live-tracker-link') || e.target.closest('a')) return;
        card.classList.toggle('expanded');
        if (sid) {
          if (card.classList.contains('expanded')) {
            expandedPlayerIds.add(String(sid));
          } else {
            expandedPlayerIds.delete(String(sid));
          }
        }
      });

      let rawNoteText = '';
      if (typeof noteData === 'string') {
        rawNoteText = noteData;
      } else if (noteData && typeof noteData === 'object') {
        rawNoteText = noteData.text || '';
      }

      const currentName = sanitizeNickname(player.name);

      if (sid && currentName && currentName !== 'No Nickname' && currentName !== 'Invisible Name') {
        (async () => {
          try {
            const res = await window.CS2.notesGet(sid);
            if (res && res[sid]) {
              const oldData = res[sid];
              let existingText = '';
              let history = [];

              if (typeof oldData === 'string') {
                existingText = oldData;
              } else if (oldData && typeof oldData === 'object') {
                existingText = oldData.text || '';
                if (Array.isArray(oldData.namesHistory)) {
                  history = [...oldData.namesHistory];
                } else if (oldData.name) {
                  history = [oldData.name];
                }
              }

              if (currentName && !history.includes(currentName)) {
                history.push(currentName);
                const baseObj = (oldData && typeof oldData === 'object') ? { ...oldData } : {};
                const noteObjUpdated = {
                  ...baseObj,
                  text: existingText,
                  lastName: currentName,
                  namesHistory: history,
                  updatedAt: new Date().toISOString()
                };
                await window.CS2.notesSet(sid, noteObjUpdated);
              }
            }
          } catch (e) {
            console.error('notesGet/Set failed:', e);
          }
        })();
      }

      const armor = player.armor !== undefined ? player.armor : 0;
      const helmet = Boolean(player.helmet);
      const armorIcon = helmet ? '🪖' : '🛡️';

      const money = player.money !== undefined ? player.money : 0;
      const kills = player.kills || 0;
      const deaths = player.deaths || 0;
      const assists = player.assists || 0;

      // Header row safely created with DOM elements
      const headerRow = document.createElement('div');
      headerRow.className = 'live-player-header-row';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'live-player-name';
      nameSpan.title = currentName;
      nameSpan.textContent = currentName;

      const expandIcon = document.createElement('span');
      expandIcon.className = 'live-player-expand-icon';
      expandIcon.textContent = '▼';

      headerRow.appendChild(nameSpan);

      if (player.isLocal) {
        const roleSpan = document.createElement('span');
        roleSpan.className = 'live-player-role live-player-role--local';
        roleSpan.textContent = 'Вы';
        roleSpan.title = 'Ваш аккаунт (provider.steamid)';
        headerRow.appendChild(roleSpan);
      } else if (player.isObserved) {
        const roleSpan = document.createElement('span');
        roleSpan.className = 'live-player-role live-player-role--observed';
        roleSpan.textContent = '👁';
        roleSpan.title = 'Наблюдаемый игрок (player.steamid)';
        headerRow.appendChild(roleSpan);
      }

      headerRow.appendChild(expandIcon);
      card.appendChild(headerRow);

      // Details container
      const detailsDiv = document.createElement('div');
      detailsDiv.className = 'live-player-details';

      const statsDiv = document.createElement('div');
      statsDiv.className = 'player-stats';
      statsDiv.style.cssText = 'font-size: 10px; color: #aaa; margin: 2px 0;';
      statsDiv.textContent = `❤️ ${hp} ${armorIcon}${armor} | 💵 ${money} | 🎯 ${kills}/${deaths}/${assists}`;
      detailsDiv.appendChild(statsDiv);

      // Player-info badges (VAC, account age, CS2 hours)
      const piBadgesDiv = document.createElement('div');
      piBadgesDiv.className = 'pi-badges-row';
      detailsDiv.appendChild(piBadgesDiv);
      // Fire async — badges populate when card is expanded
      if (sid) {
        fetchPlayerInfoBadges(sid, piBadgesDiv);
      }

      if (rawNoteText) {
        const noteDiv = document.createElement('div');
        noteDiv.className = 'live-player-note';

        if (Array.isArray(customTags)) {
          customTags.forEach(tag => {
            if (rawNoteText.includes(tag.name)) {
              const badge = document.createElement('span');
              badge.className = 'tag-badge';
              badge.setAttribute('data-color', tag.color || '');
              badge.style.cssText = 'font-size: 8px; padding: 1px 3px; margin-right: 3px;';
              badge.textContent = tag.name;
              noteDiv.appendChild(badge);
            }
          });
        }

        const noteTextSpan = document.createElement('span');
        noteTextSpan.style.marginLeft = '2px';
        noteTextSpan.textContent = rawNoteText;
        noteDiv.appendChild(noteTextSpan);

        detailsDiv.appendChild(noteDiv);
      }

      const trackersDiv = document.createElement('div');
      trackersDiv.className = 'live-player-trackers';

      const trackers = [
        { label: 'CST', url: `https://cstracker.gg/players/${sid}` },
        { label: 'CS2T', url: `https://cs2tracker.gg/stats/${sid}` },
        { label: 'FF', url: `https://faceitfinder.com/profile/${sid}` },
        { label: 'CSS', url: `https://csstats.gg/player/${sid}` },
        { label: 'STM', url: `https://steamcommunity.com/profiles/${sid}` }
      ];

      trackers.forEach(tr => {
        const btn = document.createElement('button');
        btn.className = 'live-tracker-link';
        btn.setAttribute('data-url', tr.url);
        btn.textContent = tr.label;
        btn.addEventListener('click', () => {
          window.CS2.openTracker(tr.url);
        });
        trackersDiv.appendChild(btn);
      });

      detailsDiv.appendChild(trackersDiv);
      card.appendChild(detailsDiv);
      container.appendChild(card);
    } catch (err) {
      console.error('Render player card error:', err);
    }
  }

  // About Modal elements & listeners
  const aboutBtn = document.getElementById('aboutBtn');
  const aboutModal = document.getElementById('aboutModal');
  const closeAboutBtn = document.getElementById('closeAboutModal') || document.querySelector('.close-modal');

  if (aboutBtn && aboutModal) {
    aboutBtn.addEventListener('click', () => {
      aboutModal.classList.remove('hidden');
      aboutModal.style.display = 'flex';
    });
  }
  if (closeAboutBtn && aboutModal) {
    closeAboutBtn.addEventListener('click', () => {
      aboutModal.classList.add('hidden');
      aboutModal.style.display = 'none';
    });
  }
  window.addEventListener('click', (e) => {
    if (e.target === aboutModal) {
      aboutModal.classList.add('hidden');
      aboutModal.style.display = 'none';
    }
  });

  // External link buttons & <a> tags handler
  document.querySelectorAll('.external-link-btn, #aboutModal a[href]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const url = el.getAttribute('data-url') || el.getAttribute('href');
      if (url) {
        window.CS2.openExternal(url);
      }
    });
  });


  // About Modal dynamic creation handler
  const aboutBtnEl = document.getElementById('aboutBtn');
  if (aboutBtnEl) {
    aboutBtnEl.addEventListener('click', (e) => {
      e.preventDefault();
      showAboutModal();
    });
  }

  function showAboutModal() {
    let modal = document.getElementById('aboutModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'aboutModal';
      document.body.appendChild(modal);
    }
    modal.className = 'custom-modal';
    modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.85);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';
    modal.innerHTML = '<div style="background:#1e1f29;border:1px solid #ff9900;border-radius:8px;padding:20px;max-width:380px;width:100%;color:#fff;box-shadow:0 10px 25px rgba(0,0,0,0.5);font-family:sans-serif;position:relative;">' +
      '<button id="closeAboutModalX" style="position:absolute;top:10px;right:10px;background:none;border:none;color:#aaa;font-size:18px;cursor:pointer;">✖</button>' +
      '<h2 style="margin:0 0 10px 0;color:#ff9900;font-size:18px;display:flex;align-items:center;gap:8px;">🎯 CS2 Profile Checker <span style="font-size:12px;color:#888;">v1.14.2</span></h2>' +
      '<p style="font-size:13px;color:#ccc;margin:5px 0 15px 0;">Developer: <b>Rodni</b> (<a href="https://t.me/r0dni" class="ext-link" style="color:#ff9900;text-decoration:none;">@r0dni</a>)</p>' +
      '<hr style="border:none;border-top:1px solid #333;margin:12px 0;">' +
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<button class="ext-link-btn" data-url="https://t.me/r0dni" style="background:#2a2b3d;color:#fff;border:1px solid #444;padding:8px;border-radius:4px;cursor:pointer;font-size:12px;text-align:left;">💬 Написать в Telegram (@r0dni)</button>' +
      '<button class="ext-link-btn" data-url="https://github.com/r0dni/cs2-profile-checker/issues" style="background:#2a2b3d;color:#fff;border:1px solid #444;padding:8px;border-radius:4px;cursor:pointer;font-size:12px;text-align:left;">🐛 Сообщить об ошибке / GitHub</button>' +
      '</div>' +
      '<div style="margin-top:15px;background:#15161e;padding:10px;border-radius:6px;border:1px solid #2a2b3d;">' +
      '<div style="font-size:11px;color:#ff9900;font-weight:bold;margin-bottom:6px;">☕ Поддержать проект / Донат:</div>' +
      '<div style="font-size:11px;color:#aaa;line-height:1.4;">• Buy Me a Coffee / СБП (Т-Банк)<br>• Crypto (USDT TRC20)</div>' +
      '</div></div>';

    document.getElementById('closeAboutModalX').onclick = () => modal.remove();
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

    modal.querySelectorAll('.ext-link-btn, .ext-link').forEach(elem => {
      elem.onclick = (e) => {
        e.preventDefault();
        const url = elem.getAttribute('data-url') || elem.getAttribute('href');
        if (url) window.CS2.openExternal(url);
      };
    });
  }


  // Direct click handler for steamProfileBtn
  const steamProfileBtn = document.getElementById('steamProfileBtn');
  if (steamProfileBtn) {
    steamProfileBtn.addEventListener('click', async () => {
      const rawValue = profileInput ? profileInput.value.trim() : '';
      if (!rawValue) {
        errorMsg.classList.remove('hidden');
        profileInput.classList.add('error');
        return;
      }

      if (rawValue.includes('steamcommunity.com')) {
        errorMsg.classList.add('hidden');
        profileInput.classList.remove('error');
        window.CS2.openTracker(rawValue);
        return;
      }

      const identifier = await resolveToSteamID64(rawValue);
      if (identifier) {
        errorMsg.classList.add('hidden');
        profileInput.classList.remove('error');
        window.CS2.openTracker(`https://steamcommunity.com/profiles/${identifier}`);
      } else {
        errorMsg.classList.remove('hidden');
        profileInput.classList.add('error');
      }
    });
  }

  if (window.CS2 && window.CS2.onOverlayProfile) {
    window.CS2.onOverlayProfile(async (payload) => {
      const url = payload && payload.url;
      if (!url) return;
      await applyOverlayProfileUrl(url);
    });
  }

});