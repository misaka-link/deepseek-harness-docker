<div align="center">

# DeepSeek Harness Docker

[简体中文](../README.md) · **English** · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [日本語](README.ja.md)

Turnkey containerized suite for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)<br>
Unified Secure Gateway · Native-styled Web Admin Console · Container Virtual Desktop · Config Snapshots — up with a single command.

[![Suite](https://img.shields.io/badge/Suite-v1.0.4-111827?style=flat-square)](../CHANGELOG.md)
[![DSH Engine](https://img.shields.io/badge/DSH_Engine-%E2%89%A5_0.2.3--alpha.2-4D6BFE?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases)
[![Node.js](https://img.shields.io/badge/Node.js-24.22.3-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Debian](https://img.shields.io/badge/Debian-13_Trixie-A81D33?style=flat-square&logo=debian&logoColor=white)](https://www.debian.org/)
[![Arch](https://img.shields.io/badge/Arch-amd64_%C2%B7_arm64_(mini)-6B7280?style=flat-square)](#variants)
[![GHCR](https://img.shields.io/badge/GHCR-deepseek--harness--docker-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/misaka-link/deepseek-harness-docker/pkgs/container/deepseek-harness-docker)

Suite Version `1.0.4` ｜ Compatible with official DSH Core `>= 0.2.3-alpha.2` (bundled `0.3.0-rc.1`)

**[Image Variants](#variants)** · **[Quick Start](#quick-start)** · **[Screenshots](#screenshots)** · **[Environment Variables](#env-vars)** · **[Advanced Deployment](#advanced)** · **[Changelog](#changelog)**

<sub>[Official DSH Repo](https://github.com/deepseek-ai/deepseek-harness) · [Official Releases](https://github.com/deepseek-ai/deepseek-harness/releases) · [npm `@deepseek-ai/dsh`](https://www.npmjs.com/package/@deepseek-ai/dsh) · [Suite Releases](https://github.com/misaka-link/deepseek-harness-docker/releases)</sub>

</div>

<!-- legacy-archive-tags-start -->
> [!IMPORTANT]
> **Legacy Engine (`<= 0.2.2`) Notice**: The `1.0.0+` mainline targets `@deepseek-ai/dsh >= 0.2.3-alpha.2` while maintaining seamless upgrade compatibility for existing `0.x` volumes and historical snapshots. To keep running DSH `<= 0.2.2`, switch to the `low` archive branch or pull `:v0.2.16` / `:v0.2.16-market` / `:v0.2.16-mini` explicitly.
<!-- legacy-archive-tags-end -->

## Key Features

| | |
|---|---|
| **DSH-Native Web Admin** | Unified visual design matching official DSH; 8 UI languages (`zh` / `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`) and Light / Dark / System / Follow-DSH themes with zero first-paint flash |
| **Live Core Switching** | Switch official DSH core versions online with minimum-engine guardrails, pre-switch snapshots, and automatic rollback on boot failure |
| **Config Snapshots** | Asynchronous `.dsh` snapshot archiving, external import, and dual-mode restore ("Config Only" vs. "Full Restore") |
| **Container Virtual Desktop** | Built-in Chromium + noVNC (`/vnc/`) paired with `dsh-browser-desktop` for AI-driven web automation and screenshots |
| **Secure Gateway** | Strong-passcode setup wizard, reverse-proxy trust policy, WebSocket same-origin checks, and fail-closed `503` lock when config files are unreadable |
| **Non-root Execution** | Supports `PUID` / `PGID` automatic ownership fixup with `setpriv` privilege drop, or pure non-root startup via `user: "1001:1001"` |
| **Smooth Upgrades** | Existing `0.1.x` / `0.2.x` data volumes mount directly, preserving sessions, path mappings, and legacy snapshot restore compatibility |

---

<a id="variants"></a>

## Image Variants

All four variants share the exact same DSH core, secure gateway, snapshot engine, and admin console — differing only in bundled toolchains and the desktop stack.

| | **Standard** | **Market** | **Full** | **Mini** |
|---|:---:|:---:|:---:|:---:|
| **Image Tag** | **`:latest`** | **`:latest-market`** | **`:latest-full`** | **`:latest-mini`** |
| **Best For** | Daily driver · Recommended | Ready-to-use · Recommended | Full-stack native dev | Low-RAM VPS / ARM hosts |
| **Base Image** | `trixie-slim` | `trixie-slim` | `trixie` (full) | `trixie-slim` (pruned) |
| **Unpacked Size** | **`~3.85 GB`** | **`~3.87 GB`** | **`~5.41 GB`** | **`~1.87 GB`** |
| **DSH Core · Gateway · Snapshots · 8-Lang Console** | ✅ | ✅ | ✅ | ✅ |
| **Chromium + noVNC Desktop** | ✅ | ✅ | ✅ | — |
| **GitHub CLI (`gh`)** | ✅ | ✅ | ✅ | — |
| **Preinstalled Plugin Store** (`dshmarket` + Thinking Effort) | — | ✅ | ✅ | — |
| **C/C++ Toolchain** (`gcc` / `g++` / `make`) | — | — | ✅ | — |
| **Official Golang SDK** | — | — | ✅ | — |
| **Architectures** | `amd64` | `amd64` | `amd64` | `amd64` + `arm64` |

> **How to choose**: Pick `:latest` for daily workloads; `:latest-market` for preinstalled community plugin store; `:latest-full` for compiling native C/C++ addons or Go projects; `:latest-mini` for Raspberry Pi, Apple Silicon, or low-memory VPS hosts.

- **Market / Full preinstalled plugins**: `dshmarket` and `@hytime/dsh-thinking-effort` are registered with standard npm semver ranges and can be updated online via `dshmarket` or DSH's built-in plugin manager, persisting across container restarts.
- **Mini pruning scope**: Physically removes Chromium / noVNC desktop stack, Golang, and `gh` (`/vnc` returns 404, desktop APIs return 403, and the admin console hides desktop entries automatically); the client sidebar browser remains intact.

<details>
<summary><b>Tagging Convention</b>: Floating tags, pinned version tags, and aliases</summary>

<br>

Registry: `ghcr.io/misaka-link/deepseek-harness-docker`. Every release publishes floating tags, pinned suite version tags, and pinned bundled DSH core version tags.

| Variant | Floating Tag | Suite Version Pinned | Bundled DSH Pinned | Aliases | Architectures |
|---|---|---|---|---|---|
| Standard | `:latest` | `:1.0.4` · `:v1.0.4` | `:0.3.0-rc.1` · `:dsh-0.3.0-rc.1` | `:standard` · `:latest-standard` | `linux/amd64` |
| Market | `:latest-market` | `:1.0.4-market` · `:v1.0.4-market` | `:0.3.0-rc.1-market` · `:dsh-0.3.0-rc.1-market` | `:market` | `linux/amd64` |
| Full | `:latest-full` | `:1.0.4-full` · `:v1.0.4-full` | `:0.3.0-rc.1-full` · `:dsh-0.3.0-rc.1-full` | `:full` | `linux/amd64` |
| Mini | `:latest-mini` | `:1.0.4-mini` · `:v1.0.4-mini` | `:0.3.0-rc.1-mini` · `:dsh-0.3.0-rc.1-mini` | `:mini` | `linux/amd64` · `linux/arm64` |

Base images: Standard / Market / Mini use `node:24.22.3-trixie-slim`; Full uses `node:24.22.3-trixie`.

</details>

---

<a id="quick-start"></a>

## Quick Start

> [!TIP]
> Leave `AUTH_TOKEN` empty to launch the `/setup` strong-passcode wizard on first visit (persisted with `0600` permissions; rejects weak passcodes like `admin` or `123456`), or pass `-e AUTH_TOKEN="<strong-passcode>"` directly.

### Option 1: `docker run`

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

<sub>Pin version: `:1.0.4` or `:0.3.0-rc.1`</sub>

<details>
<summary><b>Market</b> (<code>:latest-market</code>) · Preinstalled <code>dshmarket</code> &amp; Thinking Effort plugin</summary>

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

<sub>Pin version: `:1.0.4-market` or `:0.3.0-rc.1-market`</sub>

</details>

<details>
<summary><b>Full</b> (<code>:latest-full</code>) · C/C++ toolchain + Golang SDK + preinstalled plugins</summary>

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

<sub>Pin version: `:1.0.4-full` or `:0.3.0-rc.1-full`</sub>

</details>

<details>
<summary><b>Mini</b> (<code>:latest-mini</code>) · Multi-arch amd64 / arm64</summary>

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

<sub>Mini omits Chromium — **no `./data/browser` mount needed**. Pin version: `:1.0.4-mini` or `:0.3.0-rc.1-mini`</sub>

</details>

### Option 2: `docker compose`

Four Compose files are provided in the repository root:

| Compose File | Variant |
|---|---|
| [`docker-compose.yml`](../docker-compose.yml) | Standard `:latest` |
| [`docker-compose.market.yml`](../docker-compose.market.yml) | Market `:latest-market` |
| [`docker-compose.full.yml`](../docker-compose.full.yml) | Full `:latest-full` |
| [`docker-compose.mini.yml`](../docker-compose.mini.yml) | Mini `:latest-mini` |

```bash
# 1. Copy environment template (optional: leave AUTH_TOKEN empty for setup wizard, or set a strong passcode)
cp .env.example .env

# 2. Start your preferred variant
docker compose up -d
# Or: docker compose -f docker-compose.market.yml up -d
# Or: docker compose -f docker-compose.full.yml up -d
# Or: docker compose -f docker-compose.mini.yml up -d
```

### Entry Points

| Entry | URL | Description |
|---|---|---|
| DSH Web Workspace | `http://<HOST_IP>:3080/` | Official DSH Web interface |
| Web Admin Console | `http://<HOST_IP>:3080/admin/` | Core versions, plugins, desktop, snapshots, and gateway security |
| Passcode Setup Wizard | `http://<HOST_IP>:3080/setup` | Auto-redirected on first visit when `AUTH_TOKEN` is unset |
| Container Chromium Desktop | `http://<HOST_IP>:3080/vnc/` | Standard / Market / Full only |

---

<a id="screenshots"></a>

## Screenshots

### Workspace & Access Verification

| Access Verification & Setup Wizard | Official DSH Web Workspace (`0.3.0-rc.1`) |
| :---: | :---: |
| ![Access Verification](../doc/01-login-auth.png) | ![DSH Web Workspace](../doc/02-dsh-web.png) |
| Launches `/setup` strong-passcode wizard when unconfigured, with 8 languages and dark mode | Native streaming compression passthrough; auto-upgrades to `wss://` over HTTPS |

### DSH-Native Admin Console

| DSH Core | Version & Update Center |
| :---: | :---: |
| ![DSH Core](../doc/06-admin-tab-dsh.png) | ![Version & Update Center](../doc/remote-test-version-hub.png) |
| Runtime status, port / PID, live core version switching, and npm registry | Dual suite/core version status, compatibility matrix, and release highlights |

| Extensions & Plugins | Browser & Desktop |
| :---: | :---: |
| ![Extensions & Plugins](../doc/07-admin-tab-plugins.png) | ![Browser & Desktop](../doc/08-admin-tab-desktop.png) |
| Categorized core, built-in, and community plugins with one-click toggle, uninstall, and reinstall | 1080p / 2K resolution, CDP 9222 debugging, idle sleep, and master desktop switch |

| Snapshots & Backups | Restore Scope Confirmation |
| :---: | :---: |
| ![Snapshots & Backups](../doc/09-admin-tab-snapshots.png) | ![Restore Confirmation](../doc/remote-test-confirm-modal.png) |
| Async `.dsh` snapshot packaging with external import and download | "Config Only" preserves active sessions; "Full Restore" overwrites all runtime data |

| Gateway & Security (Light) | Gateway & Security (Dark) |
| :---: | :---: |
| ![Gateway & Security Light](../doc/10-admin-tab-settings.png) | ![Gateway & Security Dark](../doc/12-admin-dark-mode.png) |
| Port, admin path, passcode, reverse-proxy trust, and crash auto-healing | Dark theme synced live with DSH theme preferences |

### Container Desktop & Sign-in Helper

| Container Chromium noVNC Desktop (`/vnc/`) | DeepSeek Remote Sign-in Helper | Session Detection & Privacy Masking |
| :---: | :---: | :---: |
| ![noVNC Desktop](../doc/11-vnc-desktop.png) | ![Remote Sign-in Helper](../doc/a3-remote-bottom-signin-popup.png) | ![Privacy Masking](../doc/a3-remote-signed-in.png) |
| Real Chromium inside the container with CJK and Emoji rendering | Copy OAuth URL and paste callback URL to complete remote login | Double-click phone number to toggle blur/reveal; custom display name |

<sub>Virtual desktop and container browser are included in Standard / Market / Full images only; Mini hides these entries automatically.</sub>

---

<a id="env-vars"></a>

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `AUTH_TOKEN` | *(empty)* | Access passcode; leaving it empty opens `/setup` on first visit, while setting it explicitly overrides the persisted passcode |
| `PROXY_PORT` | `3080` | Unified external listen port (Web, Admin, VNC, and `HEALTHCHECK` follow automatically) |
| `ADMIN_PATH` | `/admin` | Web Admin Console URL path |
| `VNC_PATH` | `/vnc` | noVNC virtual desktop path *(Standard / Market / Full only; returns 404 on Mini)* |
| `DSH_HOME` | `/root` | Runtime home directory (set to `/home/dsh` for non-root deployments) |
| `PUID` / `PGID` | *(empty)* | Optional: when started as root, fixes volume ownership and drops privileges via `setpriv` |
| `DSH_WORKSPACE` | `/workspace` | Default DSH project workspace directory |
| `NPM_REGISTRY` | `https://registry.npmmirror.com` | Default npm / pnpm registry (switchable online in Admin Console and persisted) |
| `TRUST_PROXY` | `0` | Set to `1` behind a trusted reverse proxy (explicit env var takes precedence over persisted config) |
| `PUBLIC_HOST` | *(empty)* | Allowed public `Host` header whitelist (comma-separated, for WebSocket origin checks; explicit env var takes precedence) |
| `DSH_DESKTOP_ENABLED` | `1` | Enable container virtual desktop *(Standard / Market / Full only)* |
| `DSH_DESKTOP_WIDTH` / `HEIGHT` | `1920` / `1080` | Virtual desktop resolution (adjustable live in Admin Console) |
| `DSH_SNAPSHOT_TIMEOUT_MS` | `1800000` | Snapshot create/verify/restore timeout in ms (default 30 min; HTTP server timeouts scale automatically) |
| `DSH_BACKUP_THREADS` | *(auto ≤ 8)* | `pigz` parallel compression thread count (defaults to available cores capped at 8; supports `1~64`) |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | *(empty)* | Outbound network proxy (automatically appends `127.0.0.1,localhost,::1` to `NO_PROXY` when enabled) |

See [`.env.example`](../.env.example) for the full template.

---

<a id="advanced"></a>

## Advanced Deployment

### Non-root Deployment (`PUID`/`PGID` & `1001:1001`)

**Mode A: `PUID` / `PGID` Automatic Ownership Fixup & Privilege Drop** (recommended when migrating existing volumes)

No manual `chown` required — the entrypoint adjusts volume ownership as `root` and drops privileges via `setpriv` for all runtime processes:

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

**Mode B: Pure Non-root Startup** (`user: "1001:1001"`)

Prepare directory ownership on the host first:

```bash
mkdir -p ./data/dsh ./data/snapshots ./data/browser ./data/npm ./data/pnpm-cache ./workspace
chown -R 1001:1001 ./data ./workspace
```

Then configure `docker-compose.yml`:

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
> If an existing `0600` config file in the volume cannot be read due to UID mismatch after an upgrade, the gateway enters a **fail-closed `503` security lock page** displaying the exact file path and remediation command rather than falling back to `/setup`.

### DeepSeek Account Sign-in (Remote / Reverse Proxy)

DeepSeek platform OAuth only accepts `localhost` callback URLs. Built-in callback origin normalization and the "DSH Container Helper" popup support two remote login workflows:

1. **SSH Local Port Forwarding (fully automatic)**: Run `ssh -L 3080:127.0.0.1:3080 <user>@<SERVER_IP>` and initiate login from `http://localhost:3080/` so the OAuth callback lands directly on localhost.
2. **Built-in Helper Popup / Manual Callback Page**: Click **Sign in** in the bottom-left account menu (or open `http://<SERVER_IP>:3080/account/callback`), complete authorization via the login link, and paste the resulting `http://localhost:<port>/oauth/callback?code=...&state=...` URL from your browser's address bar without editing the hostname.

### ARM64 Hosts

The `mini` variant (`:latest-mini` / `:1.0.4-mini`) ships a multi-arch `linux/amd64` + `linux/arm64` manifest for Apple Silicon, Raspberry Pi, RK3588, and ARM64 cloud servers:

```bash
docker image inspect ghcr.io/misaka-link/deepseek-harness-docker:latest-mini -f '{{.Architecture}}'
docker run --rm ghcr.io/misaka-link/deepseek-harness-docker:latest-mini node -p process.arch
```

> When building the image locally on physical ARM64 hardware, reserve at least 3 GB of free RAM for native module compilation.

---

<a id="changelog"></a>

## Changelog (Latest 3 Releases)

### v1.0.4

- **Upgrade built-in DSH core to `@deepseek-ai/dsh@0.3.0-rc.1`**: Synced supply-chain integrity hash and helper fallback version; introduced `compatibilityV2` (`<0.4.0-0` ceiling) while freezing legacy blocks for older containers; adapted server `auth-bypass` for `TokenLoginPeers` / `Device Hub` with dual-generation (`0.2.3+` / `0.3.0+`) compatibility and zero multi-browser device conflicts.
- **Add 1-click switches for Official Optional & hidden DSH bundles**: Added an 8-language **Official** category in Extensions & Plugins to toggle all 18 Linux-Web official optional bundles, including capabilities hidden in DSH native UI (**LiveShare**, **SSH Exec Host**, **Worktree Tool**, **Session Search**, and **Ralph**).
- **Add MCP Connector OAuth callback relay & opt-in public passthrough toggle**: Extended `/account/callback` manual paste relay to `/mcp/oauth/callback/<sha256>` (Notion / Linear / custom OAuth MCP connectors) and added the 8-language `mcpOauthCallbackPublic` (`MCP_OAUTH_CALLBACK_PUBLIC`, off by default) toggle in Gateway Settings.
- **Harden large streaming uploads, volume migration & snapshots**: Refresh proxy header-wait timeouts on upload chunks for up-to-5-GiB DeepSeek chat import archives, re-exchange upstream cookies on WebSocket `401`, auto-migrate `dsh-client-ui-environment` -> `dsh-client-ui-exec-host`, prune retired `0.3.0` bundles, exclude `cache/` & `*.sqlite-shm` from snapshots, and relocate SQLite markers across `DSH_HOME` restores.

### v1.0.3

- **Upgrade built-in DSH core to `@deepseek-ai/dsh@0.2.3-alpha.4`**: Synced supply-chain integrity hash, compatibility matrix (upper bound `<=0.2.3-alpha.4`, minimum floor `0.2.3-alpha.2`), and built-in helper client fallback version.
- **Fix DeepSeek account OAuth login & callback `Host` alignment (PR #25)**: Add `oauthCallbackPublic` (`OAUTH_CALLBACK_PUBLIC`) toggle (off by default for manual callback paste), forward normalized loopback `Host`, enforce strict `302` exchange validation, preserve explicit ports on HTTP `:80` / HTTPS localhost, and unwrap `0.2.3+` account status streams.
- **Add 8-language README documentation & sync gate**: Added localized READMEs under `i18n/` (`en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`) with automated version, tag, switcher, and link consistency checks.

### v1.0.2

- **Upgraded bundled DSH core to `@deepseek-ai/dsh@0.2.3-alpha.3`**: Synced supply-chain integrity hash and compatibility matrix (`<=0.2.3-alpha.3` upper bound, `0.2.3-alpha.2` minimum baseline); `standard` / `market` / `full` variants support native Linux LibreOffice document processing, speech-to-text / TTS, and connector management out of the box.
- **Disabled Chromium crash-restore bubble by default**: Injects `--hide-crash-restore-bubble`, cleans stale inactive `Singleton*` lock files on browser start/stop, and atomically resets unclean exit flags across persistent Chromium profiles to prevent "Restore pages?" prompts and cross-container lock conflicts.
- **Pruned native LibreOffice binaries in `mini`**: Automatically strips `libreoffice-kit-linux-{x64,arm64}-glibc` native binaries during `mini` builds while keeping package shells intact, shrinking unpacked `mini` size to `~1.87 GB`.
- **Retired package cleanup & version metadata hardening**: Added `0.2.3-alpha.3` retired packages to volume startup cleanup and fixed false "unadapted" warnings caused by stale remote `version.json` responses with the same suite version.

Full release history is maintained in [CHANGELOG.md](../CHANGELOG.md); `0.x` historical releases are archived on the `low` branch.

---

## Acknowledgements

Architecture and containerization drew inspiration from the following open-source projects:

- [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- [runzhliu/deepseek-harness-docker](https://github.com/runzhliu/deepseek-harness-docker)
- [smanx/deepseek-harness-docker](https://github.com/smanx/deepseek-harness-docker)
