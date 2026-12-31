<div align="center">

# DeepSeek Harness Docker

[简体中文](../README.md) · [English](README.en.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Русский** · [Português](README.pt.md) · [日本語](README.ja.md)

Готовый контейнерный пакет для [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)<br>
Единый защищённый шлюз · Панель управления в едином стиле DSH · Виртуальный рабочий стол · Снимки конфигурации — запуск одной командой.

[![Suite](https://img.shields.io/badge/Suite-v1.0.9-111827?style=flat-square)](../CHANGELOG.md)
[![DSH Engine](https://img.shields.io/badge/DSH_Engine-%E2%89%A5_0.2.3--alpha.2-4D6BFE?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases)
[![Node.js](https://img.shields.io/badge/Node.js-24.22.3-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Debian](https://img.shields.io/badge/Debian-13_Trixie-A81D33?style=flat-square&logo=debian&logoColor=white)](https://www.debian.org/)
[![Arch](https://img.shields.io/badge/Arch-amd64_%C2%B7_arm64_(mini)-6B7280?style=flat-square)](#variants)
[![GHCR](https://img.shields.io/badge/GHCR-deepseek--harness--docker-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/misaka-link/deepseek-harness-docker/pkgs/container/deepseek-harness-docker)

Версия пакета `1.0.9` ｜ Совместимо с официальным ядром DSH `>= 0.2.3-alpha.2` (встроено `0.4.1-alpha.1`)

**[Варианты образов](#variants)** · **[Быстрый старт](#quick-start)** · **[Скриншоты](#screenshots)** · **[Переменные окружения](#env-vars)** · **[Продвинутое развёртывание](#advanced)** · **[История изменений](#changelog)**

<sub>[Официальный репозиторий DSH](https://github.com/deepseek-ai/deepseek-harness) · [Официальные релизы](https://github.com/deepseek-ai/deepseek-harness/releases) · [npm `@deepseek-ai/dsh`](https://www.npmjs.com/package/@deepseek-ai/dsh) · [Релизы пакета](https://github.com/misaka-link/deepseek-harness-docker/releases)</sub>

</div>

<!-- legacy-archive-tags-start -->
> [!IMPORTANT]
> **Поддержка старых версий ядра (`<= 0.2.2`)**: Основная ветка `1.0.0+` ориентирована на `@deepseek-ai/dsh >= 0.2.3-alpha.2` с сохранением бесшовного обновления для существующих томов `0.x` и старых снимков. Если требуется продолжить работу с DSH `<= 0.2.2`, переключитесь на архивную ветку `low` или явно загрузите образы `:v0.2.16` / `:v0.2.16-market` / `:v0.2.16-mini`.
<!-- legacy-archive-tags-end -->

## Ключевые возможности

| | |
|---|---|
| **Панель Web Admin в стиле DSH** | Визуальное единство с официальным DSH; 8 языков интерфейса (`zh` / `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`) и темы Светлая / Тёмная / Системная / Как в DSH без мерцания при загрузке |
| **Горячее переключение версий ядра** | Онлайн-смена версий ядра DSH с защитой нижней границы совместимости, предварительным снимком и автоматическим откатом при сбое запуска |
| **Снимки и резервные копии** | Асинхронная упаковка снимков `.dsh`, внешний импорт и два режима восстановления («Только конфигурация» и «Полное восстановление») |
| **Виртуальный рабочий стол** | Встроенный стек Chromium + noVNC (`/vnc/`) и плагин `dsh-browser-desktop` для управления браузером и создания скриншотов силами ИИ |
| **Защищённый шлюз** | Мастер первичной настройки надёжного пароля, политика доверия обратному прокси, проверка источника WebSocket и блокировка `503` (fail-closed) при нечитаемой конфигурации |
| **Запуск без прав root** | Автоматическое исправление владельцев томов через `PUID` / `PGID` со сбросом привилегий `setpriv`, либо чистый non-root запуск с `user: "1001:1001"` |
| **Плавное обновление** | Существующие тома `0.1.x` / `0.2.x` подключаются напрямую с сохранением сессий, сопоставления путей и совместимости старых снимков |

---

<a id="variants"></a>

## Варианты образов

Все четыре варианта используют одно и то же ядро DSH, защищённый шлюз, систему снимков и панель управления, различаясь только набором инструментов и наличием графического окружения.

| | **Standard** | **Market** | **Full** | **Mini** |
|---|:---:|:---:|:---:|:---:|
| **Тег образа** | **`:latest`** | **`:latest-market`** | **`:latest-full`** | **`:latest-mini`** |
| **Назначение** | Повседневный · Рекомендуется | Всё готово · Рекомендуется | Full-stack разработка | Слабые VPS / ARM-узлы |
| **Базовый образ** | `trixie-slim` | `trixie-slim` | `trixie` (полный) | `trixie-slim` (облегчённый) |
| **Размер на диске** | **`~3.85 GB`** | **`~3.87 GB`** | **`~5.41 GB`** | **`~1.87 GB`** |
| **Ядро DSH · Шлюз · Снимки · Панель на 8 языках** | ✅ | ✅ | ✅ | ✅ |
| **Рабочий стол Chromium + noVNC** | ✅ | ✅ | ✅ | — |
| **GitHub CLI (`gh`)** | ✅ | ✅ | ✅ | — |
| **Предустановленный магазин плагинов** (`dshmarket`) | — | ✅ | ✅ | — |
| **Компиляторы C/C++** (`gcc` / `g++` / `make`) | — | — | ✅ | — |
| **Официальный Golang SDK** | — | — | ✅ | — |
| **Архитектуры** | `amd64` | `amd64` | `amd64` | `amd64` + `arm64` |

> **Как выбрать**: `:latest` — для ежедневной работы; `:latest-market` — если нужен готовый магазин плагинов из коробки; `:latest-full` — для сборки нативных модулей C/C++ и разработки на Go; `:latest-mini` — для Raspberry Pi, Apple Silicon и VPS с малым объёмом ОЗУ.

- **Предустановленные плагины в Market / Full**: Предустановлен только `dshmarket` (зарегистрирован со стандартным semver-диапазоном npm, обновляется в один клик через `dshmarket` или встроенный менеджер плагинов DSH и сохраняется после перезапуска); остальные сторонние плагины устанавливаются по желанию из магазина.
- **Состав облегчения Mini**: Физически исключены Chromium / noVNC, Golang и `gh` (`/vnc` возвращает 404, API рабочего стола — 403, а панель управления автоматически скрывает соответствующие разделы); встроенный боковой браузер клиента полностью сохранён.

<details>
<summary><b>Правила тегирования</b>: плавающие теги, фиксация версий и псевдонимы</summary>

<br>

Реестр: `ghcr.io/misaka-link/deepseek-harness-docker`. Каждая сборка публикует плавающие теги, теги с фиксацией версии пакета и теги с фиксацией версии встроенного ядра DSH.

| Вариант | Плавающий тег | Фиксация версии пакета | Фиксация версии DSH | Псевдонимы | Архитектуры |
|---|---|---|---|---|---|
| Standard | `:latest` | `:1.0.9` · `:v1.0.9` | `:0.4.1-alpha.1` · `:dsh-0.4.1-alpha.1` | `:standard` · `:latest-standard` | `linux/amd64` |
| Market | `:latest-market` | `:1.0.9-market` · `:v1.0.9-market` | `:0.4.1-alpha.1-market` · `:dsh-0.4.1-alpha.1-market` | `:market` | `linux/amd64` |
| Full | `:latest-full` | `:1.0.9-full` · `:v1.0.9-full` | `:0.4.1-alpha.1-full` · `:dsh-0.4.1-alpha.1-full` | `:full` | `linux/amd64` |
| Mini | `:latest-mini` | `:1.0.9-mini` · `:v1.0.9-mini` | `:0.4.1-alpha.1-mini` · `:dsh-0.4.1-alpha.1-mini` | `:mini` | `linux/amd64` · `linux/arm64` |

Базовые образы: Standard / Market / Mini используют `node:24.22.3-trixie-slim`, Full использует `node:24.22.3-trixie`.

</details>

---

<a id="quick-start"></a>

## Быстрый старт

> [!TIP]
> Оставьте `AUTH_TOKEN` пустым, чтобы при первом входе автоматически открылся мастер `/setup` для создания надёжного кода доступа (сохраняется с правами `0600`, отклоняет слабые пароли вроде `admin` и `123456`), либо передайте его напрямую через `-e AUTH_TOKEN="<надёжный-код>"`.

### Способ 1: `docker run`

**Standard** (`:latest` / `:standard`)

```bash
docker run -d \
  --name deepseek-harness \
  --restart unless-stopped \
  -p 3080:3080 \
  -v $(pwd)/data/dsh:/root/.dsh \
  -v $(pwd)/workspace:/workspace \
  -v $(pwd)/data/snapshots:/root/.dsh-snapshots \
  -v $(pwd)/data/npm:/root/.npm \
  -v $(pwd)/data/pnpm-cache:/root/.cache/pnpm \
  -v $(pwd)/data/browser:/root/.config/chromium \
  ghcr.io/misaka-link/deepseek-harness-docker:latest
```

<sub>Фиксация версии: `:1.0.9` или `:0.4.1-alpha.1`</sub>

<details>
<summary><b>Market</b> (<code>:latest-market</code>) · Предустановлен магазин плагинов <code>dshmarket</code></summary>

```bash
docker run -d \
  --name deepseek-harness-market \
  --restart unless-stopped \
  -p 3080:3080 \
  -v $(pwd)/data/dsh:/root/.dsh \
  -v $(pwd)/workspace:/workspace \
  -v $(pwd)/data/snapshots:/root/.dsh-snapshots \
  -v $(pwd)/data/npm:/root/.npm \
  -v $(pwd)/data/pnpm-cache:/root/.cache/pnpm \
  -v $(pwd)/data/browser:/root/.config/chromium \
  ghcr.io/misaka-link/deepseek-harness-docker:latest-market
```

<sub>Фиксация версии: `:1.0.9-market` или `:0.4.1-alpha.1-market`</sub>

</details>

<details>
<summary><b>Full</b> (<code>:latest-full</code>) · Компиляторы C/C++ + Golang SDK + предустановленный магазин плагинов</summary>

```bash
docker run -d \
  --name deepseek-harness-full \
  --restart unless-stopped \
  -p 3080:3080 \
  -v $(pwd)/data/dsh:/root/.dsh \
  -v $(pwd)/workspace:/workspace \
  -v $(pwd)/data/snapshots:/root/.dsh-snapshots \
  -v $(pwd)/data/npm:/root/.npm \
  -v $(pwd)/data/pnpm-cache:/root/.cache/pnpm \
  -v $(pwd)/data/browser:/root/.config/chromium \
  ghcr.io/misaka-link/deepseek-harness-docker:latest-full
```

<sub>Фиксация версии: `:1.0.9-full` или `:0.4.1-alpha.1-full`</sub>

</details>

<details>
<summary><b>Mini</b> (<code>:latest-mini</code>) · Две архитектуры amd64 / arm64</summary>

```bash
docker run -d \
  --name deepseek-harness-mini \
  --restart unless-stopped \
  -p 3080:3080 \
  -v $PWD/data/dsh:/root/.dsh \
  -v $PWD/workspace:/workspace \
  -v $PWD/data/snapshots:/root/.dsh-snapshots \
  -v $PWD/data/npm:/root/.npm \
  -v $PWD/data/pnpm-cache:/root/.cache/pnpm \
  ghcr.io/misaka-link/deepseek-harness-docker:latest-mini
```

<sub>Образ Mini не содержит Chromium — **монтировать `./data/browser` не нужно**. Фиксация версии: `:1.0.9-mini` или `:0.4.1-alpha.1-mini`</sub>

</details>

### Способ 2: `docker compose`

В корне репозитория представлены четыре файла Compose:

| Файл Compose | Вариант |
|---|---|
| [`docker-compose.yml`](../docker-compose.yml) | Standard `:latest` |
| [`docker-compose.market.yml`](../docker-compose.market.yml) | Market `:latest-market` |
| [`docker-compose.full.yml`](../docker-compose.full.yml) | Full `:latest-full` |
| [`docker-compose.mini.yml`](../docker-compose.mini.yml) | Mini `:latest-mini` |

```bash
# 1. Скопируйте шаблон окружения (оставьте AUTH_TOKEN пустым для мастера настройки или задайте надёжный пароль)
cp .env.example .env

# 2. Запустите нужный вариант
docker compose up -d
# Или: docker compose -f docker-compose.market.yml up -d
# Или: docker compose -f docker-compose.full.yml up -d
# Или: docker compose -f docker-compose.mini.yml up -d
```

### Точки входа

| Раздел | Адрес | Описание |
|---|---|---|
| Рабочее пространство DSH Web | `http://<IP_ХОСТА>:3080/` | Официальный веб-интерфейс DSH |
| Панель управления Web Admin | `http://<IP_ХОСТА>:3080/admin/` | Версии ядра, плагины, рабочий стол, снимки и безопасность шлюза |
| Первичная настройка кода | `http://<IP_ХОСТА>:3080/setup` | Автоматический переход, если `AUTH_TOKEN` не задан |
| Рабочий стол Chromium (noVNC) | `http://<IP_ХОСТА>:3080/vnc/` | Только в Standard / Market / Full |

---

<a id="screenshots"></a>

## Скриншоты

### Рабочее пространство и проверка доступа

| Проверка доступа и мастер настройки | Официальный интерфейс DSH Web (`0.4.1-alpha.1`) |
| :---: | :---: |
| ![Проверка доступа](../doc/01-login-auth.png) | ![Интерфейс DSH Web](../doc/02-dsh-web.png) |
| При отсутствии пароля открывает мастер `/setup` (8 языков и тёмная тема) | Прозрачное потоковое сжатие и автоматический переход на `wss://` при HTTPS |

### Панель управления в едином стиле DSH

| Ядро DSH | Центр версий и обновлений |
| :---: | :---: |
| ![Ядро DSH](../doc/06-admin-tab-dsh.png) | ![Центр версий](../doc/remote-test-version-hub.png) |
| Статус работы, порт / PID, переключение версий ядра и реестр npm | Двойной статус пакета и ядра, матрица совместимости и список изменений |

| Расширения и плагины | Браузер и рабочий стол |
| :---: | :---: |
| ![Расширения и плагины](../doc/07-admin-tab-plugins.png) | ![Браузер и рабочий стол](../doc/08-admin-tab-desktop.png) |
| Управление системными, встроенными и сторонними плагинами в один клик | Разрешение 1080p / 2K, отладка CDP 9222, спящий режим и общий переключатель |

| Снимки и резервные копии | Подтверждение объёма восстановления |
| :---: | :---: |
| ![Снимки и резервные копии](../doc/09-admin-tab-snapshots.png) | ![Подтверждение восстановления](../doc/remote-test-confirm-modal.png) |
| Асинхронная упаковка архивов `.dsh` с поддержкой импорта и скачивания | «Только конфигурация» сохраняет активные сессии; «Полное» перезаписывает данные |

| Шлюз и безопасность (Светлая) | Шлюз и безопасность (Тёмная) |
| :---: | :---: |
| ![Шлюз Светлая](../doc/10-admin-tab-settings.png) | ![Шлюз Тёмная](../doc/12-admin-dark-mode.png) |
| Порт, путь админ-панели, код доступа, доверие прокси и самовосстановление | Тёмная тема, синхронизированная с настройками DSH |

### Контейнерный рабочий стол и помощник удалённого входа

| Рабочий стол Chromium noVNC (`/vnc/`) | Помощник входа в аккаунт DeepSeek | Статус входа и скрытие номера |
| :---: | :---: |
| ![Рабочий стол noVNC](../doc/11-vnc-desktop.png) | ![Помощник входа](../doc/a3-remote-bottom-signin-popup.png) | ![Скрытие номера](../doc/a3-remote-signed-in.png) |
| Полноценный Chromium внутри контейнера с поддержкой CJK и эмодзи | Копирование ссылки OAuth и вставка URL возврата для удалённой авторизации | Двойной клик по номеру телефона включает размытие; поддержка псевдонима |

<sub>Виртуальный рабочий стол и контейнерный браузер доступны только в образах Standard / Market / Full; в Mini они автоматически скрыты.</sub>

---

<a id="env-vars"></a>

## Переменные окружения

| Переменная | По умолчанию | Описание |
|---|---|---|
| `AUTH_TOKEN` | *(пусто)* | Код доступа; если пусто, при первом входе открывается `/setup`, при явном указании переопределяет сохранённый пароль |
| `PROXY_PORT` | `3080` | Единый внешний порт прослушивания (Web, Admin, VNC и `HEALTHCHECK` подстраиваются автоматически) |
| `ADMIN_PATH` | `/admin` | URL-путь панели управления Web Admin |
| `VNC_PATH` | `/vnc` | Путь виртуального рабочего стола noVNC *(только standard / market / full; в mini возвращает 404)* |
| `DSH_HOME` | `/root` | Корневой каталог времени выполнения (при non-root развёртывании рекомендуется `/home/dsh`) |
| `PUID` / `PGID` | *(пусто)* | Опционально: при старте от root исправляет владельцев томов и сбрасывает привилегии через `setpriv` |
| `DSH_WORKSPACE` | `/workspace` | Рабочий каталог проектов DSH по умолчанию |
| `NPM_REGISTRY` | `https://registry.npmmirror.com` | Реестр npm / pnpm по умолчанию (переключается онлайн в панели с сохранением) |
| `TRUST_PROXY` | `0` | Установите `1` за доверенным обратным прокси (явная переменная окружения имеет приоритет) |
| `PUBLIC_HOST` | *(пусто)* | Белый список публичных доменов через запятую для проверки источника WebSocket |
| `DSH_DESKTOP_ENABLED` | `1` | Включить виртуальный рабочий стол *(только standard / market / full)* |
| `DSH_DESKTOP_WIDTH` / `HEIGHT` | `1920` / `1080` | Разрешение виртуального рабочего стола (меняется на лету в панели управления) |
| `DSH_SNAPSHOT_TIMEOUT_MS` | `1800000` | Тайм-аут упаковки/проверки/восстановления снимков в мс (по умолчанию 30 мин) |
| `DSH_BACKUP_THREADS` | *(авто ≤ 8)* | Число потоков параллельного сжатия `pigz` (по умолчанию доступные ядра, но не более 8; допустимо `1~64`) |
| `DSH_WATCHDOG_*` | `1` / `30000` / `12000` / `3` / `3` / `1800000` | Параметры сторожевого таймера ядра DSH (`ENABLED` / `INTERVAL_MS` / `TIMEOUT_MS` / `FAIL_THRESHOLD` / `MAX_RESTARTS` / `RESTART_WINDOW_MS`; настраиваются на лету в панели Admin; переменные окружения имеют приоритет) |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | *(пусто)* | Исходящий сетевой прокси (автоматически добавляет `127.0.0.1,localhost,::1` в `NO_PROXY`) |

Полный шаблон приведён в [`.env.example`](../.env.example).

---

<a id="advanced"></a>

## Продвинутое развёртывание

### Развёртывание без root (`PUID`/`PGID` и `1001:1001`)

**Вариант A: Автоматическая коррекция владельцев через `PUID` / `PGID` и сброс привилегий** (рекомендуется при миграции старых томов)

Ручной `chown` не требуется: скрипт запуска исправит права на примонтированные каталоги и переведёт все процессы на указанные UID/GID через `setpriv`:

```yaml
services:
  deepseek-harness:
    image: ghcr.io/misaka-link/deepseek-harness-docker:latest
    environment:
      - PUID=1001
      - PGID=1001
      - DSH_HOME=/home/dsh
    volumes:
      - ./data/dsh:/home/dsh/.dsh
      - ./workspace:/workspace
      - ./data/snapshots:/home/dsh/.dsh-snapshots
      - ./data/browser:/home/dsh/.config/chromium
      - ./data/npm:/home/dsh/.npm
      - ./data/pnpm-cache:/home/dsh/.cache/pnpm
```

**Вариант B: Чистый non-root запуск** (`user: "1001:1001"`)

Предварительно подготовьте владельца каталогов на хосте:

```bash
mkdir -p ./data/dsh ./data/snapshots ./data/browser ./data/npm ./data/pnpm-cache ./workspace
chown -R 1001:1001 ./data ./workspace
```

Затем укажите в `docker-compose.yml`:

```yaml
    user: "1001:1001"
    environment:
      - DSH_HOME=/home/dsh
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    volumes:
      - ./data/dsh:/home/dsh/.dsh
      - ./workspace:/workspace
      - ./data/snapshots:/home/dsh/.dsh-snapshots
      - ./data/browser:/home/dsh/.config/chromium
      - ./data/npm:/home/dsh/.npm
      - ./data/pnpm-cache:/home/dsh/.cache/pnpm
```

> [!NOTE]
> Если при обновлении существующий конфигурационный файл с правами `0600` недоступен для чтения non-root пользователем из-за несовпадения владельца, шлюз откроет **защитную страницу блокировки `503`** с точным путём к файлу и командой исправления, не сбрасывая систему к мастеру `/setup`.

### Вход в аккаунт DeepSeek (удалённый доступ / обратный прокси)

OAuth платформы DeepSeek принимает только `localhost` в качестве адреса возврата. Встроенная нормализация origin и окно «DSH Container Helper» поддерживают два способа входа:

1. **Локальный SSH-туннель (автоматически)**: Выполните `ssh -L 3080:127.0.0.1:3080 <user>@<IP_СЕРВЕРА>` и войдите через `http://localhost:3080/`, чтобы callback автоматически вернулся на локальную машину.
2. **Встроенное окно помощника / страница ручного callback**: Нажмите «Sign in» в нижнем левом меню аккаунта (или откройте `http://<IP_СЕРВЕРА>:3080/account/callback`), пройдите авторизацию по ссылке и вставьте полученный адрес `http://localhost:<порт>/oauth/callback?code=...&state=...` из адресной строки браузера без ручной правки хоста.

### Узлы ARM64

Вариант `mini` (`:latest-mini` / `:1.0.9-mini`) поставляется с мультиархитектурным манифестом `linux/amd64` + `linux/arm64` для Apple Silicon, Raspberry Pi, RK3588 и ARM64-серверов:

```bash
docker image inspect ghcr.io/misaka-link/deepseek-harness-docker:latest-mini -f '{{.Architecture}}'
docker run --rm ghcr.io/misaka-link/deepseek-harness-docker:latest-mini node -p process.arch
```

> При локальной сборке образа на физическом устройстве ARM64 рекомендуется выделить не менее 3 ГБ свободной оперативной памяти для компиляции нативных модулей.

---

<a id="changelog"></a>

## История изменений (последние 3 версии)

### v1.0.9

- **Встроенное ядро DSH обновлено до `@deepseek-ai/dsh@0.4.1-alpha.1` (с поддержкой `0.4.0-rc.2`)**: Синхронизированы SHA-512 хеш, резервная версия помощника и матрица `compatibilityV3` (`<=0.4.1-alpha.1`, добавлены `0.4.1-alpha.1` и `0.4.0-rc.2`), а в `dsh-browser-desktop` добавлены проверки `fiber.isLive` для Cordis `0.4.1`; в `0.4.1-alpha.1` режимом по умолчанию стал Agent (`ptc`), а Chat и Traditional включаются в расширенных настройках.
- **Удалена предустановка `@hytime/dsh-thinking-effort` в образах Market / Full (#27)**: Предустановлен только `dshmarket@latest`, чтобы пользователи устанавливали сторонние плагины по выбору; при обновлении существующих томов битые симлинки удаляются автоматически, а пользовательские установки сохраняются.
- **Оптимизированы значения сторожевого таймера DSH и добавлена горячая настройка (#28)**: Интервал проверок увеличен до `30s`, таймаут — до `12s` (сохранены 3 сбоя для перезапуска и защита 3 перезапуска за 30 мин), исключены ложные сбои во время остановки или смены версии; добавлена 8-язычная панель настройки в Web Admin и передача `DSH_WATCHDOG_*` во всех файлах Compose и `.env.example`.

### v1.0.8

- **Встроенное ядро DSH обновлено до `@deepseek-ai/dsh@0.4.0-rc.1`**: Синхронизированы SHA-512 хеш цепочки поставок и резервная версия помощника; матрица `compatibilityV3` обновлена до `<=0.4.0-rc.1` (охватывает `0.4.0-rc.1` / `0.4.0-alpha.3` / `0.4.0-alpha.2` / `0.3.0-rc.5`); в апстриме добавлен встроенный индекс полнотекстового поиска по сессиям SQLite FTS5 и стабильные Cordis 4.3 / Schemastery 3.21.
- **Адаптация шлюза для обратного прокси / CDN / WAF и усиление границ**: Добавлены заголовки реального IP для Ali-CDN / Tencent EdgeOne / произвольных WAF и горячие переключатели в панели Admin (`HEALTHZ_PUBLIC_MINIMAL`, `COOKIE_SAMESITE=strict|lax`, `WS_TRUST_FORWARDED_HOST`, а также `ORIGIN_VERIFY_ENABLED` / `HEADER` / `SECRET` с защитой от самоблокировки и автооткатом через 60 с), выравнивание HTTP keep-alive 65 с, SSE heartbeat 20 с, запрет кэширования для потоков/HTML/API/снимков с `O_NOFOLLOW`, а также усиление границ loopback-прокси и межпортовой изоляции WebSocket.

### v1.0.7

- **Встроенное ядро DSH обновлено до `@deepseek-ai/dsh@0.4.0-alpha.1`**: Синхронизированы SHA-512 хеш и резервная версия помощника; добавлена матрица `compatibilityV3` (порог `>=0.5.0-0`) с заморозкой `compatibilityV2` для контейнеров `v1.0.4~v1.0.6`; обновлена очистка удалённых пакетов, блокировка не-Web хост-пакетов и защита нативных зависимостей `landlock-run` / `libvips` (прим.: `0.4.0-alpha.1` однонаправленно обновляет `workspace`/`schedule` до v3 — для отката на `0.3.x` восстанавливайте снимок тома).
- **Единый движок реального IP и горячие белые/чёрные списки IP**: Добавлены CIDR-проверка `TRUSTED_PROXIES`, пресеты `CLIENT_IP_HEADER`, панель диагностики подключения и горячий контроль доступа по IP (`IP_ACL_MODE` / `IP_ALLOWLIST` / `IP_DENYLIST` / `IP_ALLOWLIST_EMERGENCY`) с IPv4/IPv6 CIDR, защитой от самоблокировки, автооткатом через 60 с и мгновенным отключением WebSocket; исправлены подмена заголовков недоверенными прокси и ограничение частоты для Bearer/Header.

Полный журнал изменений ведётся в [CHANGELOG.md](../CHANGELOG.md) (на китайском языке); история версий `0.x` сохранена в ветке `low`.

---

## Благодарности

При проектировании архитектуры и контейнеризации использовались идеи следующих открытых проектов:

- [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- [runzhliu/deepseek-harness-docker](https://github.com/runzhliu/deepseek-harness-docker)
- [smanx/deepseek-harness-docker](https://github.com/smanx/deepseek-harness-docker)
