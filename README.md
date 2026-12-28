<a name="russian"></a>
# CS2 Profile Checker

Десктоп-помощник для Counter-Strike 2: компактное окно поверх игры, локальный GSI-сервер, панель заметок в оверлее Steam, быстрые теги, история просмотров, недавние игроки, FACEIT/Steam-бейджи и синхронизация заметок с Яндекс.Диском.

Актуальная версия: **1.14.0**. Основное приложение — **Tauri 2 + Rust + WebView2**. В репозитории также остаётся legacy Chrome-расширение и Node-сервер (`popup.*`, `manifest.json`, `gsi/server.js`) — для старых пользователей и тестов.

## Возможности

- **Автоперехват профиля в оверлее Steam**: при открытии страницы профиля в оверлее приложение автоматически определяет игрока и показывает его карточку; на втором мониторе окно открывается по центру и не забирает фокус у игры.
- **Авто-открытие трекеров в фоне**: в настройках включаются CSTracker, CS2Tracker, Faceit Finder и/или CSStats. При открытии профиля выбранные сайты открываются новыми вкладками в браузере оверлея, но **активной остаётся вкладка профиля** — трекер загружается в фоновой вкладке и не переключает пользователя на себя. Уже открытые страницы не дублируются.
- **Панель заметок в профиле Steam**: плавающая панель с заметкой, быстрыми тегами, историей ников (AKA), статусом сохранения и сворачиванием. Сохранение — кнопкой или `Ctrl+Enter`.
- **Недавние игроки**: кнопка «Недавние» или иконка `👥` в шапке открывает список до 20 игроков. Плашки показывают ник, время, источник, режим/карту и превью заметки; клик открывает профиль в приложении. Список общий для всех игровых режимов и сохраняется локально.
- **Живой матч (GSI)**: карта, счёт, команды и ростер. В обычной игре CS2 часто присылает только своего/наблюдаемого игрока; если приходит `allplayers`, показывается полный ростер.
- **Заметки, теги и история просмотров**: заметки, даты и источники просмотров, счётчик просмотров, никнеймы и быстрые теги. Есть экспорт/импорт JSON и перенос заметок из старого расширения.
- **Бейджи игрока**: приватность, VAC/Game Ban, год аккаунта, часы CS2, FACEIT (уровень/ELO/winrate). FACEIT-бейдж и детальные баны/часы требуют соответствующих API-ключей; без них приложение работает в базовом режиме.
- **Яндекс.Диск**: синхронизация заметок, истории просмотров, никнеймов и тегов в папку приложения на Диске (`Приложения/CS2 Profile Checker`) или в `disk:/CS2 Profile Checker`. API-ключи и OAuth-токен в облако не загружаются. Есть трёхсторонний merge, защита от затирки данных и автосинхронизация после изменений и раз в 5 минут.
- **Трекеры**: Steam, CSTracker, CS2Tracker, Faceit Finder, CSStats. Если CEF Steam недоступен, используется откат на `steam://openurl/` и затем системный браузер.
- **Удобство**: окно всегда поверх игры, компактный размер (максимум 480×900, кнопка разворачивания отключена), закрытие прячет окно в трей, автозапуск в release-сборке.
- **Автообновление**: приложение само проверяет обновления на GitHub Releases (при запуске и раз в 6 часов), скачивает и тихо устанавливает новую версию с перезапуском. Проверка и установка доступны вручную в настройках.
- **Горячие клавиши**:
  - `Ctrl+Shift+F8` — показать/скрыть окно (работает и в игре; если комбинация занята, приложение пробует `Ctrl+Alt+F8`, затем `F9`);
  - `Ctrl+Enter` — сохранить заметку в панели профиля Steam;
  - клик по иконке в трее также показывает/скрывает окно.

## Требования

