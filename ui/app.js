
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
      let keys;
      if (window.CS2 && window.CS2.isTauri && window.CS2.secureGetKey) {
        keys = {
          faceitApiKey: secureApiKeys.faceitApiKey || '',
          steamApiKey: secureApiKeys.steamApiKey || ''
        };
      } else {
        keys = await new Promise(resolve => {
          if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.get(['faceitApiKey', 'steamApiKey'], resolve);
          } else {
            resolve({
              faceitApiKey: localStorage.getItem('faceitApiKey') || '',
              steamApiKey: localStorage.getItem('steamApiKey') || ''
            });
          }
        });
      }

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
    recentOpenHint: "Открыть профиль в приложении",
    exportCsvBtn: "📊 CSV",
    exportMdBtn: "📝 MD",
    snippetsTitle: "Шаблоны заметок",
    snippetsManagerLabel: "Шаблоны заметок",
    snippetPlaceholder: "Текст шаблона...",
    notesSortUpdatedAt: "По свежести",
    notesSortName: "По нику",
    notesSortLastViewed: "По последнему просмотру",
    notesSortFirstViewed: "По первому просмотру",
    notesSortViewCount: "По числу просмотров",
    notesSortSteamId: "По SteamID",
    notesSortCreatedAt: "По дате добавления",
    notesTagAll: "Все теги",
    notesTagNone: "Без тега",
    notesStatusAll: "Все",
    notesStatusViewed: "Просмотренные",
    notesStatusUnviewed: "Непросмотренные",
    notesStatusViews3: "3+ просмотров",
    notesPeriodAll: "За всё время",
    notesPeriodToday: "Сегодня",
    notesPeriodWeek: "7 дней",
    notesPeriodMonth: "30 дней",
    notesCountShown: "Показано {shown} из {total}",
    notesNoMatch: "Ничего не найдено по фильтрам",
    notesBulkSelected: "Выбрано: {n}",
    notesBulkDelete: "Удалить",
    notesBulkTagAdd: "+ тег",
    notesBulkClear: "Снять",
    noteOpenProfile: "Профиль Steam",
    noteOpenTrackers: "Трекеры",
    noteCopyId: "Копировать SteamID",
    noteEdit: "Редактировать",
    noteDelete: "Удалить",
    noteSave: "Сохранить",
    noteCancel: "Отмена",
    noteHistory: "История ({n})",
    noteRestore: "Откатить",
    notePinned: "В избранное",
    noteUnpinned: "Убрать из избранного",
    noteCopied: "SteamID скопирован",
    noteChangedAt: "Изменено: {date}",
    noteViewedAt: "Просмотрен: {date}",
    noteHistoryTitle: "История изменений",
    autoOpenSkipViewedLabel: "Не открывать для уже просмотренных",
    autoOpenCloseOldLabel: "Закрывать старые вкладки трекеров сверх лимита",
    autoOpenMaxTabsLabel: "Максимум вкладок трекеров (0 — без лимита)",
    appearanceTitle: "Внешний вид",
    themeDark: "Тёмная",
    themeLight: "Светлая",
    pauseTrackingLabel: "Пауза слежения (оверлей и GSI)",
    pausedStatus: "Слежение на паузе",
    backupTitle: "Резервные копии заметок",
    restoreBackupBtn: "Восстановить из бэкапа",
    restoreBackupConfirm: "Заменить текущие заметки резервной копией notes.json.bak?",
    restoreBackupDone: "Заметки восстановлены из бэкапа",
    restoreBackupEmpty: "Резервная копия не найдена",
    diagnosticsTitle: "Диагностика",
    diagCheckOverlayBtn: "Проверить оверлей",
    diagShowLogBtn: "Показать лог",
    diagChecking: "Проверяю...",
    diagOverlayOk: "CEF доступен: целей {targets}, окно оверлея {chrome}, профилей {profiles}, трекеров {trackers}",
    diagOverlayUnavailable: "Steam CEF (порт 8080) недоступен",
    diagLogEmpty: "Журнал пуст",
    importPreviewTitle: "Импорт заметок",
    importPreviewInfo: "Найдено заметок: {n}. Объединить с текущими или заменить текущие?",
    importMergeBtn: "Объединить",
    importReplaceBtn: "Заменить",
    importCancelBtn: "Отмена",
    importReplaced: "Заметки заменены",
    recentClearBtn: "Очистить",
    recentClearConfirm: "Очистить список недавних игроков?",
    recentCleared: "Список очищен",
    recentSearchPlaceholder: "Поиск по нику, SteamID, заметке...",
    recentSortTime: "По времени",
    recentSortName: "По имени",
    liveFilterAll: "Все игроки",
    liveFilterNoted: "С заметками",
    liveFilterDanger: "Опасные",
    liveSortDefault: "По умолчанию",
    liveSortName: "По имени",
    liveSortNoted: "Сначала с заметками",
    matchSummary: "Знакомых: {noted} · с заметками: {tagged} · опасных: {danger}",
    liveProfileBtn: "Профиль",
    liveFilterEmpty: "Нет игроков по фильтру",
    cloudFolderLabel: "Папка на Яндекс.Диске (необязательно)",
    cloudFolderPlaceholder: "CS2 Profile Checker (по умолчанию)",
    notesSortDirAsc: "По возрастанию",
    notesSortDirDesc: "По убыванию"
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
    recentOpenHint: "Open profile in the app",
    exportCsvBtn: "📊 CSV",
    exportMdBtn: "📝 MD",
    snippetsTitle: "Note snippets",
    snippetsManagerLabel: "Note snippets",
    snippetPlaceholder: "Snippet text...",
    notesSortUpdatedAt: "Newest first",
    notesSortName: "By nickname",
    notesSortLastViewed: "By last viewed",
    notesSortFirstViewed: "By first viewed",
    notesSortViewCount: "By view count",
    notesSortSteamId: "By SteamID",
    notesSortCreatedAt: "By date added",
    notesTagAll: "All tags",
    notesTagNone: "No tag",
    notesStatusAll: "All",
    notesStatusViewed: "Viewed",
    notesStatusUnviewed: "Not viewed",
    notesStatusViews3: "3+ views",
    notesPeriodAll: "All time",
    notesPeriodToday: "Today",
    notesPeriodWeek: "7 days",
    notesPeriodMonth: "30 days",
    notesCountShown: "Showing {shown} of {total}",
    notesNoMatch: "Nothing matches the filters",
    notesBulkSelected: "Selected: {n}",
    notesBulkDelete: "Delete",
    notesBulkTagAdd: "+ tag",
    notesBulkClear: "Clear",
    noteOpenProfile: "Steam profile",
    noteOpenTrackers: "Trackers",
    noteCopyId: "Copy SteamID",
    noteEdit: "Edit",
    noteDelete: "Delete",
    noteSave: "Save",
    noteCancel: "Cancel",
    noteHistory: "History ({n})",
    noteRestore: "Restore",
    notePinned: "Pin",
    noteUnpinned: "Unpin",
    noteCopied: "SteamID copied",
    noteChangedAt: "Updated: {date}",
    noteViewedAt: "Viewed: {date}",
    noteHistoryTitle: "Change history",
    autoOpenSkipViewedLabel: "Do not open for already viewed profiles",
    autoOpenCloseOldLabel: "Close old tracker tabs above the limit",
    autoOpenMaxTabsLabel: "Max tracker tabs (0 — no limit)",
    appearanceTitle: "Appearance",
    themeDark: "Dark",
    themeLight: "Light",
    pauseTrackingLabel: "Pause tracking (overlay and GSI)",
    pausedStatus: "Tracking paused",
    backupTitle: "Notes backups",
    restoreBackupBtn: "Restore from backup",
    restoreBackupConfirm: "Replace current notes with notes.json.bak?",
    restoreBackupDone: "Notes restored from backup",
    restoreBackupEmpty: "Backup not found",
    diagnosticsTitle: "Diagnostics",
    diagCheckOverlayBtn: "Check overlay",
    diagShowLogBtn: "Show log",
    diagChecking: "Checking...",
    diagOverlayOk: "CEF available: targets {targets}, overlay windows {chrome}, profiles {profiles}, trackers {trackers}",
    diagOverlayUnavailable: "Steam CEF (port 8080) is unavailable",
    diagLogEmpty: "Log is empty",
    importPreviewTitle: "Import notes",
    importPreviewInfo: "Notes found: {n}. Merge with current notes or replace them?",
    importMergeBtn: "Merge",
    importReplaceBtn: "Replace",
    importCancelBtn: "Cancel",
    importReplaced: "Notes replaced",
    recentClearBtn: "Clear",
    recentClearConfirm: "Clear the recent players list?",
    recentCleared: "List cleared",
    recentSearchPlaceholder: "Search by nickname, SteamID, note...",
    recentSortTime: "By time",
    recentSortName: "By name",
    liveFilterAll: "All players",
    liveFilterNoted: "With notes",
    liveFilterDanger: "Dangerous",
    liveSortDefault: "Default",
    liveSortName: "By name",
    liveSortNoted: "With notes first",
    matchSummary: "Known: {noted} · with notes: {tagged} · dangerous: {danger}",
    liveProfileBtn: "Profile",
    liveFilterEmpty: "No players match the filter",
    cloudFolderLabel: "Yandex.Disk folder (optional)",
    cloudFolderPlaceholder: "CS2 Profile Checker (default)",
    notesSortDirAsc: "Ascending",
    notesSortDirDesc: "Descending"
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

  // Notes filters, cards, snippets, import preview, appearance, diagnostics
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const exportMdBtn = document.getElementById('exportMdBtn');
  const notesSortSelect = document.getElementById('notesSortSelect');
  const notesSortDirBtn = document.getElementById('notesSortDirBtn');
  const notesTagFilter = document.getElementById('notesTagFilter');
  const notesStatusFilter = document.getElementById('notesStatusFilter');
  const notesPeriodFilter = document.getElementById('notesPeriodFilter');
  const notesFavFilter = document.getElementById('notesFavFilter');
  const notesResetFiltersBtn = document.getElementById('notesResetFiltersBtn');
  const notesCountLabel = document.getElementById('notesCountLabel');
  const notesBulkBar = document.getElementById('notesBulkBar');
  const notesBulkLabel = document.getElementById('notesBulkLabel');
  const notesBulkDeleteBtn = document.getElementById('notesBulkDeleteBtn');
  const notesBulkTagSelect = document.getElementById('notesBulkTagSelect');
  const notesBulkTagBtn = document.getElementById('notesBulkTagBtn');
  const notesBulkClearBtn = document.getElementById('notesBulkClearBtn');
  const snippetButtons = document.getElementById('snippetButtons');
  const snippetList = document.getElementById('snippetList');
  const newSnippetInput = document.getElementById('newSnippetInput');
  const addSnippetBtn = document.getElementById('addSnippetBtn');
  const importPreviewModal = document.getElementById('importPreviewModal');
  const closeImportPreviewBtn = document.getElementById('closeImportPreviewBtn');
  const importPreviewInfo = document.getElementById('importPreviewInfo');
  const importMergeBtn = document.getElementById('importMergeBtn');
  const importReplaceBtn = document.getElementById('importReplaceBtn');
  const importCancelBtn = document.getElementById('importCancelBtn');
  const autoOpenSkipViewed = document.getElementById('autoOpenSkipViewed');
  const autoOpenCloseOld = document.getElementById('autoOpenCloseOld');
  const autoOpenMaxTabs = document.getElementById('autoOpenMaxTabs');
  const themeSelect = document.getElementById('themeSelect');
  const uiScaleSelect = document.getElementById('uiScaleSelect');
  const pauseTrackingCheckbox = document.getElementById('pauseTrackingCheckbox');
  const restoreBackupBtn = document.getElementById('restoreBackupBtn');
  const restoreBackupStatus = document.getElementById('restoreBackupStatus');
  const diagOverlayBtn = document.getElementById('diagOverlayBtn');
  const diagLogBtn = document.getElementById('diagLogBtn');
  const diagStatus = document.getElementById('diagStatus');
  const diagLog = document.getElementById('diagLog');
  const recentSearchInput = document.getElementById('recentSearchInput');
  const recentSortSelect = document.getElementById('recentSortSelect');
  const recentClearBtn = document.getElementById('recentClearBtn');
  const liveFilterSelect = document.getElementById('liveFilterSelect');
  const liveSortSelect = document.getElementById('liveSortSelect');
  const matchSummary = document.getElementById('matchSummary');
  const cloudFolderInput = document.getElementById('cloudFolderInput');

  let currentLang = 'ru';
  let autoPasteEnabled = true;
  let autoUpdateEnabled = true;
  let updateBusy = false;
  let pendingUpdate = null;
  let lastUpdateInfo = null;
  let updateCheckTimer = null;
  let autoOpenSettings = { cstracker: false, cs2tracker: false, faceit: false, csstats: false, skipViewed: false, closeOld: false, maxTabs: 0 };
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

  const NOTES_EXCLUDE_KEYS = ['custom_tags', 'language', 'auto_paste', 'auto_open_trackers', 'auto_update', 'faceitApiKey', 'steamApiKey', 'yandexToken', 'yandexSyncEnabled'];
  const NOTE_TAG_PRIORITY = ['danger', 'warning', 'success', 'info'];
  let notesPrefs = { sort: 'updatedAt', dir: 'desc', tag: 'all', status: 'all', period: 'all', favOnly: false };
  try {
    const savedPrefs = JSON.parse(localStorage.getItem('cs2pc_notes_prefs') || 'null');
    if (savedPrefs && typeof savedPrefs === 'object') notesPrefs = { ...notesPrefs, ...savedPrefs };
  } catch (e) {}
  const selectedNoteKeys = new Set();
  const expandedHistoryKeys = new Set();
  let editingNoteKey = null;
  let noteSnippets = [];
  let pendingImportData = null;
  let noteListScrollTop = 0;
  let modalSearchTimer = null;
  let recentSearchTimer = null;
  let liveFilter = 'all';
  let liveSort = 'default';
  let lastGsiPlayers = [];
  let pauseTracking = false;
  let currentTheme = 'dark';
  let currentScale = 100;
  const secureApiKeys = { faceitApiKey: '', steamApiKey: '' };
  try {
    const savedLive = JSON.parse(localStorage.getItem('cs2pc_live_prefs') || 'null');
    if (savedLive && typeof savedLive === 'object') {
      liveFilter = savedLive.filter || 'all';
      liveSort = savedLive.sort || 'default';
    }
  } catch (e) {}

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

  if (liveFilterSelect) {
    liveFilterSelect.value = liveFilter;
    liveFilterSelect.addEventListener('change', () => {
      liveFilter = liveFilterSelect.value;
      saveLivePrefs();
      renderLiveTeams(lastGsiPlayers);
    });
  }
  if (liveSortSelect) {
    liveSortSelect.value = liveSort;
    liveSortSelect.addEventListener('change', () => {
      liveSort = liveSortSelect.value;
      saveLivePrefs();
      renderLiveTeams(lastGsiPlayers);
    });
  }

  async function processInputAndLoad(inputVal, triggerOpen = false, source = 'input') {
    const resolvedId = await resolveToSteamID64(inputVal);
    if (resolvedId) {
      let wasViewed = false;
      try {
        const existing = await window.CS2.notesGet(resolvedId);
        const entry = existing && existing[resolvedId];
        wasViewed = !!(entry && typeof entry === 'object' && (getEntryViewCount(entry) > 0 || getEntryViews(entry).length > 0));
      } catch (e) {}
      await recordProfileView(resolvedId, source);
      loadNoteForIdentifier(resolvedId);
      if (triggerOpen) {
        triggerAutoOpen(resolvedId, { source, wasViewed });
      }
    }
    return resolvedId;
  }

  async function applyOverlayProfileUrl(url) {
    if (pauseTracking) return;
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

  storage.get(['language', 'auto_paste', 'auto_open_trackers', 'custom_tags', 'auto_update', 'note_snippets', 'theme', 'ui_scale', 'pause_tracking'], async (res) => {
    if (res.language) currentLang = res.language;
    if (res.auto_paste !== undefined) autoPasteEnabled = res.auto_paste;
    if (res.auto_update !== undefined) autoUpdateEnabled = res.auto_update;
    if (res.auto_open_trackers) autoOpenSettings = { ...autoOpenSettings, ...res.auto_open_trackers };
    if (Array.isArray(res.note_snippets)) noteSnippets = res.note_snippets.filter(item => typeof item === 'string' && item.trim());
    if (res.theme === 'light' || res.theme === 'dark') currentTheme = res.theme;
    if (res.ui_scale !== undefined) {
      const scale = Number(res.ui_scale);
      if (Number.isFinite(scale) && scale >= 50 && scale <= 200) currentScale = scale;
    }
    if (res.pause_tracking !== undefined) pauseTracking = !!res.pause_tracking;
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
    if (autoOpenSkipViewed) autoOpenSkipViewed.checked = !!autoOpenSettings.skipViewed;
    if (autoOpenCloseOld) autoOpenCloseOld.checked = !!autoOpenSettings.closeOld;
    if (autoOpenMaxTabs) autoOpenMaxTabs.value = String(Number(autoOpenSettings.maxTabs) || 0);
    if (themeSelect) themeSelect.value = currentTheme;
    if (uiScaleSelect) uiScaleSelect.value = String(currentScale);
    if (pauseTrackingCheckbox) pauseTrackingCheckbox.checked = pauseTracking;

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
    applyAppearance();
    syncNotesFilterControls();
    renderSnippets();
    renderQuickTags();
    renderCustomTagsSettings();
    await syncCustomTagsToBackend();
    await loadSecureApiKeys();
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
    if (dict.recentSearchPlaceholder && recentSearchInput) recentSearchInput.placeholder = dict.recentSearchPlaceholder;
    if (dict.snippetPlaceholder && newSnippetInput) newSnippetInput.placeholder = dict.snippetPlaceholder;
    if (dict.recentBtnTitle && recentHeaderBtn) recentHeaderBtn.title = dict.recentBtnTitle;
    applySelectOptionLabels(dict);
    renderSnippets();
    updateNotesBulkBar();
    updateNotesSortDirButton();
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
      csstats: autoOpenCsstats.checked,
      skipViewed: !!(autoOpenSkipViewed && autoOpenSkipViewed.checked),
      closeOld: !!(autoOpenCloseOld && autoOpenCloseOld.checked),
      maxTabs: Math.max(0, Math.min(30, parseInt(autoOpenMaxTabs ? autoOpenMaxTabs.value : '0', 10) || 0))
    };
    storage.set({ auto_open_trackers: autoOpenSettings });
  }

  autoOpenCstracker.addEventListener('change', saveAutoOpenSettings);
  autoOpenCs2tracker.addEventListener('change', saveAutoOpenSettings);
  autoOpenFaceit.addEventListener('change', saveAutoOpenSettings);
  autoOpenCsstats.addEventListener('change', saveAutoOpenSettings);
  if (autoOpenSkipViewed) autoOpenSkipViewed.addEventListener('change', saveAutoOpenSettings);
  if (autoOpenCloseOld) autoOpenCloseOld.addEventListener('change', saveAutoOpenSettings);
  if (autoOpenMaxTabs) {
    autoOpenMaxTabs.addEventListener('change', saveAutoOpenSettings);
    autoOpenMaxTabs.addEventListener('blur', saveAutoOpenSettings);
  }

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

  async function loadSecureApiKeys() {
    if (!window.CS2 || !window.CS2.isTauri || !window.CS2.secureGetKey) return;
    try {
      const [faceit, steam] = await Promise.all([
        window.CS2.secureGetKey('faceit'),
        window.CS2.secureGetKey('steam')
      ]);
      const legacyFaceit = localStorage.getItem('faceitApiKey') || '';
      const legacySteam = localStorage.getItem('steamApiKey') || '';
      const faceitValue = (faceit || legacyFaceit || '').trim();
      const steamValue = (steam || legacySteam || '').trim();
      secureApiKeys.faceitApiKey = faceitValue;
      secureApiKeys.steamApiKey = steamValue;
      if (legacyFaceit && !faceit) {
        await window.CS2.secureSetKey('faceit', legacyFaceit);
        localStorage.removeItem('faceitApiKey');
      }
      if (legacySteam && !steam) {
        await window.CS2.secureSetKey('steam', legacySteam);
        localStorage.removeItem('steamApiKey');
      }
      if (faceitApiKeyInput && faceitValue && !faceitApiKeyInput.value) faceitApiKeyInput.value = faceitValue;
      if (steamApiKeyInput && steamValue && !steamApiKeyInput.value) steamApiKeyInput.value = steamValue;
      if (faceitApiKeyInput && !faceitApiKeyInput.value && legacyFaceit) faceitApiKeyInput.value = legacyFaceit;
      if (steamApiKeyInput && !steamApiKeyInput.value && legacySteam) steamApiKeyInput.value = legacySteam;
    } catch (err) {
      console.error('loadSecureApiKeys failed:', err);
    }
  }

  function saveApiKey(keyName, value) {
    const trimmed = value.trim();
    const kind = keyName === 'faceitApiKey' ? 'faceit' : (keyName === 'steamApiKey' ? 'steam' : '');
    if (window.CS2 && window.CS2.isTauri && window.CS2.secureSetKey && kind) {
      secureApiKeys[keyName] = trimmed;
      try { localStorage.removeItem(keyName); } catch (e) {}
      window.CS2.secureSetKey(kind, trimmed).then(() => showApiKeySavedIndicator());
      return;
    }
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
    } else if (cfg.lastStatus === 'ok' && cfg.lastMessage) {
      parts.push(String(cfg.lastMessage));
    }
    if (cfg.folder) {
      parts.push(`📁 ${cfg.folder}`);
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
      if (cloudFolderInput && document.activeElement !== cloudFolderInput) {
        cloudFolderInput.value = cfg.folder || '';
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

  async function saveCloudConfig(enabled, token, folder) {
    if (!window.CS2 || !window.CS2.cloudSetConfig) return null;
    const folderValue = folder !== undefined ? folder : ((cloudFolderInput && cloudFolderInput.value) || '').trim();
    try {
      return await window.CS2.cloudSetConfig(enabled, token, folderValue);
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
  if (cloudFolderInput) {
    const saveFolderField = async () => {
      const token = (yandexTokenInput && yandexTokenInput.value || '').trim();
      try {
        await saveCloudConfig(!!(yandexSyncEnabled && yandexSyncEnabled.checked), token);
      } catch (err) {
        console.error('Saving cloud folder failed:', err);
      }
    };
    cloudFolderInput.addEventListener('change', saveFolderField);
    cloudFolderInput.addEventListener('blur', saveFolderField);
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

  function openTrackerUrlsInOverlay(urls, options = {}) {
    if (!urls.length) return Promise.resolve();
    trackerOpenQueue = trackerOpenQueue
      .catch(() => {})
      .then(async () => {
        try {
          let result;
          if (window.CS2 && window.CS2.openTrackers) {
            result = await window.CS2.openTrackers(urls, {
              maxTabs: Math.max(0, Number(options.maxTabs ?? autoOpenSettings.maxTabs) || 0),
              closeOld: !!(options.closeOld ?? autoOpenSettings.closeOld)
            });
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
    if (autoOpenSettings.skipViewed && options.wasViewed) {
      if (fromOverlay) hideTrackerNotice();
      return;
    }
    const urls = getEnabledTrackerUrls(identifier);
    if (!urls.length) {
      if (fromOverlay) hideTrackerNotice();
      return;
    }
    openTrackerUrlsInOverlay(urls, { maxTabs: autoOpenSettings.maxTabs, closeOld: autoOpenSettings.closeOld });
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
    refreshNotesTagFilter();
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
            if (!updatedObj.createdAt) updatedObj.createdAt = baseObj.createdAt || baseObj.firstViewedAt || updatedObj.updatedAt;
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

    const recentQuery = (recentSearchInput && recentSearchInput.value || '').trim().toLowerCase();
    const recentSortMode = recentSortSelect ? recentSortSelect.value : 'time';
    if (recentQuery) {
      items = items.filter(item => [item.steamid, item.name, item.note, item.mode, item.map].join(' ').toLowerCase().includes(recentQuery));
    }
    if (recentSortMode === 'name') {
      items.sort((a, b) => String(a.name || a.steamid || '').localeCompare(String(b.name || b.steamid || ''), undefined, { sensitivity: 'base' }));
    } else {
      items.sort((a, b) => String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')));
    }

    recentListContainer.innerHTML = '';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'recent-empty';
      empty.textContent = recentQuery ? (dict.notesNoMatch || 'Ничего не найдено') : (dict.recentEmpty || 'Недавних игроков пока нет.');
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
  if (recentSearchInput) {
    recentSearchInput.addEventListener('input', () => {
      clearTimeout(recentSearchTimer);
      recentSearchTimer = setTimeout(() => renderRecentPlayers(), 150);
    });
  }
  if (recentSortSelect) {
    recentSortSelect.addEventListener('change', () => renderRecentPlayers());
  }
  if (recentClearBtn) {
    recentClearBtn.addEventListener('click', async () => {
      const dict = i18n[currentLang] || i18n.ru;
      if (!confirm(dict.recentClearConfirm || 'Очистить список?')) return;
      try {
        if (window.CS2 && window.CS2.recentPlayersClear) await window.CS2.recentPlayersClear();
      } catch (err) {
        console.error('recent clear failed:', err);
      }
      renderRecentPlayers();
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
      let wasViewed = false;
      try {
        const existing = await window.CS2.notesGet(identifier);
        const entry = existing && existing[identifier];
        wasViewed = !!(entry && typeof entry === 'object' && (getEntryViewCount(entry) > 0 || getEntryViews(entry).length > 0));
      } catch (e) {}
      await recordProfileView(identifier, 'input');
      loadNoteForIdentifier(identifier);
      if (/^\d{17}$/.test(identifier) || val.includes('steamcommunity.com')) {
        triggerAutoOpen(identifier, { source: 'input', wasViewed });
      }
    } else {
      loadNoteForIdentifier(identifier);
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
        const nowIso = new Date().toISOString();
        const oldText = typeof oldVal === 'string' ? oldVal : (baseObj.text || '');
        const textHistory = Array.isArray(baseObj.textHistory) ? [...baseObj.textHistory] : [];
        if (oldText !== noteText && oldText) {
          textHistory.push({ at: nowIso, text: oldText });
          while (textHistory.length > 20) textHistory.shift();
        }
        const noteObj = {
          ...baseObj,
          text: noteText,
          lastName: lastN,
          namesHistory: history,
          textHistory,
          updatedAt: nowIso
        };
        if (!noteObj.createdAt) noteObj.createdAt = baseObj.firstViewedAt || nowIso;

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

  function collectNotesForExport(items) {
    const exportData = {};
    Object.keys(items || {}).forEach(key => {
      if (!NOTES_EXCLUDE_KEYS.includes(key)) exportData[key] = items[key];
    });
    return exportData;
  }

  exportBtn.addEventListener('click', async () => {
    let items = {};
    try {
      items = await window.CS2.notesGetAll();
    } catch (e) {
      console.error('notesGetAll failed:', e);
    }
    const exportData = collectNotesForExport(items);
    const content = JSON.stringify(exportData, null, 2);
    window.CS2.saveTextFile('cs2_notes_backup.json', content);
  });

  function csvEscape(value) {
    const s = String(value ?? '');
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  async function exportNotesCsv() {
    let items = {};
    try { items = await window.CS2.notesGetAll(); } catch (e) { console.error('notesGetAll failed:', e); }
    const entries = Object.keys(items)
      .filter(key => !NOTES_EXCLUDE_KEYS.includes(key))
      .map(key => normalizeNoteEntry(key, items[key]))
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    const header = ['steamid', 'lastName', 'note', 'tags', 'createdAt', 'updatedAt', 'firstViewedAt', 'lastViewedAt', 'viewCount', 'pinned'];
    const rows = entries.map(entry => [
      entry.key,
      entry.lastName,
      entry.noteText,
      getMatchedTags(entry.noteText).map(tag => tag.name).join('; '),
      entry.createdAt,
      entry.updatedAt,
      entry.firstViewedAt,
      entry.lastViewedAt,
      entry.viewCount,
      entry.pinned ? '1' : ''
    ].map(csvEscape).join(','));
    const content = '\uFEFF' + [header.join(','), ...rows].join('\r\n');
    window.CS2.saveTextFile('cs2_notes.csv', content);
  }

  async function exportNotesMarkdown() {
    let items = {};
    try { items = await window.CS2.notesGetAll(); } catch (e) { console.error('notesGetAll failed:', e); }
    const entries = Object.keys(items)
      .filter(key => !NOTES_EXCLUDE_KEYS.includes(key))
      .map(key => normalizeNoteEntry(key, items[key]))
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    const mdEscape = (value) => String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
    const lines = [
      '# CS2 Profile Checker — notes',
      '',
      '| SteamID | Nickname | Note | Tags | Updated | Views |',
      '| --- | --- | --- | --- | --- | --- |'
    ];
    entries.forEach(entry => {
      lines.push('| ' + [
        entry.key,
        mdEscape(entry.lastName),
        mdEscape(entry.noteText),
        mdEscape(getMatchedTags(entry.noteText).map(tag => tag.name).join(', ')),
        mdEscape(entry.updatedAt),
        String(entry.viewCount || 0)
      ].join(' | ') + ' |');
    });
    window.CS2.saveTextFile('cs2_notes.md', lines.join('\n') + '\n');
  }

  if (exportCsvBtn) exportCsvBtn.addEventListener('click', exportNotesCsv);
  if (exportMdBtn) exportMdBtn.addEventListener('click', exportNotesMarkdown);

  function parseImportText(text) {
    const imported = JSON.parse(text);
    if (!imported || typeof imported !== 'object' || Array.isArray(imported)) return null;
    const notes = {};
    Object.entries(imported).forEach(([key, value]) => {
      if (!NOTES_EXCLUDE_KEYS.includes(key)) notes[key] = value;
    });
    return notes;
  }

  function applyImportText(text) {
    const dict = i18n[currentLang] || i18n.ru;
    let notes = null;
    try {
      notes = parseImportText(text);
    } catch (err) {
      alert(dict.importError);
      return;
    }
    if (!notes) {
      alert(dict.invalidBackup);
      return;
    }
    pendingImportData = notes;
    const count = Object.keys(notes).length;
    if (importPreviewInfo) {
      importPreviewInfo.textContent = (dict.importPreviewInfo || 'Найдено заметок: {n}.').replace('{n}', String(count));
    }
    if (importPreviewModal) importPreviewModal.classList.remove('hidden');
  }

  async function commitImport(mode) {
    if (!pendingImportData) return;
    const dict = i18n[currentLang] || i18n.ru;
    try {
      if (mode === 'replace') {
        let current = {};
        try { current = await window.CS2.notesGetAll(); } catch (e) {}
        for (const key of Object.keys(current || {})) {
          if (!NOTES_EXCLUDE_KEYS.includes(key)) await window.CS2.notesRemove(key);
        }
      }
      await window.CS2.notesSetMany(pendingImportData);
      pendingImportData = null;
      if (importPreviewModal) importPreviewModal.classList.add('hidden');
      alert(mode === 'replace' ? (dict.importReplaced || dict.importedSuccess) : dict.importedSuccess);
      const identifier = await resolveToSteamID64(profileInput.value);
      loadNoteForIdentifier(identifier);
      if (allNotesModal && !allNotesModal.classList.contains('hidden')) renderNotesList(modalSearchInput.value);
    } catch (err) {
      console.error('import failed:', err);
      alert(dict.importError);
    }
  }

  function closeImportPreview() {
    pendingImportData = null;
    if (importPreviewModal) importPreviewModal.classList.add('hidden');
  }

  if (importMergeBtn) importMergeBtn.addEventListener('click', () => commitImport('merge'));
  if (importReplaceBtn) importReplaceBtn.addEventListener('click', () => commitImport('replace'));
  if (importCancelBtn) importCancelBtn.addEventListener('click', closeImportPreview);
  if (closeImportPreviewBtn) closeImportPreviewBtn.addEventListener('click', closeImportPreview);

  importBtn.addEventListener('click', async () => {
    if (window.CS2 && window.CS2.isTauri) {
      const text = await window.CS2.loadTextFile();
      if (text) applyImportText(text);
    } else {
      importFileInput.click();
    }
  });

  importFileInput.addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      applyImportText(String(e.target.result || ''));
      importFileInput.value = '';
    };
    reader.readAsText(file);
  });

  function normalizeNoteEntry(key, rawItem) {
    let noteText = '';
    let lastName = '';
    let history = [];
    let views = [];
    let viewCount = 0;
    let lastViewedAt = '';
    let firstViewedAt = '';
    let updatedAt = '';
    let createdAt = '';
    let pinned = false;
    let textHistory = [];
    if (typeof rawItem === 'string') {
      noteText = rawItem;
    } else if (rawItem && typeof rawItem === 'object') {
      noteText = rawItem.text || '';
      lastName = rawItem.lastName || '';
      history = Array.isArray(rawItem.namesHistory) ? rawItem.namesHistory : [];
      views = getEntryViews(rawItem);
      viewCount = getEntryViewCount(rawItem);
      lastViewedAt = rawItem.lastViewedAt || (views.length ? views[views.length - 1].at : '');
      firstViewedAt = rawItem.firstViewedAt || (views.length ? views[0].at : '');
      updatedAt = rawItem.updatedAt || '';
      createdAt = rawItem.createdAt || firstViewedAt || updatedAt || '';
      pinned = !!rawItem.pinned;
      textHistory = Array.isArray(rawItem.textHistory)
        ? rawItem.textHistory.filter(item => item && typeof item === 'object')
        : [];
    }
    return { key, rawItem, noteText, lastName, history, views, viewCount, lastViewedAt, firstViewedAt, updatedAt, createdAt, pinned, textHistory };
  }

  function entryHasViews(entry) {
    return entry.viewCount > 0 || (entry.views && entry.views.length > 0);
  }

  function getMatchedTags(text) {
    const lower = String(text || '').toLowerCase();
    if (!lower.trim()) return [];
    return (customTags || []).filter(tag => tag && tag.name && lower.includes(String(tag.name).toLowerCase()));
  }

  function getDominantTagColor(text) {
    const tags = getMatchedTags(text);
    let best = '';
    let bestRank = NOTE_TAG_PRIORITY.length;
    tags.forEach(tag => {
      const color = NOTE_TAG_PRIORITY.includes(tag.color) ? tag.color : 'info';
      const rank = NOTE_TAG_PRIORITY.indexOf(color);
      if (rank < bestRank) {
        bestRank = rank;
        best = color;
      }
    });
    return best;
  }

  function saveNotesPrefs() {
    try { localStorage.setItem('cs2pc_notes_prefs', JSON.stringify(notesPrefs)); } catch (e) {}
  }

  function saveLivePrefs() {
    try { localStorage.setItem('cs2pc_live_prefs', JSON.stringify({ filter: liveFilter, sort: liveSort })); } catch (e) {}
  }

  function applyAppearance() {
    document.body.classList.toggle('theme-light', currentTheme === 'light');
    document.body.style.zoom = String(currentScale / 100);
  }

  function setSelectOptionText(selectEl, value, text) {
    if (!selectEl) return;
    const option = Array.from(selectEl.options).find(opt => opt.value === value);
    if (option) option.textContent = text;
  }

  function applySelectOptionLabels(dict) {
    setSelectOptionText(notesSortSelect, 'updatedAt', dict.notesSortUpdatedAt || 'По свежести');
    setSelectOptionText(notesSortSelect, 'name', dict.notesSortName || 'По нику');
    setSelectOptionText(notesSortSelect, 'lastViewedAt', dict.notesSortLastViewed || 'По последнему просмотру');
    setSelectOptionText(notesSortSelect, 'firstViewedAt', dict.notesSortFirstViewed || 'По первому просмотру');
    setSelectOptionText(notesSortSelect, 'viewCount', dict.notesSortViewCount || 'По числу просмотров');
    setSelectOptionText(notesSortSelect, 'steamid', dict.notesSortSteamId || 'По SteamID');
    setSelectOptionText(notesSortSelect, 'createdAt', dict.notesSortCreatedAt || 'По дате добавления');
    setSelectOptionText(notesStatusFilter, 'all', dict.notesStatusAll || 'Все');
    setSelectOptionText(notesStatusFilter, 'viewed', dict.notesStatusViewed || 'Просмотренные');
    setSelectOptionText(notesStatusFilter, 'unviewed', dict.notesStatusUnviewed || 'Непросмотренные');
    setSelectOptionText(notesStatusFilter, 'views3', dict.notesStatusViews3 || '3+ просмотров');
    setSelectOptionText(notesPeriodFilter, 'all', dict.notesPeriodAll || 'За всё время');
    setSelectOptionText(notesPeriodFilter, 'today', dict.notesPeriodToday || 'Сегодня');
    setSelectOptionText(notesPeriodFilter, 'week', dict.notesPeriodWeek || '7 дней');
    setSelectOptionText(notesPeriodFilter, 'month', dict.notesPeriodMonth || '30 дней');
    setSelectOptionText(recentSortSelect, 'time', dict.recentSortTime || 'По времени');
    setSelectOptionText(recentSortSelect, 'name', dict.recentSortName || 'По имени');
    setSelectOptionText(liveFilterSelect, 'all', dict.liveFilterAll || 'Все игроки');
    setSelectOptionText(liveFilterSelect, 'noted', dict.liveFilterNoted || 'С заметками');
    setSelectOptionText(liveFilterSelect, 'danger', dict.liveFilterDanger || 'Опасные');
    setSelectOptionText(liveSortSelect, 'default', dict.liveSortDefault || 'По умолчанию');
    setSelectOptionText(liveSortSelect, 'name', dict.liveSortName || 'По имени');
    setSelectOptionText(liveSortSelect, 'noted', dict.liveSortNoted || 'Сначала с заметками');
    setSelectOptionText(themeSelect, 'dark', dict.themeDark || 'Тёмная');
    setSelectOptionText(themeSelect, 'light', dict.themeLight || 'Светлая');
    if (notesBulkDeleteBtn) notesBulkDeleteBtn.textContent = dict.notesBulkDelete || 'Удалить';
    if (notesBulkTagBtn) notesBulkTagBtn.textContent = dict.notesBulkTagAdd || '+ тег';
    if (notesBulkClearBtn) notesBulkClearBtn.textContent = dict.notesBulkClear || 'Снять';
    if (recentClearBtn) recentClearBtn.textContent = dict.recentClearBtn || 'Очистить';
    if (notesSortDirBtn) notesSortDirBtn.title = notesPrefs.dir === 'asc' ? (dict.notesSortDirAsc || '') : (dict.notesSortDirDesc || '');
  }

  function updateNotesSortDirButton() {
    if (notesSortDirBtn) notesSortDirBtn.textContent = notesPrefs.dir === 'asc' ? '↑' : '↓';
  }

  function refreshNotesTagFilter() {
    const dict = i18n[currentLang] || i18n.ru;
    if (notesTagFilter) {
      const current = notesPrefs.tag || 'all';
      notesTagFilter.innerHTML = '';
      const addOption = (value, text) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = text;
        notesTagFilter.appendChild(option);
      };
      addOption('all', dict.notesTagAll || 'Все теги');
      addOption('__none__', dict.notesTagNone || 'Без тега');
      (customTags || []).forEach(tag => addOption(tag.name, tag.name));
      notesTagFilter.value = Array.from(notesTagFilter.options).some(opt => opt.value === current) ? current : 'all';
      if (notesTagFilter.value !== current) {
        notesPrefs.tag = 'all';
        saveNotesPrefs();
      }
    }
    if (notesBulkTagSelect) {
      const bulkCurrent = notesBulkTagSelect.value;
      notesBulkTagSelect.innerHTML = '';
      (customTags || []).forEach(tag => {
        const option = document.createElement('option');
        option.value = tag.name;
        option.textContent = tag.name;
        notesBulkTagSelect.appendChild(option);
      });
      if (bulkCurrent && Array.from(notesBulkTagSelect.options).some(opt => opt.value === bulkCurrent)) {
        notesBulkTagSelect.value = bulkCurrent;
      }
    }
  }

  function syncNotesFilterControls() {
    if (notesSortSelect) notesSortSelect.value = notesPrefs.sort || 'updatedAt';
    if (notesStatusFilter) notesStatusFilter.value = notesPrefs.status || 'all';
    if (notesPeriodFilter) notesPeriodFilter.value = notesPrefs.period || 'all';
    if (notesFavFilter) notesFavFilter.checked = !!notesPrefs.favOnly;
    refreshNotesTagFilter();
    updateNotesSortDirButton();
  }

  function parseNotesQuery(query) {
    const result = { text: '', tags: [], viewed: null, pinned: null, aka: null, source: '' };
    const tokens = String(query || '').trim().split(/\s+/).filter(Boolean);
    const textParts = [];
    tokens.forEach(token => {
      const lower = token.toLowerCase();
      if (lower.startsWith('tag:')) {
        const value = lower.slice(4);
        if (value) result.tags.push(value);
      } else if (lower.startsWith('viewed:')) {
        const value = lower.slice(7);
        if (value === 'yes' || value === '1' || value === 'true') result.viewed = true;
        else if (value === 'no' || value === '0' || value === 'false') result.viewed = false;
      } else if (lower.startsWith('pin:')) {
        const value = lower.slice(4);
        if (value === 'yes' || value === '1' || value === 'true') result.pinned = true;
        else if (value === 'no' || value === '0' || value === 'false') result.pinned = false;
      } else if (lower.startsWith('aka:')) {
        const value = lower.slice(4);
        if (value === 'yes' || value === '1' || value === 'true') result.aka = true;
        else if (value === 'no' || value === '0' || value === 'false') result.aka = false;
      } else if (lower.startsWith('source:')) {
        result.source = lower.slice(7);
      } else {
        textParts.push(token);
      }
    });
    result.text = textParts.join(' ').toLowerCase();
    return result;
  }

  function entryMatchesTagFilter(entry, filterTag) {
    if (!filterTag || filterTag === 'all') return true;
    const tags = getMatchedTags(entry.noteText);
    if (filterTag === '__none__') return tags.length === 0;
    return tags.some(tag => tag.name === filterTag);
  }

  function entryMatchesPeriod(entry, period) {
    if (!period || period === 'all') return true;
    const iso = entry.updatedAt || entry.lastViewedAt || entry.createdAt;
    if (!iso) return false;
    const time = new Date(iso).getTime();
    if (isNaN(time)) return false;
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    if (period === 'today') {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      return time >= start.getTime();
    }
    if (period === 'week') return now - time <= 7 * day;
    if (period === 'month') return now - time <= 30 * day;
    return true;
  }

  function entryMatchesSearch(entry, parsed) {
    if (parsed.viewed === true && !entryHasViews(entry)) return false;
    if (parsed.viewed === false && entryHasViews(entry)) return false;
    if (parsed.pinned === true && !entry.pinned) return false;
    if (parsed.pinned === false && entry.pinned) return false;
    const hasAka = entry.history.length > 1;
    if (parsed.aka === true && !hasAka) return false;
    if (parsed.aka === false && hasAka) return false;
    if (parsed.source) {
      const lastView = entry.views.length ? entry.views[entry.views.length - 1] : null;
      const source = String((lastView && lastView.source) || '').toLowerCase();
      if (source !== parsed.source) return false;
    }
    if (parsed.tags.length) {
      const tags = getMatchedTags(entry.noteText).map(tag => tag.name.toLowerCase());
      for (const wanted of parsed.tags) {
        if (wanted === 'none' || wanted === '__none__') {
          if (tags.length) return false;
        } else if (!tags.some(name => name.includes(wanted))) {
          return false;
        }
      }
    }
    if (!parsed.text) return true;
    const haystack = [entry.key, entry.noteText, entry.lastName, entry.history.join(' ')].join(' ').toLowerCase();
    return haystack.includes(parsed.text);
  }

  function sortNoteEntries(entries) {
    const dir = notesPrefs.dir === 'asc' ? 1 : -1;
    const sort = notesPrefs.sort || 'updatedAt';
    const compareStr = (a, b) => {
      const left = String(a || '');
      const right = String(b || '');
      if (!left && !right) return 0;
      if (!left) return 1;
      if (!right) return -1;
      return left.localeCompare(right, undefined, { sensitivity: 'base', numeric: true }) * dir;
    };
    entries.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      let result = 0;
      if (sort === 'name') result = compareStr(a.lastName, b.lastName);
      else if (sort === 'updatedAt') result = compareStr(a.updatedAt, b.updatedAt);
      else if (sort === 'lastViewedAt') result = compareStr(a.lastViewedAt, b.lastViewedAt);
      else if (sort === 'firstViewedAt') result = compareStr(a.firstViewedAt, b.firstViewedAt);
      else if (sort === 'createdAt') result = compareStr(a.createdAt, b.createdAt);
      else if (sort === 'steamid') result = compareStr(a.key, b.key);
      else if (sort === 'viewCount') {
        const left = Number(a.viewCount) || 0;
        const right = Number(b.viewCount) || 0;
        if (left !== right) result = (left - right) * dir;
      }
      if (result !== 0) return result;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || String(a.key).localeCompare(String(b.key));
    });
    return entries;
  }

  function appendHighlighted(el, text, query) {
    const str = String(text || '');
    const q = String(query || '').trim();
    if (!q) {
      el.textContent = str;
      return;
    }
    const lower = str.toLowerCase();
    const lowerQ = q.toLowerCase();
    let start = 0;
    let index;
    while ((index = lower.indexOf(lowerQ, start)) !== -1) {
      if (index > start) el.appendChild(document.createTextNode(str.slice(start, index)));
      const mark = document.createElement('mark');
      mark.textContent = str.slice(index, index + q.length);
      el.appendChild(mark);
      start = index + q.length;
    }
    if (start < str.length) el.appendChild(document.createTextNode(str.slice(start)));
  }

  function updateNotesBulkBar() {
    if (!notesBulkBar || !notesBulkLabel) return;
    const dict = i18n[currentLang] || i18n.ru;
    const count = selectedNoteKeys.size;
    notesBulkBar.classList.toggle('hidden', count === 0);
    notesBulkLabel.textContent = (dict.notesBulkSelected || 'Выбрано: {n}').replace('{n}', String(count));
  }

  function renderSnippets() {
    if (snippetButtons) {
      snippetButtons.innerHTML = '';
      noteSnippets.forEach(text => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'snippet-btn';
        btn.textContent = text;
        btn.addEventListener('click', () => {
          const current = playerNote.value.trim();
          playerNote.value = current ? `${current}, ${text}` : text;
          playerNote.dispatchEvent(new Event('input'));
          playerNote.focus();
        });
        snippetButtons.appendChild(btn);
      });
      snippetButtons.classList.toggle('hidden', !noteSnippets.length);
    }
    if (snippetList) {
      snippetList.innerHTML = '';
      noteSnippets.forEach((text, index) => {
        const row = document.createElement('div');
        row.className = 'custom-tag-item';
        const span = document.createElement('span');
        span.className = 'snippet-text';
        span.textContent = text;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'delete-tag-btn';
        del.textContent = '✕';
        del.addEventListener('click', () => {
          noteSnippets.splice(index, 1);
          storage.set({ note_snippets: noteSnippets });
          renderSnippets();
        });
        row.appendChild(span);
        row.appendChild(del);
        snippetList.appendChild(row);
      });
    }
  }

  async function readNoteRaw(key) {
    try {
      const res = await window.CS2.notesGet(key);
      return res && res[key];
    } catch (e) {
      return undefined;
    }
  }

  async function saveNoteEntryText(key, newText) {
    const raw = await readNoteRaw(key);
    const baseObj = (raw && typeof raw === 'object') ? { ...raw } : (typeof raw === 'string' ? { text: raw } : {});
    const oldText = typeof raw === 'string' ? raw : (baseObj.text || '');
    const text = String(newText ?? '');
    const now = new Date().toISOString();
    const textHistory = Array.isArray(baseObj.textHistory) ? [...baseObj.textHistory] : [];
    if (oldText !== text && oldText) {
      textHistory.push({ at: now, text: oldText });
      while (textHistory.length > 20) textHistory.shift();
    }
    const updated = { ...baseObj, text, textHistory, updatedAt: now };
    if (!updated.createdAt) updated.createdAt = baseObj.createdAt || baseObj.firstViewedAt || now;
    await window.CS2.notesSet(key, updated);
    return updated;
  }

  async function togglePinEntry(key) {
    const raw = await readNoteRaw(key);
    if (raw === undefined) return;
    const baseObj = (raw && typeof raw === 'object') ? { ...raw } : (typeof raw === 'string' ? { text: raw } : {});
    baseObj.pinned = !baseObj.pinned;
    await window.CS2.notesSet(key, baseObj);
  }

  async function deleteNoteEntry(key) {
    const raw = await readNoteRaw(key);
    const hasViews = raw && typeof raw === 'object' && entryHasViews(normalizeNoteEntry(key, raw));
    if (hasViews) {
      const updated = { ...raw, text: '', updatedAt: new Date().toISOString() };
      await window.CS2.notesSet(key, updated);
    } else {
      await window.CS2.notesRemove(key);
    }
    selectedNoteKeys.delete(key);
    if (currentProfileIdentifier === key) {
      playerNote.value = '';
      noteStatus.textContent = (i18n[currentLang] || i18n.ru).deletedStatus || 'Удалено';
    }
  }

  async function openNoteProfile(key) {
    allNotesModal.classList.add('hidden');
    profileTabBtn.click();
    const url = `https://steamcommunity.com/profiles/${key}`;
    profileInput.value = url;
    errorMsg.classList.add('hidden');
    profileInput.classList.remove('error');
    await processInputAndLoad(url, false, 'input');
  }

  function openNoteTrackers(key) {
    const urls = getEnabledTrackerUrls(key);
    if (urls.length) {
      openTrackerUrlsInOverlay(urls);
    } else if (window.CS2 && window.CS2.openTracker) {
      window.CS2.openTracker(`https://steamcommunity.com/profiles/${key}`);
    }
  }

  async function restoreNoteTextHistory(key, index) {
    const raw = await readNoteRaw(key);
    if (!raw || typeof raw !== 'object') return;
    const history = Array.isArray(raw.textHistory) ? raw.textHistory : [];
    const item = history[index];
    if (!item || typeof item.text !== 'string') return;
    await saveNoteEntryText(key, item.text);
  }

  function buildNoteCard(entry, dict, parsed) {
    const { key, noteText, lastName, history, views, viewCount, lastViewedAt, updatedAt, pinned, textHistory } = entry;
    const itemEl = document.createElement('div');
    itemEl.className = 'note-item' + (pinned ? ' pinned' : '') + (selectedNoteKeys.has(key) ? ' selected' : '');
    const color = getDominantTagColor(noteText);
    if (color) itemEl.setAttribute('data-color', color);

    const head = document.createElement('div');
    head.className = 'note-item-head';

    const selectBox = document.createElement('input');
    selectBox.type = 'checkbox';
    selectBox.className = 'note-select';
    selectBox.checked = selectedNoteKeys.has(key);
    selectBox.addEventListener('change', () => {
      if (selectBox.checked) selectedNoteKeys.add(key);
      else selectedNoteKeys.delete(key);
      itemEl.classList.toggle('selected', selectBox.checked);
      updateNotesBulkBar();
    });
    head.appendChild(selectBox);

    const idDiv = document.createElement('div');
    idDiv.className = 'note-item-id';
    const keySpan = document.createElement('span');
    appendHighlighted(keySpan, key, parsed.text);
    idDiv.appendChild(keySpan);
    if (lastName) {
      const nameSpan = document.createElement('span');
      nameSpan.className = 'note-item-name';
      appendHighlighted(nameSpan, `(${lastName})`, parsed.text);
      idDiv.appendChild(nameSpan);
    }
    head.appendChild(idDiv);

    const actions = document.createElement('div');
    actions.className = 'note-item-actions';
    const addAction = (label, title, handler, extraClass) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'note-action-btn' + (extraClass ? ' ' + extraClass : '');
      btn.textContent = label;
      btn.title = title;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        handler();
      });
      actions.appendChild(btn);
      return btn;
    };
    addAction(pinned ? '★' : '☆', pinned ? dict.noteUnpinned : dict.notePinned, async () => {
      await togglePinEntry(key);
      renderNotesList(modalSearchInput.value, { keepScroll: true });
    }, pinned ? 'pin active' : 'pin');
    addAction('✏', dict.noteEdit, () => {
      editingNoteKey = editingNoteKey === key ? null : key;
      renderNotesList(modalSearchInput.value, { keepScroll: true });
    });
    addAction('📋', dict.noteCopyId, async () => {
      try { await window.CS2.writeClipboard(key); } catch (e) {}
    });
    addAction('👤', dict.noteOpenProfile, () => openNoteProfile(key));
    addAction('🔗', dict.noteOpenTrackers, () => openNoteTrackers(key));
    addAction('🗑', dict.noteDelete, async () => {
      await deleteNoteEntry(key);
      renderNotesList(modalSearchInput.value, { keepScroll: true });
    }, 'danger');
    head.appendChild(actions);
    itemEl.appendChild(head);

    const badges = document.createElement('div');
    badges.className = 'note-item-badges';
    getMatchedTags(noteText).forEach(tag => {
      const badge = document.createElement('span');
      badge.className = 'tag-badge';
      badge.setAttribute('data-color', tag.color || 'info');
      badge.textContent = tag.name;
      badges.appendChild(badge);
    });
    if (updatedAt) {
      const span = document.createElement('span');
      span.className = 'note-date';
      span.textContent = (dict.noteChangedAt || 'Изменено: {date}').replace('{date}', formatViewDate(updatedAt));
      badges.appendChild(span);
    }
    if (viewCount > 0 && lastViewedAt) {
      const span = document.createElement('span');
      span.className = 'note-date';
      let text = (dict.noteViewedAt || 'Просмотрен: {date}').replace('{date}', formatViewDate(lastViewedAt));
      if (viewCount > 1) text += currentLang === 'en' ? ` (${viewCount}×)` : ` (${viewCount} раз)`;
      span.textContent = text;
      badges.appendChild(span);
    }
    if (badges.childElementCount) itemEl.appendChild(badges);

    if (editingNoteKey === key) {
      const editor = document.createElement('textarea');
      editor.className = 'note-item-editor';
      editor.rows = 3;
      editor.value = noteText;
      const saveEditingNote = async () => {
        await saveNoteEntryText(key, editor.value);
        editingNoteKey = null;
        renderNotesList(modalSearchInput.value, { keepScroll: true });
      };
      editor.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          saveEditingNote();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          editingNoteKey = null;
          renderNotesList(modalSearchInput.value, { keepScroll: true });
        }
      });
      const editRow = document.createElement('div');
      editRow.className = 'note-edit-row';
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'note-edit-btn save';
      saveBtn.textContent = dict.noteSave || 'Сохранить';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'note-edit-btn';
      cancelBtn.textContent = dict.noteCancel || 'Отмена';
      saveBtn.addEventListener('click', (e) => { e.stopPropagation(); saveEditingNote(); });
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        editingNoteKey = null;
        renderNotesList(modalSearchInput.value, { keepScroll: true });
      });
      editRow.appendChild(saveBtn);
      editRow.appendChild(cancelBtn);
      itemEl.appendChild(editor);
      itemEl.appendChild(editRow);
      setTimeout(() => editor.focus(), 0);
    } else if (noteText.trim()) {
      const textDiv = document.createElement('div');
      textDiv.className = 'note-item-text';
      appendHighlighted(textDiv, noteText, parsed.text);
      itemEl.appendChild(textDiv);
    } else if (notesListMode === 'viewed') {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'note-item-text note-item-empty';
      emptyDiv.textContent = '—';
      itemEl.appendChild(emptyDiv);
    }

    if (history.length > 1) {
      const akaDiv = document.createElement('div');
      akaDiv.className = 'note-item-aka';
      akaDiv.textContent = `📜 AKA: ${history.join(' ➔ ')}`;
      itemEl.appendChild(akaDiv);
    }

    if (viewCount > 0 && notesListMode === 'viewed' && views.length) {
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

    if (textHistory.length > 1) {
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'note-history-toggle';
      toggleBtn.textContent = (dict.noteHistory || 'История ({n})').replace('{n}', String(textHistory.length));
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (expandedHistoryKeys.has(key)) expandedHistoryKeys.delete(key);
        else expandedHistoryKeys.add(key);
        renderNotesList(modalSearchInput.value, { keepScroll: true });
      });
      itemEl.appendChild(toggleBtn);
      if (expandedHistoryKeys.has(key)) {
        const historyDiv = document.createElement('div');
        historyDiv.className = 'note-history-list';
        textHistory.forEach((item, idx) => {
          if (!item || typeof item !== 'object') return;
          const row = document.createElement('div');
          row.className = 'note-history-row';
          const info = document.createElement('div');
          info.className = 'note-history-info';
          info.textContent = `${formatViewDate(item.at)}: ${item.text || ''}`.slice(0, 300);
          const restoreBtn = document.createElement('button');
          restoreBtn.type = 'button';
          restoreBtn.className = 'note-history-restore';
          restoreBtn.textContent = dict.noteRestore || 'Откатить';
          restoreBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            await restoreNoteTextHistory(key, idx);
            renderNotesList(modalSearchInput.value, { keepScroll: true });
          });
          row.appendChild(info);
          row.appendChild(restoreBtn);
          historyDiv.appendChild(row);
        });
        itemEl.appendChild(historyDiv);
      }
    }

    itemEl.addEventListener('click', (e) => {
      if (e.target.closest('button, input, textarea, select, a, label')) return;
      openNoteProfile(key);
    });
    return itemEl;
  }

  async function renderNotesList(filterQuery = '', opts = {}) {
    if (!notesListContainer) return;
    const keepScroll = !!opts.keepScroll;
    if (keepScroll) noteListScrollTop = notesListContainer.scrollTop;
    notesListContainer.innerHTML = '';
    const dict = i18n[currentLang] || i18n.ru;

    let items = {};
    try {
      items = await window.CS2.notesGetAll();
    } catch (e) {
      console.error('notesGetAll failed:', e);
    }

    const allEntries = Object.keys(items)
      .filter(key => !NOTES_EXCLUDE_KEYS.includes(key))
      .map(key => normalizeNoteEntry(key, items[key]));
    const tabEntries = allEntries.filter(entry => notesListMode === 'viewed'
      ? entryHasViews(entry)
      : entry.noteText.trim().length > 0);
    const parsed = parseNotesQuery(filterQuery);
    const entries = tabEntries.filter(entry => {
      if (!entryMatchesTagFilter(entry, notesPrefs.tag)) return false;
      if (notesPrefs.status === 'viewed' && !entryHasViews(entry)) return false;
      if (notesPrefs.status === 'unviewed' && entryHasViews(entry)) return false;
      if (notesPrefs.status === 'views3' && (Number(entry.viewCount) || 0) < 3) return false;
      if (!entryMatchesPeriod(entry, notesPrefs.period)) return false;
      if (notesPrefs.favOnly && !entry.pinned) return false;
      if (!entryMatchesSearch(entry, parsed)) return false;
      return true;
    });
    sortNoteEntries(entries);

    if (notesCountLabel) {
      notesCountLabel.textContent = (dict.notesCountShown || 'Показано {shown} из {total}')
        .replace('{shown}', String(entries.length))
        .replace('{total}', String(tabEntries.length));
    }
    updateNotesBulkBar();

    if (entries.length === 0) {
      const hasFilters = !!(filterQuery.trim() || notesPrefs.tag !== 'all' || notesPrefs.status !== 'all' || notesPrefs.period !== 'all' || notesPrefs.favOnly);
      const emptyText = hasFilters
        ? (dict.notesNoMatch || 'Ничего не найдено по фильтрам')
        : (notesListMode === 'viewed'
          ? (dict.noViewedFound || 'Просмотренных профилей пока нет')
          : (dict.noNotesFound || 'Заметки не найдены'));
      notesListContainer.innerHTML = `<div class="no-notes">${emptyText}</div>`;
      if (keepScroll) notesListContainer.scrollTop = 0;
      return;
    }

    entries.forEach(entry => {
      notesListContainer.appendChild(buildNoteCard(entry, dict, parsed));
    });
    if (keepScroll) notesListContainer.scrollTop = noteListScrollTop;
  }

  function setNotesTabMode(mode) {
    notesListMode = mode === 'viewed' ? 'viewed' : 'notes';
    if (notesTabNotesBtn) notesTabNotesBtn.classList.toggle('active', notesListMode === 'notes');
    if (notesTabViewedBtn) notesTabViewedBtn.classList.toggle('active', notesListMode === 'viewed');
  }

  if (notesSortSelect) {
    notesSortSelect.addEventListener('change', () => {
      notesPrefs.sort = notesSortSelect.value;
      notesPrefs.dir = (notesPrefs.sort === 'name' || notesPrefs.sort === 'steamid') ? 'asc' : 'desc';
      saveNotesPrefs();
      updateNotesSortDirButton();
      renderNotesList(modalSearchInput.value);
    });
  }
  if (notesSortDirBtn) {
    notesSortDirBtn.addEventListener('click', () => {
      notesPrefs.dir = notesPrefs.dir === 'asc' ? 'desc' : 'asc';
      saveNotesPrefs();
      updateNotesSortDirButton();
      renderNotesList(modalSearchInput.value);
    });
  }
  if (notesTagFilter) {
    notesTagFilter.addEventListener('change', () => {
      notesPrefs.tag = notesTagFilter.value;
      saveNotesPrefs();
      renderNotesList(modalSearchInput.value);
    });
  }
  if (notesStatusFilter) {
    notesStatusFilter.addEventListener('change', () => {
      notesPrefs.status = notesStatusFilter.value;
      saveNotesPrefs();
      renderNotesList(modalSearchInput.value);
    });
  }
  if (notesPeriodFilter) {
    notesPeriodFilter.addEventListener('change', () => {
      notesPrefs.period = notesPeriodFilter.value;
      saveNotesPrefs();
      renderNotesList(modalSearchInput.value);
    });
  }
  if (notesFavFilter) {
    notesFavFilter.addEventListener('change', () => {
      notesPrefs.favOnly = notesFavFilter.checked;
      saveNotesPrefs();
      renderNotesList(modalSearchInput.value);
    });
  }
  if (notesResetFiltersBtn) {
    notesResetFiltersBtn.addEventListener('click', () => {
      notesPrefs = { ...notesPrefs, tag: 'all', status: 'all', period: 'all', favOnly: false };
      saveNotesPrefs();
      modalSearchInput.value = '';
      syncNotesFilterControls();
      renderNotesList('');
    });
  }
  if (notesBulkClearBtn) {
    notesBulkClearBtn.addEventListener('click', () => {
      selectedNoteKeys.clear();
      renderNotesList(modalSearchInput.value, { keepScroll: true });
    });
  }
  if (notesBulkDeleteBtn) {
    notesBulkDeleteBtn.addEventListener('click', async () => {
      const keys = Array.from(selectedNoteKeys);
      for (const key of keys) {
        try { await deleteNoteEntry(key); } catch (e) { console.error('bulk delete failed:', e); }
      }
      selectedNoteKeys.clear();
      updateNotesBulkBar();
      renderNotesList(modalSearchInput.value, { keepScroll: true });
    });
  }
  if (notesBulkTagBtn) {
    notesBulkTagBtn.addEventListener('click', async () => {
      const tagName = notesBulkTagSelect && notesBulkTagSelect.value ? notesBulkTagSelect.value : '';
      if (!tagName) return;
      const keys = Array.from(selectedNoteKeys);
      for (const key of keys) {
        const raw = await readNoteRaw(key);
        if (raw === undefined) continue;
        const base = (raw && typeof raw === 'object') ? { ...raw } : (typeof raw === 'string' ? { text: raw } : {});
        const current = base.text || '';
        if (current.toLowerCase().includes(tagName.toLowerCase())) continue;
        const updatedText = current.trim() ? `${current.trim()}, ${tagName}` : tagName;
        try { await saveNoteEntryText(key, updatedText); } catch (e) { console.error('bulk tag failed:', e); }
      }
      renderNotesList(modalSearchInput.value, { keepScroll: true });
    });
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
    syncNotesFilterControls();
    renderNotesList();
    allNotesModal.classList.remove('hidden');
  });

  closeModalBtn.addEventListener('click', () => {
    editingNoteKey = null;
    allNotesModal.classList.add('hidden');
  });

  allNotesModal.addEventListener('click', (e) => {
    if (e.target === allNotesModal) {
      editingNoteKey = null;
      allNotesModal.classList.add('hidden');
    }
  });

  modalSearchInput.addEventListener('input', () => {
    clearTimeout(modalSearchTimer);
    modalSearchTimer = setTimeout(() => {
      renderNotesList(modalSearchInput.value);
    }, 150);
  });

  document.addEventListener('keydown', (e) => {
    if (!allNotesModal || allNotesModal.classList.contains('hidden')) return;
    const active = document.activeElement;
    const inField = active && (active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && active.type !== 'checkbox'));
    if (e.key === 'Escape') {
      if (editingNoteKey) {
        editingNoteKey = null;
        renderNotesList(modalSearchInput.value, { keepScroll: true });
      } else if (modalSearchInput.value) {
        modalSearchInput.value = '';
        renderNotesList('');
      } else {
        allNotesModal.classList.add('hidden');
      }
      e.preventDefault();
      return;
    }
    if (e.key === '/' && !inField) {
      e.preventDefault();
      modalSearchInput.focus();
    }
  });

  // Appearance, snippets, backups and diagnostics settings
  if (themeSelect) {
    themeSelect.addEventListener('change', () => {
      currentTheme = themeSelect.value === 'light' ? 'light' : 'dark';
      storage.set({ theme: currentTheme });
      applyAppearance();
    });
  }
  if (uiScaleSelect) {
    uiScaleSelect.addEventListener('change', () => {
      const scale = Number(uiScaleSelect.value) || 100;
      currentScale = Math.max(50, Math.min(200, scale));
      storage.set({ ui_scale: currentScale });
      applyAppearance();
    });
  }
  if (pauseTrackingCheckbox) {
    pauseTrackingCheckbox.addEventListener('change', () => {
      pauseTracking = pauseTrackingCheckbox.checked;
      storage.set({ pause_tracking: pauseTracking });
      if (pauseTracking) {
        stopGsiPolling();
      } else if (liveTabBtn && liveTabBtn.classList.contains('active')) {
        startGsiPolling();
      }
    });
  }
  if (addSnippetBtn) {
    addSnippetBtn.addEventListener('click', () => {
      const text = (newSnippetInput ? newSnippetInput.value : '').trim();
      if (!text) return;
      noteSnippets.push(text);
      if (newSnippetInput) newSnippetInput.value = '';
      storage.set({ note_snippets: noteSnippets });
      renderSnippets();
    });
  }
  if (restoreBackupBtn) {
    restoreBackupBtn.addEventListener('click', async () => {
      const dict = i18n[currentLang] || i18n.ru;
      if (!confirm(dict.restoreBackupConfirm || 'Заменить заметки из бэкапа?')) return;
      if (restoreBackupStatus) {
        restoreBackupStatus.style.color = '';
        restoreBackupStatus.textContent = '';
      }
      try {
        const res = window.CS2 && window.CS2.notesRestoreBackup ? await window.CS2.notesRestoreBackup() : null;
        if (res) {
          if (restoreBackupStatus) {
            restoreBackupStatus.style.color = '#4cd137';
            restoreBackupStatus.textContent = `✓ ${dict.restoreBackupDone || 'Восстановлено'}`;
          }
          const identifier = await resolveToSteamID64(profileInput.value);
          loadNoteForIdentifier(identifier);
          if (allNotesModal && !allNotesModal.classList.contains('hidden')) renderNotesList(modalSearchInput.value);
        } else if (restoreBackupStatus) {
          restoreBackupStatus.style.color = '#ff6b6b';
          restoreBackupStatus.textContent = dict.restoreBackupEmpty || 'Бэкап не найден';
        }
      } catch (err) {
        if (restoreBackupStatus) {
          restoreBackupStatus.style.color = '#ff6b6b';
          restoreBackupStatus.textContent = String(err || '');
        }
      }
    });
  }
  if (diagOverlayBtn) {
    diagOverlayBtn.addEventListener('click', async () => {
      const dict = i18n[currentLang] || i18n.ru;
      if (diagStatus) {
        diagStatus.style.color = '';
        diagStatus.textContent = dict.diagChecking || 'Проверяю...';
      }
      try {
        const info = window.CS2 && window.CS2.overlayDiagnostics ? await window.CS2.overlayDiagnostics() : null;
        if (!info || !info.cefAvailable) {
          if (diagStatus) {
            diagStatus.style.color = '#ff6b6b';
            diagStatus.textContent = dict.diagOverlayUnavailable || 'Steam CEF недоступен';
          }
          return;
        }
        const text = (dict.diagOverlayOk || 'CEF доступен: целей {targets}, окно {chrome}, профилей {profiles}, трекеров {trackers}')
          .replace('{targets}', String(info.targets || 0))
          .replace('{chrome}', String(info.chromeTargets || 0))
          .replace('{profiles}', String(info.profileTabs || 0))
          .replace('{trackers}', String(info.trackerTabs || 0));
        if (diagStatus) {
          diagStatus.style.color = '#4cd137';
          diagStatus.textContent = '✓ ' + text;
        }
      } catch (err) {
        if (diagStatus) {
          diagStatus.style.color = '#ff6b6b';
          diagStatus.textContent = dict.diagOverlayUnavailable || 'Steam CEF недоступен';
        }
      }
    });
  }
  if (diagLogBtn) {
    diagLogBtn.addEventListener('click', async () => {
      const dict = i18n[currentLang] || i18n.ru;
      if (!diagLog) return;
      if (!diagLog.classList.contains('hidden')) {
        diagLog.classList.add('hidden');
        return;
      }
      try {
        const text = window.CS2 && window.CS2.readAppLogTail ? await window.CS2.readAppLogTail(150) : '';
        diagLog.textContent = text || (dict.diagLogEmpty || 'Журнал пуст');
      } catch (err) {
        diagLog.textContent = String(err || '') || (dict.diagLogEmpty || 'Журнал пуст');
      }
      diagLog.classList.remove('hidden');
    });
  }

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
    if (pauseTracking) {
      gsiIndicator.className = 'gsi-dot disconnected';
      gsiStatusText.textContent = dict.pausedStatus || 'Слежение на паузе';
      return;
    }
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

  async function openProfileFromLive(sid) {
    if (!sid || !/^\d{17}$/.test(String(sid))) return;
    profileTabBtn.click();
    const url = `https://steamcommunity.com/profiles/${sid}`;
    profileInput.value = url;
    errorMsg.classList.add('hidden');
    profileInput.classList.remove('error');
    await processInputAndLoad(url, false, 'match');
  }

  async function renderLiveTeams(players) {
    try {
      players = Array.isArray(players) ? players : [];
      lastGsiPlayers = players;
      const dict = i18n[currentLang] || i18n.ru;
      const steamIds = players.map(p => p.steamid || p.steamId);
      let notesMap = {};
      try {
        notesMap = await window.CS2.notesGet(steamIds);
      } catch (e) {
        console.error('notesGet failed:', e);
      }
      const decorated = players.map(player => {
        const sid = player.steamid || player.steamId;
        const noteData = notesMap ? notesMap[sid] : null;
        const noteText = typeof noteData === 'string' ? noteData : (noteData && typeof noteData === 'object' ? (noteData.text || '') : '');
        const tags = getMatchedTags(noteText);
        const hasNote = !!noteText.trim();
        const hasViews = !!(noteData && typeof noteData === 'object' && (getEntryViewCount(noteData) > 0 || getEntryViews(noteData).length > 0));
        const isDanger = tags.some(tag => tag.color === 'danger');
        return { player, noteData, noteText, tags, hasNote, hasViews, isDanger };
      });
      if (matchSummary) {
        if (decorated.length) {
          const noted = decorated.filter(item => item.hasNote || item.hasViews).length;
          const tagged = decorated.filter(item => item.hasNote).length;
          const danger = decorated.filter(item => item.isDanger).length;
          matchSummary.textContent = (dict.matchSummary || 'Знакомых: {noted} · с заметками: {tagged} · опасных: {danger}')
            .replace('{noted}', String(noted))
            .replace('{tagged}', String(tagged))
            .replace('{danger}', String(danger));
        } else {
          matchSummary.textContent = '';
        }
      }
      let list = decorated;
      if (liveFilter === 'noted') list = list.filter(item => item.hasNote || item.hasViews);
      else if (liveFilter === 'danger') list = list.filter(item => item.isDanger);
      if (liveSort === 'name') {
        list = [...list].sort((a, b) => sanitizeNickname(a.player.name).localeCompare(sanitizeNickname(b.player.name), undefined, { sensitivity: 'base' }));
      } else if (liveSort === 'noted') {
        list = [...list].sort((a, b) => Number(b.hasNote || b.hasViews) - Number(a.hasNote || a.hasViews));
      }
      teamTList.innerHTML = '';
      teamCTList.innerHTML = '';
      const renderTeam = (team, container) => {
        const teamItems = list.filter(item => item.player.team === team);
        if (!teamItems.length) {
          const noNote = document.createElement('div');
          noNote.className = 'no-notes';
          noNote.textContent = (liveFilter !== 'all' || liveSort !== 'default') ? (dict.liveFilterEmpty || '-') : '-';
          container.appendChild(noNote);
          return;
        }
        teamItems.forEach(item => renderPlayerCard(item.player, container, item.noteData));
      };
      renderTeam('T', teamTList);
      renderTeam('CT', teamCTList);
    } catch (e) {
      console.error('GSI Render error:', e);
    }
  }

  function renderPlayerCard(player, container, noteData) {
    try {
      const dict = i18n[currentLang] || i18n.ru;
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
      if (getMatchedTags(rawNoteText).some(tag => tag.color === 'danger')) {
        card.classList.add('has-danger');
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

      if (sid) {
        const profileBtn = document.createElement('button');
        profileBtn.className = 'live-tracker-link live-profile-link';
        profileBtn.textContent = dict.liveProfileBtn || 'Профиль';
        profileBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await openProfileFromLive(sid);
        });
        trackersDiv.appendChild(profileBtn);
      }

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
      '<h2 style="margin:0 0 10px 0;color:#ff9900;font-size:18px;display:flex;align-items:center;gap:8px;">🎯 CS2 Profile Checker <span style="font-size:12px;color:#888;">v1.15.0</span></h2>' +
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
      if (pauseTracking) return;
      const url = payload && payload.url;
      if (!url) return;
      await applyOverlayProfileUrl(url);
    });
  }

});