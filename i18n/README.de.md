<div align="center">

# DeepSeek Harness Docker

[简体中文](../README.md) · [English](README.en.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Русский](README.ru.md) · [Português](README.pt.md) · [日本語](README.ja.md)

Schlüsselfertige Container-Suite für [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)<br>
Einheitliches Sicherheits-Gateway · Native Admin-Konsole · Virtueller Container-Desktop · Konfigurations-Snapshots — mit einem Befehl startklar.

[![Suite](https://img.shields.io/badge/Suite-v1.0.9-111827?style=flat-square)](../CHANGELOG.md)
[![DSH Engine](https://img.shields.io/badge/DSH_Engine-%E2%89%A5_0.2.3--alpha.2-4D6BFE?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases)
[![Node.js](https://img.shields.io/badge/Node.js-24.22.3-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Debian](https://img.shields.io/badge/Debian-13_Trixie-A81D33?style=flat-square&logo=debian&logoColor=white)](https://www.debian.org/)
[![Arch](https://img.shields.io/badge/Arch-amd64_%C2%B7_arm64_(mini)-6B7280?style=flat-square)](#variants)
[![GHCR](https://img.shields.io/badge/GHCR-deepseek--harness--docker-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/misaka-link/deepseek-harness-docker/pkgs/container/deepseek-harness-docker)

Suite-Version `1.0.9` ｜ Kompatibel mit offiziellem DSH-Kern `>= 0.2.3-alpha.2` (`0.4.1-alpha.1` vorinstalliert)

**[Image-Varianten](#variants)** · **[Schnellstart](#quick-start)** · **[Vorschau](#screenshots)** · **[Umgebungsvariablen](#env-vars)** · **[Erweiterter Betrieb](#advanced)** · **[Änderungsprotokoll](#changelog)**

<sub>[Offizielles DSH-Repo](https://github.com/deepseek-ai/deepseek-harness) · [Offizielle Releases](https://github.com/deepseek-ai/deepseek-harness/releases) · [npm `@deepseek-ai/dsh`](https://www.npmjs.com/package/@deepseek-ai/dsh) · [Suite-Releases](https://github.com/misaka-link/deepseek-harness-docker/releases)</sub>

</div>

<!-- legacy-archive-tags-start -->
> [!IMPORTANT]
> **Hinweis für ältere Engines (`<= 0.2.2`)**: Die Hauptlinie ab `1.0.0` richtet sich an `@deepseek-ai/dsh >= 0.2.3-alpha.2`, bleibt aber nahtlos kompatibel mit bestehenden `0.x`-Volumes und historischen Snapshots. Wer weiterhin DSH `<= 0.2.2` betreiben möchte, wechselt auf den Archiv-Branch `low` oder zieht gezielt `:v0.2.16` / `:v0.2.16-market` / `:v0.2.16-mini`.
<!-- legacy-archive-tags-end -->

## Kernfunktionen

| | |
|---|---|
| **DSH-native Admin-Konsole** | Einheitliches Design analog zu DSH; 8 Sprachen (`zh` / `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`) sowie Hell / Dunkel / System / DSH-gekoppelt ohne Flackern beim Erstaufruf |
| **Live-Wechsel der Kernversion** | Online-Wechsel offizieller DSH-Kernversionen inklusive Mindestversionsschutz, Vorab-Snapshot und automatischem Rollback bei Startfehlern |
| **Snapshots & Backups** | Asynchrones Packen von `.dsh`-Snapshots, externer Import und Zwei-Modus-Wiederherstellung („Nur Konfiguration“ oder „Vollständige Wiederherstellung“) |
| **Virtueller Container-Desktop** | Integriertes Chromium + noVNC (`/vnc/`) mit `dsh-browser-desktop`-Plugin für KI-gesteuerte Web-Interaktion und Screenshots |
| **Sicherheits-Gateway** | Einrichtungsassistent für starke Zugangscodes, Reverse-Proxy-Vertrauensrichtlinie, WebSocket-Same-Origin-Prüfung und Fail-Closed-`503`-Sperre bei unlesbarer Konfiguration |
| **Nicht-Root-Betrieb** | Unterstützt automatische Rechtekorrektur per `PUID` / `PGID` mit `setpriv`-Privilegienreduktion oder reinen Nicht-Root-Start via `user: "1001:1001"` |
| **Nahtloses Upgrade** | Bestehende `0.1.x`- / `0.2.x`-Volumes lassen sich direkt einbinden – Sitzungen, Pfadzuordnungen und ältere Snapshots bleiben erhalten |

---

<a id="variants"></a>

## Image-Varianten

Alle vier Varianten nutzen denselben DSH-Kern, dasselbe Sicherheits-Gateway, dieselbe Snapshot-Engine und Admin-Konsole; sie unterscheiden sich ausschließlich bei mitgelieferten Toolchains und dem Desktop-Stack.

| | **Standard** | **Market** | **Full** | **Mini** |
|---|:---:|:---:|:---:|:---:|
| **Image-Tag** | **`:latest`** | **`:latest-market`** | **`:latest-full`** | **`:latest-mini`** |
| **Einsatzbereich** | Alltag · Empfohlen | Sofort startklar · Empfohlen | Full-Stack-Entwicklung | Kleine VPS / ARM-Hosts |
| **Basis-Image** | `trixie-slim` | `trixie-slim` | `trixie` (voll) | `trixie-slim` (verschlankt) |
| **Entpackte Größe** | **`~3.85 GB`** | **`~3.87 GB`** | **`~5.41 GB`** | **`~1.87 GB`** |
| **DSH-Kern · Gateway · Snapshots · 8-Sprachen-Konsole** | ✅ | ✅ | ✅ | ✅ |
| **Chromium + noVNC-Desktop** | ✅ | ✅ | ✅ | — |
| **GitHub CLI (`gh`)** | ✅ | ✅ | ✅ | — |
| **Vorinstallierter Plugin-Store** (`dshmarket`) | — | ✅ | ✅ | — |
| **C/C++-Toolchain** (`gcc` / `g++` / `make`) | — | — | ✅ | — |
| **Offizielles Golang SDK** | — | — | ✅ | — |
| **Architekturen** | `amd64` | `amd64` | `amd64` | `amd64` + `arm64` |

> **Auswahlhilfe**: `:latest` für den täglichen Einsatz; `:latest-market` für den vorinstallierten Plugin-Store; `:latest-full` zum Kompilieren nativer C/C++-Module oder für Go-Projekte; `:latest-mini` für Raspberry Pi, Apple Silicon oder speicherarme VPS.

- **Vorinstallierte Plugins (Market / Full)**: Nur `dshmarket` ist vorinstalliert (mit regulärem npm-Semver-Bereich registriert, per Klick über `dshmarket` oder die DSH-Pluginverwaltung aktualisierbar und neustartfest); weitere Community-Plugins können nach Bedarf im Store installiert werden.
- **Verschlankung bei Mini**: Entfernt Chromium / noVNC, Golang und `gh` physisch (`/vnc` liefert 404, Desktop-APIs liefern 403, die Admin-Konsole blendet zugehörige Punkte automatisch aus); der Seitenleisten-Browser im Client bleibt erhalten.

<details>
<summary><b>Tag-Schema</b>: Floating-Tags, fixierte Versionstags und Aliase</summary>

<br>

Registry: `ghcr.io/misaka-link/deepseek-harness-docker`. Jeder Release veröffentlicht parallel Floating-Tags, fixierte Suite-Versionstags sowie fixierte DSH-Kernversionstags.

| Variante | Floating-Tag | Suite-Version fixiert | DSH-Kern fixiert | Aliase | Architekturen |
|---|---|---|---|---|---|
| Standard | `:latest` | `:1.0.9` · `:v1.0.9` | `:0.4.1-alpha.1` · `:dsh-0.4.1-alpha.1` | `:standard` · `:latest-standard` | `linux/amd64` |
| Market | `:latest-market` | `:1.0.9-market` · `:v1.0.9-market` | `:0.4.1-alpha.1-market` · `:dsh-0.4.1-alpha.1-market` | `:market` | `linux/amd64` |
| Full | `:latest-full` | `:1.0.9-full` · `:v1.0.9-full` | `:0.4.1-alpha.1-full` · `:dsh-0.4.1-alpha.1-full` | `:full` | `linux/amd64` |
| Mini | `:latest-mini` | `:1.0.9-mini` · `:v1.0.9-mini` | `:0.4.1-alpha.1-mini` · `:dsh-0.4.1-alpha.1-mini` | `:mini` | `linux/amd64` · `linux/arm64` |

Basis-Images: Standard / Market / Mini basieren auf `node:24.22.3-trixie-slim`, Full auf `node:24.22.3-trixie`.

</details>

---

<a id="quick-start"></a>

## Schnellstart

> [!TIP]
> Bleibt `AUTH_TOKEN` leer, startet beim ersten Aufruf automatisch der Einrichtungsassistent `/setup` zum Festlegen eines starken Zugangscodes (dauerhaft gespeichert mit `0600`-Rechten; schwache Codes wie `admin` oder `123456` werden abgelehnt). Alternativ direkt per `-e AUTH_TOKEN="<starker-code>"` setzen.

### Variante 1: `docker run`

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

<sub>Version fixieren: `:1.0.9` oder `:0.4.1-alpha.1`</sub>

<details>
<summary><b>Market</b> (<code>:latest-market</code>) · Mit vorinstalliertem <code>dshmarket</code> Plugin-Store</summary>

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

<sub>Version fixieren: `:1.0.9-market` oder `:0.4.1-alpha.1-market`</sub>

</details>

<details>
<summary><b>Full</b> (<code>:latest-full</code>) · C/C++-Toolchain + Golang SDK + vorinstallierter Plugin-Store</summary>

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

<sub>Version fixieren: `:1.0.9-full` oder `:0.4.1-alpha.1-full`</sub>

</details>

<details>
<summary><b>Mini</b> (<code>:latest-mini</code>) · Multi-Arch amd64 / arm64</summary>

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

<sub>Mini enthält kein Chromium — **`./data/browser` muss nicht eingebunden werden**. Version fixieren: `:1.0.9-mini` oder `:0.4.1-alpha.1-mini`</sub>

</details>

### Variante 2: `docker compose`

Im Repository-Stammverzeichnis liegen vier Compose-Dateien bereit:

| Compose-Datei | Variante |
|---|---|
| [`docker-compose.yml`](../docker-compose.yml) | Standard `:latest` |
| [`docker-compose.market.yml`](../docker-compose.market.yml) | Market `:latest-market` |
| [`docker-compose.full.yml`](../docker-compose.full.yml) | Full `:latest-full` |
| [`docker-compose.mini.yml`](../docker-compose.mini.yml) | Mini `:latest-mini` |

```bash
# 1. Umgebungsvorlage kopieren (optional: AUTH_TOKEN leer lassen für Assistent oder starken Code eintragen)
cp .env.example .env

# 2. Gewünschte Variante starten
docker compose up -d
# Oder: docker compose -f docker-compose.market.yml up -d
# Oder: docker compose -f docker-compose.full.yml up -d
# Oder: docker compose -f docker-compose.mini.yml up -d
```

### Zugangsadressen

| Einstieg | Adresse | Beschreibung |
|---|---|---|
| DSH-Web-Arbeitsbereich | `http://<HOST_IP>:3080/` | Offizielle DSH-Weboberfläche |
| Admin-Konsole | `http://<HOST_IP>:3080/admin/` | Kernversionen, Plugins, Desktop, Snapshots und Gateway-Sicherheit |
| Zugangscode einrichten | `http://<HOST_IP>:3080/setup` | Automatische Weiterleitung bei leerem `AUTH_TOKEN` |
| Container-Chromium-Desktop | `http://<HOST_IP>:3080/vnc/` | Nur Standard / Market / Full |

---

<a id="screenshots"></a>

## Vorschau

### Arbeitsbereich & Zugangsprüfung

| Zugangsprüfung & Einrichtungsassistent | Offizieller DSH-Web-Arbeitsbereich (`0.4.1-alpha.1`) |
| :---: | :---: |
| ![Zugangsprüfung](../doc/01-login-auth.png) | ![DSH-Arbeitsbereich](../doc/02-dsh-web.png) |
| Öffnet ohne gesetzten Code `/setup` (8 Sprachen & Dunkelmodus) | Natives Streaming komprimierter Ressourcen; automatisches `wss://` unter HTTPS |

### DSH-native Admin-Konsole

| DSH-Kern | Versions- und Update-Zentrale |
| :---: | :---: |
| ![DSH-Kern](../doc/06-admin-tab-dsh.png) | ![Versionszentrale](../doc/remote-test-version-hub.png) |
| Laufzeitstatus, Port / PID, Live-Kernwechsel und npm-Registry | Suite-/Kern-Versionsstatus, Kompatibilitätsmatrix und Neuerungen |

| Erweiterungen & Plugins | Browser & Desktop |
| :---: | :---: |
| ![Erweiterungen & Plugins](../doc/07-admin-tab-plugins.png) | ![Browser & Desktop](../doc/08-admin-tab-desktop.png) |
| Kategorisierte Verwaltung von System-, integrierten und Community-Plugins | 1080p / 2K-Auflösung, CDP-9222-Debugging, Ruhezustand und Hauptschalter |

| Snapshots & Backups | Bestätigung des Wiederherstellungsumfangs |
| :---: | :---: |
| ![Snapshots & Backups](../doc/09-admin-tab-snapshots.png) | ![Wiederherstellung bestätigen](../doc/remote-test-confirm-modal.png) |
| Asynchrones Erstellen von `.dsh`-Snapshots inkl. Import und Download | „Nur Konfiguration“ erhält aktive Sitzungen; „Vollständig“ überschreibt Bestandsdaten |

| Gateway & Sicherheit (Hell) | Gateway & Sicherheit (Dunkel) |
| :---: | :---: |
| ![Gateway Hell](../doc/10-admin-tab-settings.png) | ![Gateway Dunkel](../doc/12-admin-dark-mode.png) |
| Port, Admin-Pfad, Zugangscode, Reverse-Proxy-Vertrauen und Selbstheilung | Dunkles Design gekoppelt an die DSH-Einstellung |

### Container-Desktop & Anmeldeassistent

| Container-Chromium-noVNC-Desktop (`/vnc/`) | DeepSeek-Remote-Anmeldeassistent | Sitzungserkennung & Datenschutzmaske |
| :---: | :---: | :---: |
| ![noVNC-Desktop](../doc/11-vnc-desktop.png) | ![Anmeldeassistent](../doc/a3-remote-bottom-signin-popup.png) | ![Datenschutz](../doc/a3-remote-signed-in.png) |
| Echtes Chromium im Container mit CJK- und Emoji-Darstellung | OAuth-Link kopieren und Callback-URL einfügen für die Fernanmeldung | Doppelklick auf Telefonnummer blendet ein/aus; eigener Anzeigename |

<sub>Virtueller Desktop und Container-Browser sind nur in Standard / Market / Full enthalten; Mini blendet die Einträge automatisch aus.</sub>

---

<a id="env-vars"></a>

## Umgebungsvariablen

| Variable | Standard | Beschreibung |
|---|---|---|
| `AUTH_TOKEN` | *(leer)* | Zugangscode; leer öffnet beim Erstaufruf `/setup`, explizit gesetzt überschreibt den gespeicherten Code |
| `PROXY_PORT` | `3080` | Einheitlicher externer Port (Web, Admin, VNC und `HEALTHCHECK` folgen automatisch) |
| `ADMIN_PATH` | `/admin` | URL-Pfad der Admin-Konsole |
| `VNC_PATH` | `/vnc` | Pfad zum virtuellen noVNC-Desktop *(nur standard / market / full; auf mini 404)* |
| `DSH_HOME` | `/root` | Laufzeit-Stammverzeichnis (für Nicht-Root-Betrieb `/home/dsh` empfohlen) |
| `PUID` / `PGID` | *(leer)* | Optional: korrigiert beim Root-Start Volume-Eigentümer und wechselt per `setpriv` auf UID/GID |
| `DSH_WORKSPACE` | `/workspace` | Standard-Arbeitsverzeichnis für DSH-Projekte |
| `NPM_REGISTRY` | `https://registry.npmmirror.com` | Standard-npm-/-pnpm-Registry (in der Admin-Konsole online umschaltbar und persistent) |
| `TRUST_PROXY` | `0` | Hinter einem vertrauenswürdigen Reverse-Proxy auf `1` setzen (Umgebungsvariable hat Vorrang) |
| `PUBLIC_HOST` | *(leer)* | Kommagetrennte Whitelist öffentlicher Hostnamen für die WebSocket-Herkunftsprüfung |
| `DSH_DESKTOP_ENABLED` | `1` | Virtuellen Container-Desktop aktivieren *(nur standard / market / full)* |
| `DSH_DESKTOP_WIDTH` / `HEIGHT` | `1920` / `1080` | Auflösung des virtuellen Desktops (im Betrieb über die Konsole änderbar) |
| `DSH_SNAPSHOT_TIMEOUT_MS` | `1800000` | Zeitlimit für Snapshot-Erstellung/-Prüfung/-Wiederherstellung in ms (Standard 30 Min.) |
| `DSH_BACKUP_THREADS` | *(auto ≤ 8)* | Thread-Anzahl für parallele `pigz`-Komprimierung (verfügbare Kerne bis max. 8; `1~64` möglich) |
| `DSH_WATCHDOG_*` | `1` / `30000` / `12000` / `3` / `3` / `1800000` | DSH-Core-Watchdog-Parameter (`ENABLED` / `INTERVAL_MS` / `TIMEOUT_MS` / `FAIL_THRESHOLD` / `MAX_RESTARTS` / `RESTART_WINDOW_MS`; live in der Admin-Konsole anpassbar; Umgebungsvariablen haben Vorrang) |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | *(leer)* | Ausgehender Netzwerk-Proxy (ergänzt `NO_PROXY` automatisch um `127.0.0.1,localhost,::1`) |

Die vollständige Vorlage befindet sich in [`.env.example`](../.env.example).

---

<a id="advanced"></a>

## Erweiterter Betrieb

### Nicht-Root-Betrieb (`PUID`/`PGID` & `1001:1001`)

**Modus A: Automatische Rechteanpassung per `PUID` / `PGID` & Privilegienreduktion** (empfohlen bei bestehenden Volumes)

Kein manuelles `chown` erforderlich: das Startskript passt die Volume-Eigentümer an und startet anschließend alle Prozesse per `setpriv` unter der gewünschten UID/GID:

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

**Modus B: Reiner Nicht-Root-Direktstart** (`user: "1001:1001"`)

Verzeichnisrechte vorab auf dem Host setzen:

```bash
mkdir -p ./data/dsh ./data/snapshots ./data/browser ./data/npm ./data/pnpm-cache ./workspace
chown -R 1001:1001 ./data ./workspace
```

Anschließend in `docker-compose.yml` aktivieren:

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
> Kann eine bestehende `0600`-Konfigurationsdatei nach einem Upgrade wegen abweichender UID nicht gelesen werden, schaltet das Gateway auf eine **Fail-Closed-`503`-Sperrseite** mit Dateipfad und Reparaturbefehl, statt zum Einrichtungsassistenten zurückzufallen.

### DeepSeek-Kontoanmeldung (Fernzugriff / Reverse-Proxy)

DeepSeek OAuth akzeptiert ausschließlich `localhost`-Callbacks. Dank integrierter Origin-Normalisierung und dem „DSH Container Helper“-Dialog stehen zwei Wege für die Fernanmeldung bereit:

1. **Lokaler SSH-Tunnel (vollautomatisch)**: `ssh -L 3080:127.0.0.1:3080 <user>@<SERVER_IP>` ausführen und die Anmeldung über `http://localhost:3080/` starten, sodass der Callback direkt lokal ankommt.
2. **Integrierter Dialog / manuelle Callback-Seite**: Unten links im Kontomenü auf „Sign in“ klicken (oder `http://<SERVER_IP>:3080/account/callback` öffnen), über den Link autorisieren und die resultierende Adresse `http://localhost:<port>/oauth/callback?code=...&state=...` unverändert einfügen.

### ARM64-Hosts

Die Variante `mini` (`:latest-mini` / `:1.0.9-mini`) bietet ein Multi-Arch-Manifest für `linux/amd64` + `linux/arm64` und eignet sich für Apple Silicon, Raspberry Pi, RK3588 sowie ARM64-Server:

```bash
docker image inspect ghcr.io/misaka-link/deepseek-harness-docker:latest-mini -f '{{.Architecture}}'
docker run --rm ghcr.io/misaka-link/deepseek-harness-docker:latest-mini node -p process.arch
```

> Beim lokalen Bauen auf physischer ARM64-Hardware sollten mindestens 3 GB freier Arbeitsspeicher für das Kompilieren nativer Module bereitstehen.

---

<a id="changelog"></a>

## Änderungsprotokoll (letzte 3 Versionen)

### v1.0.9

- **Integrierter DSH-Kern auf `@deepseek-ai/dsh@0.4.1-alpha.1` aktualisiert (inkl. Anpassung für `0.4.0-rc.2`)**: Lieferketten-SHA-512-Hash, Helfer-Fallback und `compatibilityV3` (`<=0.4.1-alpha.1`, inklusive `0.4.1-alpha.1` und `0.4.0-rc.2`) synchronisiert sowie Cordis-`0.4.1`-`fiber.isLive`-Schutz in `dsh-browser-desktop` ergänzt; in `0.4.1-alpha.1` ist der Agent-Modus (`ptc`) Standard, während Chat / Traditional in den erweiterten Einstellungen zuschaltbar sind.
- **Vorinstallation von `@hytime/dsh-thinking-effort` aus Market / Full entfernt (#27)**: Vorinstalliert bleibt ausschließlich `dshmarket@latest`, damit Nutzer Community-Plugins nach Bedarf installieren können; bei Volume-Upgrades werden verwaiste Symlinks bereinigt und benutzerinstallierte Versionen beibehalten.
- **Standardwerte des DSH-Core-Watchdogs optimiert & Hot-Apply-Steuerung ergänzt (#28)**: Standard-Intervall auf `30s` und Probe-Timeout auf `12s` angehoben (bei unverändert 3 Fehlversuchen und Schutzschalter mit 3 Neustarts/30 Min.), laufende Probes während Stopp/Versionswechsel ignoriert; 8-sprachige Admin-Konfiguration (sofort wirksam, Zurücksetzen, Schutzschalter-Freigabe) und `DSH_WATCHDOG_*`-Weiterleitung in allen Compose-Dateien sowie `.env.example` ergänzt.

### v1.0.8

- **Integrierter DSH-Kern auf `@deepseek-ai/dsh@0.4.0-rc.1` aktualisiert**: Lieferketten-SHA-512-Hash und Helfer-Fallback synchronisiert; `compatibilityV3` auf `<=0.4.0-rc.1` erweitert (`0.4.0-rc.1` / `0.4.0-alpha.3` / `0.4.0-alpha.2` / `0.3.0-rc.5`); Upstream ergänzt einen integrierten SQLite-FTS5-Volltextsuchindex für Sitzungen sowie stabile Cordis 4.3 / Schemastery 3.21.
- **Reverse-Proxy- / CDN- / WAF-Gateway-Anpassungen & Grenz-Härtung**: Echt-IP-Header für Ali-CDN / Tencent EdgeOne / benutzerdefinierte WAFs sowie sofort wirksame Admin-UI-Schalter (`HEALTHZ_PUBLIC_MINIMAL`, `COOKIE_SAMESITE=strict|lax`, `WS_TRUST_FORWARDED_HOST` und `ORIGIN_VERIFY_ENABLED` / `HEADER` / `SECRET` mit Selbstsperrschutz & 60-s-Auto-Rollback), 65-s-HTTP-Keep-Alive-Abgleich, 20-s-SSE-Heartbeat, Anti-Caching für Stream/HTML/API/Snapshots mit `O_NOFOLLOW` sowie Härtung der Loopback-Proxy- und portübergreifenden WebSocket-Grenzen ergänzt.

### v1.0.7

- **Integrierter DSH-Kern auf `@deepseek-ai/dsh@0.4.0-alpha.1` aktualisiert**: Lieferketten-SHA-512-Hash und Helfer-Fallback synchronisiert; `compatibilityV3` (`>=0.5.0-0`-Grenze) bei eingefrorener `compatibilityV2` für `v1.0.4~v1.0.6`-Container eingeführt; Bereinigung eingestellter Bundles, Nicht-Web-Host-Filter und Schutz von `landlock-run` / `libvips` ergänzt (Hinweis: `0.4.0-alpha.1` migriert `workspace`/`schedule` einseitig auf v3; für Downgrades auf `0.3.x` Snapshot mitwiederherstellen).
- **Einheitliche Echt-IP-Auflösung & Hot-Apply-IP-Zugriffslisten**: `TRUSTED_PROXIES`-CIDR-Prüfung, `CLIENT_IP_HEADER`-Presets, Live-Verbindungsdiagnose und sofort wirksame IP-Allowlist/Denylist (`IP_ACL_MODE` / `IP_ALLOWLIST` / `IP_DENYLIST` / `IP_ALLOWLIST_EMERGENCY`) mit IPv4/IPv6-CIDR, Selbstsperrschutz, 60-s-Bestätigungs-Rollback und sofortigem WebSocket-Kick hinzugefügt; Header-Spoofing durch nicht vertrauenswürdige Proxys sowie fehlendes Rate-Limiting bei Bearer/Header-Auth behoben.

Die vollständige Änderungshistorie wird in [CHANGELOG.md](../CHANGELOG.md) (auf Chinesisch) geführt; ältere `0.x`-Versionen sind im Branch `low` archiviert.

---

## Danksagung

Architektur und Containerisierung wurden durch folgende Open-Source-Projekte inspiriert:

- [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- [runzhliu/deepseek-harness-docker](https://github.com/runzhliu/deepseek-harness-docker)
- [smanx/deepseek-harness-docker](https://github.com/smanx/deepseek-harness-docker)