- Windows 10/11 x64, WebView2 Runtime (в Windows 11 уже установлен).
- Steam с включённым оверлеем и установленная Counter-Strike 2.
- **Для автоопределения профиля в оверлее** в папке Steam (например, `C:\Program Files (x86)\Steam\`) создать пустой файл `.cef-enable-remote-debugging` и перезапустить Steam. Без него приложение работает, но автоопределение профиля в оверлее отключено.
- GSI-конфиг `gsi/gamestate_integration_cs2checker.cfg` скопировать в `...\Counter-Strike Global Offensive\game\csgo\cfg\`. Внутри указан локальный сервер `http://127.0.0.1:3000` и токен `CS2_CHECKER_TOKEN`. Кнопка скачивания конфига есть в интерфейсе.
- Не запускайте одновременно legacy `gsi/server.js` на порту 3000 — десктоп-приложение само поднимает GSI-сервер (порт можно переопределить через `GSI_PORT`, токен — через `GSI_AUTH_TOKEN`).

## API-ключи и Яндекс.Диск

Все ключи необязательны и хранятся только локально у пользователя; в облако они не отправляются.

- **FACEIT Data API Key** — создаётся в [FACEIT for Developers](https://developers.faceit.com/) как ключ типа **Server-side**. В настройках приложения вставить сам ключ (без `Bearer`) и нажать «Проверить».
- **Steam Web API Key** — создаётся на [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey). Даёт детальные баны и часы CS2. Вставить ключ в настройках и нажать «Проверить».
- **OAuth-токен Яндекс.Диска** — нужен только для облачной синхронизации:
  1. Создайте OAuth-приложение на [oauth.yandex.ru/client/new](https://oauth.yandex.ru/client/new). Для минимальных прав выберите «Доступ к папке приложения на Диске» (`cloud_api:disk.app_folder`) — приложение будет хранить файлы в своей папке на Диске. Альтернатива с доступом ко всему Диску — права `cloud_api:disk.read`, `cloud_api:disk.write`, `cloud_api:disk.info`.
  2. Получите токен по ссылке `https://oauth.yandex.ru/authorize?response_type=token&client_id=<ClientID>`.
  3. Вставьте токен в **Настройки → Облачная синхронизация (Яндекс.Диск)** и нажмите «Синхронизировать». Автосинхронизация включится автоматически.

В папке `Приложения/CS2 Profile Checker` на Яндекс.Диске хранятся файлы `notes.json` и `tags.json`. При первом запуске с токеном данные объединяются с локальными без потери заметок.

## Сборка и запуск

Нужны Rust (stable), Visual Studio Build Tools (C++) и Node.js для npm-скриптов. Запущенный `cs2-profile-checker.exe` перед пересборкой нужно закрыть.

```bash
npm install
npm run app:check      # cargo check Rust-бэкенда
npm run app:build      # debug-сборка без установщика
npm run app:release    # release-сборка + подписанные установщики MSI/NSIS
npm run app:latest-json # latest.json для автообновления из собранного NSIS
npm run check:ui       # node --check для ui/app.js и ui/bridge.js
npm test               # legacy-тесты GSI-сервера (tests/server_test.js)
cargo test --manifest-path src-tauri/Cargo.toml --lib   # тесты Rust-модулей
```

- Debug exe: `src-tauri/target/debug/cs2-profile-checker.exe`
- Release exe: `src-tauri/target/release/cs2-profile-checker.exe`
- Установщики: `src-tauri/target/release/bundle/` (MSI и NSIS `*-setup.exe`)

Флаги запуска: `--hidden` — старт без показа окна (для автозапуска), `--no-autostart` — не регистрировать автозапуск (для тестового запуска).

## Обновления

Приложение проверяет обновления через GitHub Releases: `https://github.com/r0dni/cs2-profile-checker/releases/latest/download/latest.json`. Подпись обновления проверяется встроенным публичным ключом Tauri updater. При запуске (через несколько секунд) и раз в 6 часов, если включена галочка «Автоматически проверять и устанавливать обновления» (включена по умолчанию), новая версия скачивается и устанавливается в тихом режиме, затем приложение перезапускается. Вручную: **Настройки → Обновления приложения → «Проверить обновления»** (и «Установить обновление»).

Как выпустить обновление:

1. Приватный ключ подписи хранится вне репозитория: `%USERPROFILE%\.tauri\cs2-profile-checker.key` (создаётся `npx tauri signer generate -w %USERPROFILE%\.tauri\cs2-profile-checker.key --ci`; публичный ключ уже прописан в `src-tauri/tauri.conf.json`).
2. Поднимите версию в `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `ui/app.js`.
3. Соберите подписанный релиз: `npm run app:release` (при отсутствии переменной `TAURI_SIGNING_PRIVATE_KEY` скрипт сам подставит путь к ключу) и сгенерируйте манифест: `npm run app:latest-json`. Появятся `src-tauri/target/release/bundle/latest.json` и `src-tauri/target/release/bundle/nsis/CS2-Profile-Checker_<версия>_x64-setup.exe`.
4. Опубликуйте GitHub Release с тегом `v<версия>` и приложите `CS2-Profile-Checker_<версия>_x64-setup.exe`, `latest.json` и MSI. Либо запушьте тег `v<версия>`: workflow `.github/workflows/release.yml` соберёт подписанный релиз и опубликует его сам — для этого добавьте секреты репозитория `TAURI_SIGNING_PRIVATE_KEY` (содержимое `.key`) и `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (если у ключа есть пароль).

Для отладки проверки обновлений можно указать другой endpoint через переменную окружения `CS2PC_UPDATE_ENDPOINT`.

## Где хранятся данные

Каталог: `%LOCALAPPDATA%\cs2-profile-checker\`.

- `notes.json` — заметки, история просмотров, никнеймы и счётчики; рядом создаётся `notes.json.bak`.
- `tags.json` — быстрые теги; `tags.json.bak` — резервная копия.
- `recent.json` — последние 20 игроков (GSI и открытые профили).
- `cloud.json` — настройки синхронизации и OAuth-токен Яндекса (локально, не в облаке); `cloud-base-notes.json` и `cloud-base-tags.json` — база для merge.
- `app.log` — журнал приложения.
- Настройки интерфейса и API-ключи FACEIT/Steam — в `localStorage` WebView2. Старые заметки из localStorage переносятся автоматически при первом запуске.

## Структура

- `ui/` — интерфейс: `index.html`, `bridge.js` (мост к Tauri), `app.js`, `styles.css`, `icons/`.
- `src-tauri/src/`:
  - `gsi.rs` — GSI-сервер и состояние матча;
  - `player_info.rs` — Steam XML, FACEIT/Steam API, кэш и дедупликация запросов;
  - `overlay.rs` — мониторинг профилей в Steam overlay, панель заметок и фикс скролла;
  - `notes.rs`, `tags.rs`, `recent.rs` — локальные хранилища;
  - `cloud.rs` — синхронизация с Яндекс.Диском и merge;
  - `cdp.rs`, `commands.rs`, `lib.rs`, `util.rs` — CDP-клиент, команды Tauri, окно/трей/хоткеи, утилиты;
  - `updater.rs` — проверка обновлений, скачивание и автоматическая установка (Tauri updater).
- `scripts/` — `app-release.js` (сборка с ключом подписи) и `make-latest-json.js` (манифест автообновления); `.github/workflows/release.yml` — CI-релиз.
- `gsi/` — GSI-конфиг и legacy Node-сервер; `popup.*`, `manifest.json` — legacy Chrome-расширение.
- `tests/` — тесты legacy GSI-сервера и mock-сервер.

---

<a name="english"></a>
# CS2 Profile Checker (desktop app)

A Counter-Strike 2 companion: a compact always-on-top window, local GSI server, notes panel inside the Steam overlay, quick tags, view history, recent players, FACEIT/Steam badges and Yandex.Disk sync.

Current version: **1.14.0**. The main app is **Tauri 2 + Rust + WebView2**. The old Chrome extension and Node server remain in the repository as a legacy option (`popup.*`, `manifest.json`, `gsi/server.js`).

## Highlights

- **Steam overlay auto-detection**: opening a Steam profile in the overlay automatically loads the player in the app; on a multi-monitor setup the window is placed on the secondary monitor without stealing focus from the game.
- **Background tracker tabs**: CSTracker, CS2Tracker, Faceit Finder and CSStats can be enabled in Settings. When a profile opens, the selected trackers are created as new tabs in the overlay browser, but the **profile tab stays active** — tracker pages load in the background and never switch focus away from the profile. Duplicate tabs are not created.
- **Overlay notes panel**: a floating panel injected into the Steam profile page with note editing, quick tags, nickname history (AKA), save status and collapse; save with the button or `Ctrl+Enter`.
- **Recent players**: the “Recent” button or the header `👥` icon opens up to 20 cards with nickname, time, source, mode/map and a note preview. Clicking a card opens that profile in the app. The list is shared across all game modes and persisted locally.
- **Live match (GSI)**: map, score, teams and roster. CS2 often reports only your own/observed player in regular play; when `allplayers` is provided, the full roster is shown.
- **Notes, tags and view history**: notes, view timestamps/sources, view counts, nicknames and quick tags, plus JSON export/import and migration from the legacy extension.
- **Player badges**: privacy, VAC/Game Ban, account year, CS2 hours, FACEIT level/ELO/win rate. FACEIT and detailed Steam data require optional API keys.
- **Yandex.Disk sync**: notes, view history, nickname history and tags are synchronized to the app folder on Yandex.Disk (`Apps/CS2 Profile Checker`) or to `disk:/CS2 Profile Checker`. API keys and the OAuth token are never uploaded. Includes three-way merge, wipe protection and auto-sync after changes and every 5 minutes.
- **Trackers**: Steam, CSTracker, CS2Tracker, Faceit Finder, CSStats. Fallbacks: `steam://openurl/`, then the default browser.
- **Convenience**: always-on-top window, compact limits (max 480×900, maximize disabled), close-to-tray, autostart in release builds.
- **Auto-update**: the app checks GitHub Releases on startup and every 6 hours, downloads and silently installs new versions, then restarts. Manual check/install is available in Settings.
- **Hotkeys**:
  - `Ctrl+Shift+F8` — show/hide the window (works in game; falls back to `Ctrl+Alt+F8`, then `F9` if occupied);
  - `Ctrl+Enter` — save the note in the Steam overlay panel;
  - clicking the tray icon also toggles the window.

## Requirements

- Windows 10/11 x64 with WebView2 Runtime, Steam overlay enabled and Counter-Strike 2 installed.
- For overlay profile auto-detection, create an empty `.cef-enable-remote-debugging` file in the Steam folder (e.g. `C:\Program Files (x86)\Steam\`) and restart Steam.
- Copy `gsi/gamestate_integration_cs2checker.cfg` into `...\Counter-Strike Global Offensive\game\csgo\cfg\`. It points to the local app server `http://127.0.0.1:3000` with token `CS2_CHECKER_TOKEN`; the app can also download the config from its UI.
- Do not run the legacy `gsi/server.js` on port 3000 at the same time as the desktop app. `GSI_PORT` and `GSI_AUTH_TOKEN` can override the port and token.

## API keys and Yandex.Disk

All keys are optional and stored locally only; they are never uploaded to the cloud.

- **FACEIT Data API Key** — create a **Server-side** API key at [FACEIT for Developers](https://developers.faceit.com/) and paste it into Settings (without `Bearer`).
- **Steam Web API Key** — create one at [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey); it enables detailed bans and CS2 hours.
- **Yandex.Disk OAuth token** — required only for cloud sync:
  1. Create an OAuth app at [oauth.yandex.ru/client/new](https://oauth.yandex.ru/client/new). For least privilege select “Access to the app folder on Disk” (`cloud_api:disk.app_folder`). Alternatively grant `cloud_api:disk.read`, `cloud_api:disk.write`, `cloud_api:disk.info` for full Disk access.
  2. Obtain a token at `https://oauth.yandex.ru/authorize?response_type=token&client_id=<ClientID>`.
  3. Paste it into **Settings → Cloud Sync (Yandex.Disk)** and click **Sync now**. Auto-sync is enabled automatically.

The cloud folder contains `notes.json` and `tags.json`; on first sync local and remote data are merged without losing notes.

## Build & run

Requires Rust (stable), Visual Studio Build Tools (C++) and Node.js for npm scripts. Close the running `cs2-profile-checker.exe` before rebuilding.

```bash
npm install
npm run app:check      # cargo check
npm run app:build      # debug build without installer
npm run app:release    # release build + signed MSI/NSIS installers
npm run app:latest-json # updater manifest (latest.json) from the NSIS bundle
npm run check:ui       # node --check for ui/app.js and ui/bridge.js
npm test               # legacy GSI server tests (tests/server_test.js)
cargo test --manifest-path src-tauri/Cargo.toml --lib   # Rust module tests
```

- Debug exe: `src-tauri/target/debug/cs2-profile-checker.exe`
- Release exe: `src-tauri/target/release/cs2-profile-checker.exe`
- Installers: `src-tauri/target/release/bundle/`

Launch flags: `--hidden` (start minimized to tray), `--no-autostart` (skip autostart registration, useful for tests).

## Updates

The app checks for updates via GitHub Releases: `https://github.com/r0dni/cs2-profile-checker/releases/latest/download/latest.json`. Update signatures are verified with the Tauri updater public key baked into the app. On startup (a few seconds later) and every 6 hours, when "Automatically check for and install updates" is enabled (on by default), the new version is downloaded and installed silently and the app restarts. Manually: **Settings → App updates → Check for updates** (then **Install update**).

To publish an update:

1. The private signing key lives outside the repository: `%USERPROFILE%\.tauri\cs2-profile-checker.key` (generate with `npx tauri signer generate -w %USERPROFILE%\.tauri\cs2-profile-checker.key --ci`; the public key is embedded in `src-tauri/tauri.conf.json`).
2. Bump the version in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `ui/app.js`.
3. Build a signed release: `npm run app:release` (the script uses the key path automatically when `TAURI_SIGNING_PRIVATE_KEY` is not set) and generate the manifest: `npm run app:latest-json`. This produces `src-tauri/target/release/bundle/latest.json` and `src-tauri/target/release/bundle/nsis/CS2-Profile-Checker_<version>_x64-setup.exe`.
4. Publish a GitHub Release tagged `v<version>` with `CS2-Profile-Checker_<version>_x64-setup.exe`, `latest.json` and the MSI attached. Alternatively push the `v<version>` tag: `.github/workflows/release.yml` builds and publishes the signed release; add the repository secrets `TAURI_SIGNING_PRIVATE_KEY` (contents of the `.key` file) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (if the key has a password).

For debugging, `CS2PC_UPDATE_ENDPOINT` overrides the update endpoint.

## Data location

Directory: `%LOCALAPPDATA%\cs2-profile-checker\`.

- `notes.json` — notes, view history, nicknames and counters (with `notes.json.bak`).
- `tags.json` — quick tags (with `tags.json.bak`).
- `recent.json` — the last 20 players (GSI and opened profiles).
- `cloud.json` — sync settings and Yandex OAuth token (local only); `cloud-base-notes.json` and `cloud-base-tags.json` — merge base snapshots.
- `app.log` — application log.
- UI settings and FACEIT/Steam API keys live in WebView2 `localStorage`; legacy notes are migrated from `localStorage` on first launch.

## Structure

- `ui/` — `index.html`, `bridge.js` (Tauri bridge), `app.js`, `styles.css`, `icons/`.
- `src-tauri/src/` — `gsi.rs` (GSI server), `player_info.rs` (Steam/FACEIT/cache), `overlay.rs` (Steam overlay monitor, notes panel, scroll fix), `notes.rs`, `tags.rs`, `recent.rs`, `cloud.rs` (Yandex.Disk sync and merge), `updater.rs` (update check and auto-install), `cdp.rs`, `commands.rs`, `lib.rs`, `util.rs`.
- `scripts/` — `app-release.js` (signed release build) and `make-latest-json.js` (updater manifest); `.github/workflows/release.yml` — release CI.
- `gsi/` — GSI config and legacy Node server; `popup.*`, `manifest.json` — legacy Chrome extension.
- `tests/` — legacy GSI server tests and mock server.

---

**Developer:** Rodni (`@r0dni`) · **License:** MIT
