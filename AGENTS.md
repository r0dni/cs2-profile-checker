> Память проекта: C:\AI\AI-Memory\projects\cs2-profile-checker\_overview.md — читать перед работой.

# Правила проекта CS2 Profile Checker

## 1. Среда выполнения и терминал

- ОС: Windows, оболочка по умолчанию — PowerShell.
- Команды разделяй только через `;` (никогда не используй `&&`).
- Git-команды выполняй последовательно, не параллельно (иначе ломается `.git/index.lock`).

## 2. Git, версии и память — обязательный финал каждой задачи

- **Изменения поведения приложения → версия + пересборка + коммит.** После задачи, которая меняет `src-tauri/`, `ui/`, `gsi/server.js`, `popup.*` или `manifest.json`:
  - Подними версию по SemVer: новая функциональность — **minor** (`1.5.0 → 1.6.0`), исправление/рефакторинг/мелкая правка — **patch** (`1.5.0 → 1.5.1`), несовместимое изменение — **major**.
  - Обнови версию во всех местах сразу: `package.json`, `package-lock.json` (корневая запись и `packages[""]`), `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` (пакет `cs2-profile-checker`), `src-tauri/tauri.conf.json`, бейдж версии в `ui/app.js`.
  - Закрой запущенный `cs2-profile-checker.exe`, пересобери `npm run app:release` и убедись, что появились артефакты с новой версией: `src-tauri/target/release/cs2-profile-checker.exe`, `bundle/msi/*<версия>*.msi`, `bundle/nsis/*<версия>*-setup.exe`.
  - Прогони проверки: `npm run app:check` (если менялся Rust), `node --check` для изменённых JS-файлов (`ui/app.js`, `ui/bridge.js`, `gsi/server.js`, `popup.js`), при необходимости `npm test` (legacy-тесты, 26/26).
- **Только документация/правила** (поведение приложения не меняется) — версию не поднимай, но обнови память и закоммить (`docs: ...`).
- **Память:** обнови `C:\AI\AI-Memory\projects\cs2-profile-checker\` (`_overview.md`, при необходимости `api-and-gsi.md`/`roadmap.md`) и строку проекта в `C:\AI\AI-Memory\_INDEX.md`: версия, HEAD, состояние дерева, что проверено. Если фиксировать нечего — не выдумывай.
- **Коммит:** один финальный коммит в стиле Conventional Commits (`feat(desktop): ...`, `fix: ...`, `docs: ...`); хеш коммита впиши в память. Push — только по явной просьбе пользователя.
- Коммить только относящиеся к задаче файлы; не коммить `node_modules/`, `src-tauri/target/`, `.gigatool/`, `*.log`.

## 3. Архитектура и ограничения

- **Десктоп-приложение (основное): Tauri 2 + Rust + WebView2 (vanilla JS).**
  - UI: `ui/index.html`, `ui/bridge.js`, `ui/app.js`, `ui/styles.css`; только внешние скрипты, без inline-скриптов и inline-обработчиков (`onclick="..."`).
  - Бэкенд: `src-tauri/src/` — `gsi.rs` (GSI-сервер `127.0.0.1:3000`, токен `CS2_CHECKER_TOKEN`; дополнительно локальный `/overlay/notes` GET/POST с CORS только для `https://steamcommunity.com`), `player_info.rs` (Steam XML/FACEIT/Steam API, кэш, дедупликация, пауза 2 с), `overlay.rs` (опрос CEF `127.0.0.1:8080/json/list` каждые 600 мс, отслеживание profile-целей по id, инъекция панели-редактора заметок в страницу профиля Steam через CDP, приём сохранений через `dataset.pendingSave` → `notes.update_text` → `applyAck`), `notes.rs` (заметки в `%LOCALAPPDATA%\cs2-profile-checker\notes.json`, `update_text` сохраняет AKA-историю и обновляет `updatedAt`), `cdp.rs` (CDP-клиент), `commands.rs`, `lib.rs` (окно always-on-top на втором мониторе без перехвата фокуса при автопоказе, трей, хоткей `Ctrl+Shift+F8`, автозапуск, один экземпляр).
  - `commands.rs::open_tracker` открывает страницы в браузере оверлея через CEF/CDP: если та же страница уже открыта (для CS2Tracker — по SteamID в URL), ничего не делает; иначе добавляет соседнюю вкладку trusted-кликом (`Input.dispatchMouseEvent`) по `svg.SVGIcon_Plus` в chrome-цели окна (`createflags=4370`), проверяет viewport новой вкладки (64×24 → trusted-клик по её вкладке в tab strip) и навигирует её без `Page.bringToFront`; фолбэк — synthetic click/`window.open` в profile-цели, `steam://openurl/`, системный браузер. При открытии профиля в оверлее UI автоматически открывает CS2Tracker (каждый новый профиль — новая вкладка).
  - В `src-tauri/tauri.conf.json` не оставлять отладочный `additionalBrowserArgs` (порт CDP) в релизе.
  - Автоопределение профиля в оверлее требует файла `.cef-enable-remote-debugging` в папке Steam и перезапуска Steam.
  - Заметки хранятся в `%LOCALAPPDATA%\cs2-profile-checker\notes.json` (Tauri-команды `notes_get_all`/`notes_set`/`notes_remove`/`notes_set_many`; заметки из старого localStorage переносятся при старте через `migrateLegacyNotes`); панель в оверлее редактирует заметку через CDP-мост приложения (`dataset.pendingSave`/`applyAck`), а не fetch со страницы Steam (её CSP блокирует localhost); настройки и API-ключи — в localStorage WebView2; экспорт/импорт JSON — через `rfd`; журнал — `%LOCALAPPDATA%\cs2-profile-checker\app.log`.
- **Legacy Chrome-расширение (MV3) + Node-сервер:** `popup.*`, `manifest.json`, `gsi/server.js`, `tests/server_test.js`.
  - Запрещены inline-скрипты и inline-обработчики в `popup.html`; логика только в `popup.js`.
  - GSI-сервер на `http://127.0.0.1:3000` (`GSI_PORT`), `POST /` проверяет `auth.token` (`CS2_CHECKER_TOKEN`/`GSI_AUTH_TOKEN`), CORS только для `chrome-extension://` и loopback, лимит тела 2 МБ.
  - Логика GSI: `sessionPlayers` — накопительный кэш, очистка только при смене карты, выходе в меню (`{provider}` без `map`/`round`), таймауте > 60 с или `GET /status`; `lastMapObj` переживает пакеты без `map`.
- Не запускай legacy `gsi/server.js` на порту 3000 одновременно с десктоп-приложением.

## 4. Сборка, запуск и проверка

- `npm run app:check` — `cargo check`; `npm run app:build` — debug; `npm run app:release` — release + MSI/NSIS. Перед сборкой закрой запущенный `cs2-profile-checker.exe`.
- Release exe: `src-tauri/target/release/cs2-profile-checker.exe`; установщики: `src-tauri/target/release/bundle/`.
- Флаги запуска: `--hidden` (старт в трее, для автозапуска), `--no-autostart` (не регистрировать автозапуск, для тестов).
- `npm test` — автотесты legacy GSI-сервера (`tests/server_test.js`).
