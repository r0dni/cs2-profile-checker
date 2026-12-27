<a name="russian"></a>
# CS2 Profile Checker (десктоп-приложение)

Утилита для Counter-Strike 2: локальный GSI-сервер, карточка игрока, заметки и теги, бейджи и быстрые трекеры. Работает в фоне (иконка в трее), окно всегда поверх игры и автоматически показывает карточку игрока, когда в оверлее Steam открывается его профиль.

> Старое Chrome-расширение и Node-сервер остались в репозитории как legacy-вариант (`popup.*`, `manifest.json`, `gsi/server.js`). Основной вариант теперь — десктоп-приложение на Tauri + Rust.

## Возможности

- **Автоперехват профиля из оверлея Steam**: открыл в игре `Tab` → навёл на игрока → иконка «Профиль» → Steam открыл профиль в оверлее → приложение само подставляет игрока и открывается поверх игры.
- **Второй монитор**: если в системе есть второй монитор, окно размещается по центру второго монитора (в том числе при автопоказе из оверлея) и показывается без перехвата фокуса у игры.
- **Авто-открытие CS2Tracker**: при открытии нового профиля в оверлее Steam страница CS2Tracker автоматически открывается новой вкладкой в том же окне браузера оверлея; если вкладка CS2Tracker для этого профиля уже открыта, она не перезагружается и дубликат не создаётся.
- **Заметки в оверлее**: в страницу Steam-профиля в оверлее добавляется плавающая панель CS2 Profile Checker с редактором заметки (textarea, кнопка «Сохранить» / Ctrl+Enter, статус сохранения), историей имён (AKA) и временем обновления; панель сворачивается, сохраняет заметку в `notes.json` через приложение и автоматически обновляется при изменении заметки.
- **Live-матч**: CS2 отправляет GSI на `127.0.0.1:3000`; показываются карта, счёт, команды и ростер (в обычной игре — свой и наблюдаемый игрок).
- **Заметки и теги**: сохраняются локально; экспорт/импорт JSON (перенос заметок из старого расширения).
- **Бейджи**: приватность, VAC/Game Ban, год аккаунта, часы CS2, FACEIT (если заданы API-ключи).
- **Трекеры**: Steam, CSTracker, CS2Tracker, Faceit Finder, CSStats. Страницы открываются в браузере оверлея Steam через CEF/CDP; если окно оверлея недоступно — откат в `steam://openurl/` и обычный браузер.
- **Удобство**: окно всегда поверх игры, глобальная горячая клавиша `Ctrl+Shift+F8` (показать/скрыть), закрытие окна прячет его в трей, автозапуск в release-сборке.

## Требования

