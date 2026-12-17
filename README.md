<a name="russian"></a>
# CS2 Profile Checker (Chrome Extension + GSI Server)

Утилита для Counter-Strike 2, состоящая из расширения для Google Chrome и локального Node.js GSI (Game State Integration) сервера, предназначенная для быстрого просмотра профилей игроков, управления заметками, тегами и отслеживания динамической статистики Live-матча в реальном времени.

---

## 🌟 Возможности / Features

- **Live-статистика матча**: Отображение информации о картах, счете, командах T/CT и ростерах игроков. CS2 отдаёт `allplayers` только в режиме наблюдателя/GOTV; в обычной игре показываются свой и наблюдаемый игрок с пометками «Вы» / 👁, устаревшие записи очищаются.
- **Индивидуальная статистика в реальном времени**: Здоровье (HP), Броня и Шлем (🛡️/🪖), Деньги ($) и K/D/A (Убийства/Смерти/Ассисты).
- **Быстрые трекеры**: Мгновенный переход к профилям игроков на CSTracker, CS2Tracker, Faceit Finder и CSStats.
- **Заметки и цветные теги**: Локальное сохранение заметок и быстрых тегов (Софт, Токсик, Твинк) для каждого игрока через `chrome.storage`.
- **Бейджи профиля**: Приватность, VAC/Game Ban (с днями с момента бана), год аккаунта, часы CS2, FACEIT (LVL / ELO / winrate). Если часы недоступны, показывается «н/д».
- **API-ключи (опционально)**: в настройках можно указать FACEIT Data API и Steam Web API ключи — тогда бейджи обогащаются данными FACEIT, Steam-банами и часами CS2 (`IPlayerService/GetOwnedGames`).
- **Отсоединяемое окно**: Кнопка быстрого вывода интерфейса расширения в отдельное плавающее окно (Pop-up window).
- **Поддержка режимов**: Совместимость с Matchmaking, Premier, Casual, Deathmatch и Wingman.

---

## 📦 Установка и запуск / Installation

1. **Клонируйте или скачайте репозиторий**:
   ```bash
   git clone https://github.com/r0dni/cs2-profile-checker.git
   ```

2. **Установите расширение в Google Chrome**:
   - Откройте браузер и перейдите по адресу: `chrome://extensions/`.
   - Включите **Режим разработчика** (Developer mode) в правом верхнем углу.
   - Нажмите **Загрузить распакованное расширение** (Load unpacked) и выберите папку проекта `cs2-profile-checker`.

3. **Настройте Game State Integration (GSI) для CS2**:
   - Скопируйте файл `gsi/gamestate_integration_cs2checker.cfg` в директорию конфигурации CS2:
     `\Steam\steamapps\common\Counter-Strike Global Offensive\game\csgo\cfg\` (или в ваш путь установки CS2).
   - Конфиг содержит `auth.token` (`CS2_CHECKER_TOKEN`); сервер принимает пакеты только с этим токеном. Если вы скачиваете конфиг из расширения (кнопка «Скачать конфиг CS2») — он совместим с сервером по умолчанию.

4. **Запустите локальный GSI сервер**:
   - Убедитесь, что у вас установлен [Node.js](https://nodejs.org/).
   - В терминале перейдите в папку проекта и запустите сервер:
     ```bash
     node gsi/server.js
     ```
   - Либо запустите сервер в скрытом фоновом режиме (без отдельного окна консоли Windows):
     - Дважды кликните по файлу `gsi/start_gsi_hidden.vbs` (или запустите `wscript gsi/start_gsi_hidden.vbs`).
    - Сервер запустится на `http://127.0.0.1:3000`. Порт можно сменить переменной окружения `GSI_PORT` (например, `GSI_PORT=3100 node gsi/server.js`), но тогда надо обновить и `uri` в `cfg`, и `host_permissions` в `manifest.json`, и константу `GSI_PORT` в `popup.js`.
    - Пакеты GSI проверяются по `auth.token` из конфига (`CS2_CHECKER_TOKEN`); переопределить токен можно переменной окружения `GSI_AUTH_TOKEN`.

## Тесты

```bash
node tests/server_test.js   # интеграционный тест GSI-сервера (запускает сервер на временном порту)
# или npm test
```

---

<a name="english"></a>
# CS2 Profile Checker (Chrome Extension + GSI Server)

A utility for Counter-Strike 2 combining a Google Chrome extension and a local Node.js GSI (Game State Integration) server designed for quick player profile checks, notes/tags management, and real-time dynamic Live match statistics tracking.

---

## 🚀 Key Features

- **Live Match Statistics**: Real-time display of map info, match score, T/CT teams, and player rosters. CS2 only sends `allplayers` in spectator/GOTV mode; during normal play the current own/observed player is shown with "Вы" / 👁 markers and stale entries are pruned.
- **Real-time Player Stats**: Health (HP), Armor/Helmet (🛡️/🪖), Money ($), and K/D/A.
- **Instant Trackers**: Quick links to CSTracker, CS2Tracker, Faceit Finder, and CSStats.
- **Notes & Colored Tags**: Local persistence of custom notes and quick tags per player via `chrome.storage`.
- **Profile badges**: Privacy state, VAC/Game Ban (with days since last ban), account year, CS2 hours, FACEIT (LVL / ELO / winrate). Unavailable hours are shown as "н/д".
- **Optional API keys**: Enter FACEIT Data API and Steam Web API keys in Settings to enrich badges with FACEIT data, Steam bans, and CS2 hours (`IPlayerService/GetOwnedGames`).
- **Detachable Window**: Button to pop out the extension interface into a standalone window.
- **Mode Support**: Fully compatible with Matchmaking, Premier, Casual, Deathmatch, and Wingman.

---

## 🧪 Tests

```bash
node tests/server_test.js   # integration test of the local GSI server (spawns it on a temporary port)
# or npm test
```

- The GSI config carries `auth.token` (`CS2_CHECKER_TOKEN`); the server validates it and only accepts matching packets. Override with the `GSI_AUTH_TOKEN` env variable if needed.
- Server port can be overridden with `GSI_PORT` (then update `cfg`, `manifest.json` host_permissions and the `GSI_PORT` constant in `popup.js`).

---

## 👨‍💻 Developer

**Rodni** (`@r0dni`)

---

## 📄 License

MIT
