# Правила проекта CS2 Profile Checker

## 1. Среда выполнения и терминал

- ОС: Windows, оболочка по умолчанию — **PowerShell**.
- Разделяй команды только через `;` (никогда не используй `&&`).
- Перед коммитом проверяй синтаксис JS через `node --check gsi/server.js` и `node --check popup.js`.

## 2. Экономия токенов (MCP token-optimizer)

- **Обязательно** используй инструменты `token-optimizer` (`smart_read`, `smart_edit`, `smart_grep`, `smart_glob`) вместо стандартного полного чтения крупных файлов (`popup.js`, `styles.css`, `gsi/server.js`).
- Не запрашивай лишние скриншоты в Playwright без необходимости — для анализа DOM используй `browser_snapshot`.

## 3. Архитектура и ограничения стека

- **Chrome Extension (Manifest V3):** запрещены inline-скрипты и inline-обработчики (`onclick="..."`) в `popup.html`. Вся логика — только в `popup.js`.
- **Локальный GSI-сервер (`gsi/server.js`):** работает на `http://127.0.0.1:3000` (порт можно переопределить `GSI_PORT`, синхронно меняя cfg, manifest и `GSI_PORT` в `popup.js`). POST `/` требует `auth.token` из cfg (`CS2_CHECKER_TOKEN` или `GSI_AUTH_TOKEN`); CORS разрешён только для `chrome-extension://` и loopback.
- **Логика GSI:** Valve присылает пакеты фрагментами. `sessionPlayers` должен работать как накопительный кэш и очищаться ТОЛЬКО при смене `data.map.name` или при таймауте неактивности (> 30–60 сек). `lastMapObj` должен сохраняться между пакетами без узла `map`.
- Для актуальной документации по Chrome Extensions API и Node.js обращайся к MCP `context7`.

## 4. Тестирование и QA

- Для проверки UI и регрессий используй связку с агентом `@qa-reviewer` и MCP `playwright` (`browser_navigate`, `browser_snapshot`, `browser_console_messages`, `browser_network_requests`).
- При проверке интерфейса всегда контролируй отсутствие ошибок в консоли браузера и корректную работу как в popup-окне (`width <= 420px`), так и в режиме `detached`.

## 5. База знаний проекта (token-optimizer)

- В начале новой сессии запрашивай контекст через `wiki_query` из `token-optimizer`.
- После крупных правок структуры файлов или формата GSI записывай краткую сводку через `wiki_write`.

## 6. Десктоп-приложение (Tauri 2 + Rust)

- UI: `ui/index.html`, `ui/bridge.js`, `ui/app.js`, `ui/styles.css`; только внешние скрипты, без inline-обработчиков.
- Бэкенд: `src-tauri/src/` — `gsi.rs` (GSI-сервер на `127.0.0.1:3000`, токен `CS2_CHECKER_TOKEN`), `player_info.rs` (Steam XML/FACEIT/Steam API, кэш с дедупликацией и интервалом запросов), `overlay.rs` (опрос CEF `127.0.0.1:8080/json/list`, отслеживание новых/изменённых profile-целей по id), `commands.rs`, `lib.rs` (окно always-on-top на втором мониторе без фокуса при автопоказе, трей, хоткей `Ctrl+Shift+F8`, автозапуск, один экземпляр).
- `open_tracker` открывает страницы в браузере оверлея через CEF/CDP: переиспользует вкладку CS2Tracker (`Page.navigate` + `Page.bringToFront`), иначе добавляет соседнюю вкладку в том же окне оверлея — клик по `svg.SVGIcon_Plus` в chrome-цели окна (`createflags=4370`), ожидание новой page-цели и `Page.navigate` + `Page.bringToFront`; фолбэк — `window.open(..., '_blank')` в profile-цели, затем `steam://openurl/` и браузер. При открытии профиля в оверлее UI автоматически открывает CS2Tracker.
- Сборка: `npm run app:check`, `npm run app:build` (debug), `npm run app:release`. Перед сборкой закрыть запущенный `cs2-profile-checker.exe`.
- В `src-tauri/tauri.conf.json` не оставлять отладочный `additionalBrowserArgs` (порт CDP) в релизе.
- Автоопределение профиля в оверлее требует файла `.cef-enable-remote-debugging` в папке Steam и перезапуска Steam.
- Заметки/ключи в десктопе хранятся в localStorage WebView2; экспорт/импорт JSON — через `rfd`-диалоги.