- Windows 10/11 x64, WebView2 Runtime (в Windows 11 уже установлен).
- Steam с включённым оверлеем и CS2.
- **Для автоопределения профиля в оверлее** в папке Steam (`C:\Program Files (x86)\Steam\`) должен лежать пустой файл `.cef-enable-remote-debugging`, после чего Steam нужно перезапустить. Без этого файла приложение всё равно работает (ввод SteamID/ссылки, ростер, заметки), но автоматический перехват профиля отключён.
- Конфиг GSI `gsi/gamestate_integration_cs2checker.cfg` скопировать в `...\Counter-Strike Global Offensive\game\csgo\cfg\` (кнопка скачивания конфига есть в интерфейсе). Node-сервер запускать не нужно: приложение поднимает GSI-сервер само. Если порт 3000 занят старым сервером, его нужно остановить.

## Сборка и запуск

```bash
npm install
npm run app:check      # cargo check Rust-бэкенда
npm run app:build      # debug-сборка без установщика
npm run app:release    # release-сборка + установщик (NSIS/MSI)
```

- Debug exe: `src-tauri/target/debug/cs2-profile-checker.exe`
- Release exe: `src-tauri/target/release/cs2-profile-checker.exe`
- Установщик: `src-tauri/target/release/bundle/`

Для сборки нужны Rust (stable) и Visual Studio Build Tools (C++). Запущенный exe перед пересборкой нужно закрыть.

Флаги запуска: `--hidden` — старт без показа окна (используется автозапуском), `--no-autostart` — не регистрировать автозапуск (удобно для тестового запуска).

## Где хранятся данные

- Заметки — в `%LOCALAPPDATA%\cs2-profile-checker\notes.json` (старые заметки из localStorage переносятся автоматически при первом запуске). Настройки и API-ключи — в localStorage WebView2. Экспорт/импорт — кнопками в интерфейсе.
- Перенос из старого расширения: «Экспорт» в расширении → «Импорт» в десктоп-приложении.
- Журнал приложения: `%LOCALAPPDATA%\cs2-profile-checker\app.log`.

## Структура

- `ui/` — интерфейс: `index.html`, `bridge.js` (мост к Tauri), `app.js`, `styles.css`, `icons/`.
- `src-tauri/` — Rust-бэкенд: `src/gsi.rs` (GSI-сервер), `src/player_info.rs` (Steam/FACEIT/кэш), `src/overlay.rs` (мониторинг профиля в оверлее через CEF/CDP и панель заметок), `src/notes.rs` (хранилище заметок `notes.json`), `src/cdp.rs` (CDP-клиент), `src/commands.rs`, `src/lib.rs`.
- `gsi/` — GSI-конфиг и legacy Node-сервер; `popup.*`, `manifest.json` — legacy Chrome-расширение.
- `tests/` — автотесты legacy Node-сервера (`node tests/server_test.js`).

---

<a name="english"></a>
# CS2 Profile Checker (desktop app)

A Counter-Strike 2 companion: local GSI server, player card, notes/tags, profile badges and quick trackers. It runs in the tray, stays on top of the game and automatically opens the player card when a Steam profile page is opened in the Steam overlay.

The old Chrome extension and Node server remain as a legacy option (`popup.*`, `manifest.json`, `gsi/server.js`).

## Highlights

- **Steam overlay auto-detection**: press `Tab` in game → hover a player → click the profile icon → the app picks up the Steam profile URL from the overlay and opens the player card on top of the game.
- **Second monitor**: when a second monitor is present, the window is centered on it (including when auto-shown from the overlay) without stealing focus from the game.
- **CS2Tracker auto-open**: opening a new profile in the Steam overlay automatically opens CS2Tracker in a new tab in the same overlay browser window; if the CS2Tracker tab for that profile is already open, it is left untouched (no reload, no duplicate).
- **Notes in the overlay**: a floating CS2 Profile Checker panel is injected into the Steam profile page with a note editor (textarea, Save button / Ctrl+Enter, save status), nickname history (AKA) and update time; it can be collapsed, saves the note to `notes.json` through the desktop app and updates automatically when the note changes.
- **Live match** via CS2 GSI (`127.0.0.1:3000`), powered by the built-in Rust server.
- **Notes, tags, nickname history**, JSON export/import (migrate notes from the old extension).
- **Badges**: privacy, VAC/Game Ban, account year, CS2 hours, FACEIT (with optional API keys).
- **Trackers** open in the Steam overlay browser via CEF/CDP (fallback: `steam://openurl/`, then default browser).
- Tray icon, global hotkey `Ctrl+Shift+F8`, always-on-top window, autostart in release builds.

## Requirements

- Windows 10/11 x64 with WebView2 Runtime, Steam overlay enabled, CS2.
- For overlay auto-detection, create an empty file `.cef-enable-remote-debugging` in the Steam folder (e.g. `C:\Program Files (x86)\Steam\`) and restart Steam.
- Copy `gsi/gamestate_integration_cs2checker.cfg` into `...\Counter-Strike Global Offensive\game\csgo\cfg\`. Do not run `gsi/server.js` at the same time — the desktop app starts its own server on port 3000.

## Build & run

```bash
npm install
npm run app:check      # cargo check
npm run app:build      # debug build (no installer)
npm run app:release    # release build + installer
```

Release exe: `src-tauri/target/release/cs2-profile-checker.exe`; installer: `src-tauri/target/release/bundle/`.

Launch flags: `--hidden` (start in tray), `--no-autostart` (skip registering autostart, for tests).

---

**Developer:** Rodni (`@r0dni`) · **License:** MIT
