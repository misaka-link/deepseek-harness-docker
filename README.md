<div align="center">

# DeepSeek Harness Docker

**简体中文** · [English](i18n/README.en.md) · [Español](i18n/README.es.md) · [Français](i18n/README.fr.md) · [Deutsch](i18n/README.de.md) · [Русский](i18n/README.ru.md) · [Português](i18n/README.pt.md) · [日本語](i18n/README.ja.md)

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的开箱即用容器化套件<br>
统一安全网关 · DSH 同源 Web Admin 控制台 · 容器虚拟桌面 · 配置快照，一条命令启动。

[![Suite](https://img.shields.io/badge/Suite-v1.0.9-111827?style=flat-square)](CHANGELOG.md)
[![DSH Engine](https://img.shields.io/badge/DSH_Engine-%E2%89%A5_0.2.3--alpha.2-4D6BFE?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases)
[![Node.js](https://img.shields.io/badge/Node.js-24.22.3-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Debian](https://img.shields.io/badge/Debian-13_Trixie-A81D33?style=flat-square&logo=debian&logoColor=white)](https://www.debian.org/)
[![Arch](https://img.shields.io/badge/Arch-amd64_%C2%B7_arm64_(mini)-6B7280?style=flat-square)](#镜像选型)
[![GHCR](https://img.shields.io/badge/GHCR-deepseek--harness--docker-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/misaka-link/deepseek-harness-docker/pkgs/container/deepseek-harness-docker)

本项目工程版本 `1.0.9` ｜ 兼容官方 DSH 核心 `>= 0.2.3-alpha.2`（当前内置 `0.4.1-alpha.1`）

**[镜像选型](#镜像选型)** · **[快速启动](#快速启动)** · **[界面预览](#界面预览)** · **[环境变量](#环境变量)** · **[进阶部署](#进阶部署)** · **[更新日志](#更新日志)**

<sub>[官方 DSH 仓库](https://github.com/deepseek-ai/deepseek-harness) · [官方 Releases](https://github.com/deepseek-ai/deepseek-harness/releases) · [npm `@deepseek-ai/dsh`](https://www.npmjs.com/package/@deepseek-ai/dsh) · [本项目 Releases](https://github.com/misaka-link/deepseek-harness-docker/releases)</sub>

</div>

<!-- legacy-archive-tags-start -->
> [!IMPORTANT]
> **旧引擎（`<= 0.2.2`）支持说明**：`1.0.0` 主线聚焦 `@deepseek-ai/dsh >= 0.2.3-alpha.2` 并保留对存量 `0.x` 数据卷与历史快照的无缝升级兼容。如需继续运行 `<= 0.2.2` 旧版 DSH 引擎，请切换至 `low` 归档分支或显式拉取 `:v0.2.16` / `:v0.2.16-market` / `:v0.2.16-mini` 镜像。
<!-- legacy-archive-tags-end -->

## 核心能力

| | |
|---|---|
| **DSH 同源 Web Admin** | 与官方 DSH 统一的视觉规范；8 种界面语言（`zh` / `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`），浅色 / 深色 / 跟随系统 / 跟随 DSH 主题，首屏无闪烁 |
| **核心版本热切换** | 在线切换官方 DSH 核心版本，内置引擎下限阻断、切换前快照与启动失败自动回滚 |
| **配置快照** | 异步打包 `.dsh` 配置快照，支持外部导入与「仅恢复配置 / 完整全量」双模式还原 |
| **容器虚拟桌面** | 内置 Chromium + noVNC（`/vnc/`），配合 `dsh-browser-desktop` 插件支持 AI 操控网页与截屏 |
| **安全网关** | 强口令初始化向导、反代信任策略、WebSocket 同源校验；配置不可读时 fail-closed `503` 锁止 |
| **非 root 运行** | 支持 `PUID` / `PGID` 自动修正属主后 `setpriv` 降权，或 `user: "1001:1001"` 纯非 root 启动 |
| **平滑升级** | 存量 `0.1.x` / `0.2.x` 数据卷直接挂载启动，保留会话、路径映射与历史快照还原能力 |

---

## 镜像选型

四档变体共用同一套 DSH 核心、安全网关、快照与管理控制台，差异仅在附带的工具链与桌面栈。

| | **标准版** | **插件商店版** | **完全体版** | **轻量精简版** |
|---|:---:|:---:|:---:|:---:|
| **镜像标签** | **`:latest`** | **`:latest-market`** | **`:latest-full`** | **`:latest-mini`** |
| **定位** | 日常主力 · 推荐 | 开箱即用 · 推荐 | 重度全栈研发 | 低配 VPS / ARM 主机 |
| **基础底座** | `trixie-slim` | `trixie-slim` | `trixie`（全量） | `trixie-slim`（C 档瘦身） |
| **镜像体积（解压落盘）** | **约 `3.85 GB`** | **约 `3.87 GB`** | **约 `5.41 GB`** | **约 `1.87 GB`** |
| **DSH 核心 · 网关 · 快照 · 8 语言控制台** | ✅ | ✅ | ✅ | ✅ |
| **Chromium + noVNC 虚拟桌面** | ✅ | ✅ | ✅ | — |
| **GitHub CLI (`gh`)** | ✅ | ✅ | ✅ | — |
| **预装插件商店**（`dshmarket`） | — | ✅ | ✅ | — |
| **C/C++ 编译链**（`gcc` / `g++` / `make`） | — | — | ✅ | — |
| **官方 Golang SDK** | — | — | ✅ | — |
| **支持架构** | `amd64` | `amd64` | `amd64` | `amd64` + `arm64` |

> **怎么选**：日常使用选 `:latest`；希望插件商店开箱即用选 `:latest-market`；需要编译原生模块或开发 Go 项目选 `:latest-full`；树莓派、Apple Silicon、低配 VPS 选 `:latest-mini`。

- **Market / Full 预装插件**：仅预装 `dshmarket` 并以标准 npm semver 范围注册，可通过 `dshmarket` 或 DSH 内置插件管理一键在线更新（更新结果写入数据卷，容器重启后保持），其余社区插件可直接在插件市场内按需安装。
- **Mini 精简范围**：物理移除 Chromium / noVNC 桌面栈、Golang 与 `gh`，`/vnc` 返回 404、桌面 API 返回 403，管理控制台自动隐藏对应入口；客户端侧边栏浏览器完整保留。

<details>
<summary><b>标签规范</b>：浮动标签、版本锁定标签与别名</summary>

<br>

镜像仓库：`ghcr.io/misaka-link/deepseek-harness-docker`。每次构建同时发布浮动标签、本项目工程版本标签与内置官方 DSH 版本标签。

| 变体 | 浮动标签 | 工程版本锁定 | 内置 DSH 版本锁定 | 别名 | 架构 |
|---|---|---|---|---|---|
| 标准版 | `:latest` | `:1.0.9` · `:v1.0.9` | `:0.4.1-alpha.1` · `:dsh-0.4.1-alpha.1` | `:standard` · `:latest-standard` | `linux/amd64` |
| 插件商店版 | `:latest-market` | `:1.0.9-market` · `:v1.0.9-market` | `:0.4.1-alpha.1-market` · `:dsh-0.4.1-alpha.1-market` | `:market` | `linux/amd64` |
| 完全体版 | `:latest-full` | `:1.0.9-full` · `:v1.0.9-full` | `:0.4.1-alpha.1-full` · `:dsh-0.4.1-alpha.1-full` | `:full` | `linux/amd64` |
| 轻量精简版 | `:latest-mini` | `:1.0.9-mini` · `:v1.0.9-mini` | `:0.4.1-alpha.1-mini` · `:dsh-0.4.1-alpha.1-mini` | `:mini` | `linux/amd64` · `linux/arm64` |

底座镜像：Standard / Market / Mini 基于 `node:24.22.3-trixie-slim`，Full 基于 `node:24.22.3-trixie`。

</details>

---

## 快速启动

> [!TIP]
> 留空 `AUTH_TOKEN` 时，首次访问任意页面会自动进入 `/setup` 初始化向导创建强口令（以 `0600` 权限持久化，拒绝 `admin` / `123456` 等常见弱口令）；也可通过 `-e AUTH_TOKEN="<强口令>"` 直接指定。

### 方式一：`docker run`

**标准版**（`:latest` / `:standard`）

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

<sub>锁定版本：`:1.0.9` 或 `:0.4.1-alpha.1`</sub>

<details>
<summary><b>插件商店版</b>（<code>:latest-market</code>）· 预装 <code>dshmarket</code> 插件商店</summary>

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

<sub>锁定版本：`:1.0.9-market` 或 `:0.4.1-alpha.1-market`</sub>

</details>

<details>
<summary><b>完全体版</b>（<code>:latest-full</code>）· C/C++ 编译链 + Golang SDK + 预装插件商店</summary>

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

<sub>锁定版本：`:1.0.9-full` 或 `:0.4.1-alpha.1-full`</sub>

</details>

<details>
<summary><b>轻量精简版</b>（<code>:latest-mini</code>）· amd64 / arm64 双架构</summary>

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

<sub>Mini 镜像不含 Chromium，**无需挂载 `./data/browser`**。锁定版本：`:1.0.9-mini` 或 `:0.4.1-alpha.1-mini`</sub>

</details>

### 方式二：`docker compose`

仓库根目录提供四套编排文件：

| 编排文件 | 对应变体 |
|---|---|
| [`docker-compose.yml`](docker-compose.yml) | 标准版 `:latest` |
| [`docker-compose.market.yml`](docker-compose.market.yml) | 插件商店版 `:latest-market` |
| [`docker-compose.full.yml`](docker-compose.full.yml) | 完全体版 `:latest-full` |
| [`docker-compose.mini.yml`](docker-compose.mini.yml) | 轻量精简版 `:latest-mini` |

```bash
# 1. 复制环境变量模板（可选：留空 AUTH_TOKEN 走首屏安全向导，或填入自定义强口令）
cp .env.example .env

# 2. 按需启动对应变体
docker compose up -d
# 或：docker compose -f docker-compose.market.yml up -d
# 或：docker compose -f docker-compose.full.yml up -d
# 或：docker compose -f docker-compose.mini.yml up -d
```

### 访问入口

| 入口 | 地址 | 说明 |
|---|---|---|
| DSH Web 工作区 | `http://<主机IP>:3080/` | 官方 DSH Web 交互界面 |
| Web Admin 控制台 | `http://<主机IP>:3080/admin/` | 核心版本、插件、桌面、快照与网关设置 |
| 首次初始化口令 | `http://<主机IP>:3080/setup` | 未设置 `AUTH_TOKEN` 时自动跳转 |
| 容器 Chromium 桌面 | `http://<主机IP>:3080/vnc/` | 仅 Standard / Market / Full |

---

## 界面预览

### 工作区与安全认证

| 访问认证与初始化向导 | 官方 DSH Web 工作区（`0.4.1-alpha.1`） |
| :---: | :---: |
| ![访问认证](doc/01-login-auth.png) | ![DSH Web 工作区](doc/02-dsh-web.png) |
| 未配置口令时进入 `/setup` 强口令向导，支持 8 语言与深色模式 | 原生压缩资源透传，HTTPS 下自动升级 `wss://` |

### DSH 同源管理控制台

| DSH 核心管理 | 版本与更新控制中心 |
| :---: | :---: |
| ![DSH 核心管理](doc/06-admin-tab-dsh.png) | ![版本与更新控制中心](doc/remote-test-version-hub.png) |
| 运行状态、端口 / PID、核心版本切换与 npm 软件源 | 套件 / 核心双版本状态、适配矩阵与更新要点 |

| 拓展与插件 | 浏览器与虚拟桌面 |
| :---: | :---: |
| ![拓展与插件](doc/07-admin-tab-plugins.png) | ![浏览器与虚拟桌面](doc/08-admin-tab-desktop.png) |
| 系统核心 / 内置插件 / 社区拓展分类管理，一键启停、卸载与重装 | 1080p / 2K 分辨率、CDP 9222 远程调试、空闲休眠与桌面总开关 |

| 配置快照与备份 | 快照还原范围确认 |
| :---: | :---: |
| ![配置快照与备份](doc/09-admin-tab-snapshots.png) | ![快照还原确认](doc/remote-test-confirm-modal.png) |
| 异步打包 `.dsh` 配置快照，支持外部导入与下载 | 「仅恢复配置」保留现网会话，「完整全量」覆盖现有数据 |

| 网关与系统安全（浅色） | 网关与系统安全（深色） |
| :---: | :---: |
| ![网关与系统安全 浅色](doc/10-admin-tab-settings.png) | ![网关与系统安全 深色](doc/12-admin-dark-mode.png) |
| 端口、管理路径、访问口令、反代信任与崩溃自愈策略 | 深色主题，与 DSH 主题设置联动 |

### 容器桌面与远程登录助手

| 容器 Chromium noVNC 桌面（`/vnc/`） | DeepSeek 远程登录助手 | 登录态检测与隐私打码 |
| :---: | :---: | :---: |
| ![容器 noVNC 桌面](doc/11-vnc-desktop.png) | ![远程登录助手](doc/a3-remote-bottom-signin-popup.png) | ![登录态与手机号打码](doc/a3-remote-signed-in.png) |
| 容器内真实 Chromium，支持中日英与 Emoji 渲染 | 复制登录链接、粘贴回调地址完成远程登录 | 双击手机号切换模糊 / 还原，支持自定义昵称 |

<sub>虚拟桌面与容器浏览器仅在 Standard / Market / Full 镜像中提供，Mini 镜像自动隐藏对应入口。</sub>

---

## 环境变量

| 变量名 | 默认值 | 说明 |
|---|---|---|
| `AUTH_TOKEN` | *(空)* | 访问认证码；留空时首次访问进入 `/setup` 强口令初始化向导，显式填写则覆盖持久化口令 |
| `PROXY_PORT` | `3080` | 统一对外监听端口（Web、Admin、VNC 及 `HEALTHCHECK` 探活均自动跟随） |
| `ADMIN_PATH` | `/admin` | Web Admin 管理后台访问路径 |
| `VNC_PATH` | `/vnc` | noVNC 虚拟桌面路径 *(仅 standard / market / full 生效，mini 下返回 404)* |
| `DSH_HOME` | `/root` | 运行根目录（非 root 部署时建议设为 `/home/dsh`） |
| `PUID` / `PGID` | *(空)* | 可选：root 启动时自动修正数据卷属主并通过 `setpriv` 降权运行 |
| `DSH_WORKSPACE` | `/workspace` | DSH 默认项目工作区目录 |
| `NPM_REGISTRY` | `https://registry.npmmirror.com` | 默认 npm / pnpm 镜像源（支持在管理后台在线切换并持久化） |
| `TRUST_PROXY` | `0` | 部署在可信反向代理后时设为 `1`（显式环境变量优先于持久化配置） |
| `TRUSTED_PROXIES` | *(本机回环及内网/Docker 默认网段)* | 可信反向代理 CIDR 列表（逗号分隔；`TRUST_PROXY=1` 时仅对命中网段采信转发头） |
| `CLIENT_IP_HEADER` | `x-forwarded-for` | 真实客户端 IP 提取头（支持 `cf-connecting-ip` / `x-real-ip` / `true-client-ip` / `ali-cdn-real-ip` / `eo-connecting-ip` / `auto` 或自定义 CDN/WAF 请求头） |
| `IP_ACL_MODE` | `off` | IP 黑白名单访问控制模式（`off` / `denylist` / `allowlist` / `both`，配合 `IP_ALLOWLIST` / `IP_DENYLIST` / `IP_ALLOWLIST_EMERGENCY`；环境变量优先，可用于误锁紧急解锁） |
| `HEALTHZ_PUBLIC_MINIMAL` | `0` | 设为 `1` 时外部访问 `/healthz` 仅返回 `{ ok: true }`，回环直连保留完整诊断 |
| `COOKIE_SAMESITE` | `strict` | 会话 Cookie 的 SameSite 策略（`strict` / `lax`；经由 Cloudflare Access 等外部 SSO 跳回时建议设为 `lax`） |
| `WS_TRUST_FORWARDED_HOST` | `0` | 设为 `1` 时 WebSocket 同源校验信任来自可信代理的 `X-Forwarded-Host` |
| `ORIGIN_VERIFY_ENABLED` / `HEADER` / `SECRET` | `0` / `x-origin-secret` / *(空)* | 回源鉴权：防止绕过 CDN/WAF 直连源站 IP（`ORIGIN_VERIFY_ENABLED=0` 可用于误配紧急解锁） |
| `PUBLIC_HOST` | *(空)* | 对外域名白名单（逗号分隔，用于 WebSocket 同源校验；显式环境变量优先） |
| `DSH_DESKTOP_ENABLED` | `1` | 是否启用容器虚拟桌面 *(仅 standard / market / full 生效)* |
| `DSH_DESKTOP_WIDTH` / `HEIGHT` | `1920` / `1080` | 虚拟桌面分辨率（支持在后台动态调整） |
| `DSH_SNAPSHOT_TIMEOUT_MS` | `1800000` | 快照打包/校验/还原超时时间（毫秒，默认 30 分钟，HTTP 请求超时自动联动） |
| `DSH_BACKUP_THREADS` | *(自动 ≤ 8)* | `pigz` 多线程压缩并发数（默认取可用核数且上限 8，支持 `1~64`） |
| `DSH_WATCHDOG_*` | `1` / `30000` / `12000` / `3` / `3` / `1800000` | DSH 核心看门狗探活参数（`ENABLED` / `INTERVAL_MS` / `TIMEOUT_MS` / `FAIL_THRESHOLD` / `MAX_RESTARTS` / `RESTART_WINDOW_MS`；支持在管理后台热生效修改，显式环境变量优先） |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | *(空)* | 出站网络代理（启用代理时自动向 `NO_PROXY` 追加 `127.0.0.1,localhost,::1`） |

完整模板见 [`.env.example`](.env.example)。

---

## 进阶部署

### 非 root 部署（`PUID`/`PGID` 与 `1001:1001`）

**方式 A：`PUID` / `PGID` 自动修正属主并降权**（推荐用于老卷迁移）

无需手工 `chown`，容器入口脚本会以 `root` 修正挂载卷与核心目录属主，随后通过 `setpriv` 降权为指定 UID/GID 运行后续全部进程：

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

**方式 B：纯非 root 直接启动**（`user: "1001:1001"`）

先在宿主机准备目录属主：

```bash
mkdir -p ./data/dsh ./data/snapshots ./data/browser ./data/npm ./data/pnpm-cache ./workspace
chown -R 1001:1001 ./data ./workspace
```

然后在 `docker-compose.yml` 中启用：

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
> 若升级时因卷内原有 `0600` 配置文件属主不匹配导致非 root 用户无法读取，网关将进入 **`503` 安全锁止页面**，展示具体文件与修复命令，不会回退到初始化向导。

### DeepSeek 账号登录（远程 / 反代访问）

DeepSeek 平台 OAuth 仅接受 `localhost` 回调地址。本套件内置回调 origin 归一补丁与「DSH 容器助手」弹窗，支持两种方式完成远程登录：

1. **SSH 本地隧道（全自动）**：执行 `ssh -L 3080:127.0.0.1:3080 <user>@<服务器IP>`，通过 `http://localhost:3080/` 发起登录，回调自动落回本机。
2. **内置插件弹窗 / 手动回调页**：点击左下角账号菜单「Sign in」（或访问 `http://<服务器IP>:3080/account/callback`），打开登录链接完成授权后，将浏览器地址栏中的 `http://localhost:<端口>/oauth/callback?code=...&state=...` 完整链接粘贴回输入框提交即可，无需手动修改主机名。

### ARM64 主机

仅 `mini` 变体（`:latest-mini` / `:1.0.9-mini`）提供 `linux/amd64` + `linux/arm64` 双架构 Manifest，适用于 Apple Silicon、树莓派、RK3588 等 ARM64 主机：

```bash
docker image inspect ghcr.io/misaka-link/deepseek-harness-docker:latest-mini -f '{{.Architecture}}'
docker run --rm ghcr.io/misaka-link/deepseek-harness-docker:latest-mini node -p process.arch
```

> 在物理 ARM64 设备上本地构建镜像时，建议预留 ≥ 3GB 空闲内存以完成原生模块编译。

---

<a id="更新日志"></a>

## 更新日志（仅最近 3 个版本）

### v1.0.9

- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.4.1-alpha.1`（同步适配 `0.4.0-rc.2`）**：更新供应链 SHA-512 哈希、内置容器助手默认回退版本与 `compatibilityV3` 兼容矩阵（上界 `<=0.4.1-alpha.1`，同步收录 `0.4.1-alpha.1` 与 `0.4.0-rc.2`），并为 `dsh-browser-desktop` 补齐 Cordis `0.4.1` `fiber.isLive` 生命周期守卫；上游 `0.4.1-alpha.1` 默认启用 Agent 模式（`ptc`），聊天模式与传统模式可在高级设置中按需开启。
- **移除 Market / Full 预装的 `@hytime/dsh-thinking-effort`（#27）**：插件商店版与完全体版仅预装 `dshmarket@latest`，其余社区插件由用户在市场按需安装；存量数据卷升级时自动清理悬空旧软链并保留用户独立安装的版本。
- **优化看门狗默认探活参数并支持热生效可调（#28）**：默认探活间隔调整为 `30s`、超时放宽至 `12s`（保留 3 次失败重启与 30 分钟 3 次熔断保护），并在停机/版本切换期间忽略在途探活超时；新增管理后台 8 语言看门狗配置卡片（支持热生效、恢复默认与一键解除熔断）及全套 Compose / `.env.example` 的 `DSH_WATCHDOG_*` 环境变量透传。

### v1.0.8

- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.4.0-rc.1`**：同步更新供应链 SHA-512 哈希与内置容器助手回退版本，`compatibilityV3` 兼容矩阵更新至 `<=0.4.0-rc.1`（覆盖 `0.4.0-rc.1` / `0.4.0-alpha.3` / `0.4.0-alpha.2` / `0.3.0-rc.5`）；上游新增内置 SQLite FTS5 会话全文检索索引，并将 Cordis 4.3 与 Schemastery 3.21 升级至稳定版。
- **新增反代 / CDN / WAF 网关热生效适配与边界加固**：支持阿里云（`ali-cdn-real-ip`）/ 腾讯云 EdgeOne（`eo-connecting-ip`）/ 自定义 WAF 真实 IP 头、管理后台热生效开关（`HEALTHZ_PUBLIC_MINIMAL`、`COOKIE_SAMESITE=strict|lax`、`WS_TRUST_FORWARDED_HOST` 及带防自锁预检与 60 秒自动回滚的回源鉴权 `ORIGIN_VERIFY_ENABLED` / `HEADER` / `SECRET`）、65s HTTP 长连接对齐、20s SSE 心跳保活、上游流式/HTML/API/快照防缓存与 `O_NOFOLLOW`，并加固本机回环反代与 WebSocket 跨端口同源边界。

### v1.0.7

- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.4.0-alpha.1`**：同步供应链 SHA-512 哈希与内置容器助手回退版本；新增 `compatibilityV3` 版本兼容矩阵（破坏性阻断上界提升至 `>=0.5.0-0`）并冻结 `compatibilityV2` 保护存量 `v1.0.4~v1.0.6` 容器；适配 `0.4.0-alpha.1` 退役包清理、非 Web 宿主包拦截及 `landlock-run` / `libvips` 原生依赖保护（上游 `0.4.0-alpha.1` 会将 `workspace`/`schedule` 单向升级至 v3，如需回退 `0.3.x` 请配合快照还原）。
- **新增网关统一真实 IP 解析引擎与热生效 IP 黑白名单**：支持 `TRUSTED_PROXIES` CIDR 校验、`CLIENT_IP_HEADER` 与反代预设、实时连接诊断条，以及支持 IPv4/IPv6 CIDR、防自锁预检、60 秒二次确认回滚与活跃 WebSocket 即时踢断的 IP 黑白名单访问控制（`IP_ACL_MODE` / `IP_ALLOWLIST` / `IP_DENYLIST` / `IP_ALLOWLIST_EMERGENCY`）；同步修复非可信代理伪造转发头与 Bearer/Header 鉴权未限流问题。

完整变更说明见 [CHANGELOG.md](CHANGELOG.md)；`0.x` 历史版本记录已归档于 `low` 分支。

---

## 致谢

本项目在架构设计与容器化实现过程中参考了以下开源项目：

- [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- [runzhliu/deepseek-harness-docker](https://github.com/runzhliu/deepseek-harness-docker)
- [smanx/deepseek-harness-docker](https://github.com/smanx/deepseek-harness-docker)
