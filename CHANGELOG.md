# 📝 更新日志 (Changelog)

> `0.x`（`v0.0.1` ~ `v0.2.16`）历史版本记录已归档保留于 `low` 分支，本文件自 `v1.0.0` 起重新起篇。

---

## [v1.0.10] - 2027-01-02

### 新增特性与优化
- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.4.1-alpha.2`**：更新供应链 SHA-512 完整性哈希与内置容器助手默认回退版本，`compatibilityV3` 兼容矩阵更新为推荐 `0.4.1-alpha.2`、范围 `>=0.2.3-alpha.2 <=0.4.1-alpha.2`（同步收录 `0.4.1-alpha.2`），保持 `compatibilityV2` 及更早兼容矩阵冻结。

### 缺陷修复
- **修复内置容器助手登录语言读取在 Cordis 4.3 下的异常回退**：`plugins/dsh-container-helper` 发起 DeepSeek 账号登录请求时由直接读取未注入属性 `ctx.locale` 改为调用 `ctx.get('locale')`，确保 OAuth 授权页语言正确跟随当前 DSH 界面语言。

### 行为变更说明
- **上游 DSH `0.4.1-alpha.2` 行为变更提示**：
  - 网页搜索新增以文搜图 / 以图搜图及缩略图展示；未配置 `web.searchProvider` 时默认切换为 DeepSeek Search API（`/v1/tools/search`，`deepseek-search-api`），若通过 `DEEPSEEK_BASE_URL` 指向未实现 `/v1/tools/search` 的自定义网关，可设置 `DSH_WEB_SEARCH_PROVIDER=deepseek-official` 或在网页搜索设置中切回 DeepSeek 服务端搜索；
  - 新增会话永久删除（联带清理关联子代理、侧边对话及定时任务）与侧栏 UTF-8 文件就地编辑保存；
  - MCP 服务器使用说明超过 `maxInstructionBytes`（默认 32 KiB）时改为截断告警而不再阻断连接；同步 Cordis `4.3.1-alpha.3`（`fiber.setInject()` / `fiber.settle()` / `ctx.get()` 单参可见性）与 `session/before-append` 插件校验事件。

## [v1.0.9] - 2026-12-31

### 新增特性与优化
- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.4.1-alpha.1` 并同步适配 `0.4.0-rc.2`**：更新供应链 SHA-512 完整性哈希与内置容器助手默认回退版本，`compatibilityV3` 兼容矩阵更新为推荐 `0.4.1-alpha.1`、范围 `>=0.2.3-alpha.2 <=0.4.1-alpha.1`（同步收录 `0.4.1-alpha.1` 与 `0.4.0-rc.2`），保持 `compatibilityV2` 及更早兼容矩阵冻结；为内置 `dsh-browser-desktop` 插件异步回调补充 Cordis `0.4.1` `fiber.isLive` 生命周期守卫，避免组件卸载后触发 `FiberError('NOT_LIVE')`。
- **优化 DSH 核心看门狗默认探活策略并支持热生效调参（#28）**：
  - 将默认探活间隔由 `15s` 调整为 `30s`、单次探活超时由 `4s` 放宽至 `12s`（保留连续失败 `3` 次重启与 `30` 分钟最多 `3` 次的熔断保护），降低高负载或长耗时子 Agent 会话期间的误判重启；
  - 新增探活在途生命周期检查：当探活超时期间 DSH 已进入手动停机、停止中或版本切换状态时不再误计连续失败；
  - 新增持久化配置项 `gateway.config.json#watchdog` 与热生效管理接口 `GET/POST /admin/api/dsh/watchdog`（支持 `resetDefaults` 恢复默认与 `unsuspend` 一键解除熔断），在管理后台「DSH 核心」面板提供 8 语言实时状态条与可视化调参表单（受环境变量锁定项显示锁定徽标）；
  - 全套 `docker-compose.yml` / `docker-compose.market.yml` / `docker-compose.full.yml` / `docker-compose.mini.yml` 与 `.env.example` 显式透传并注释 `DSH_WATCHDOG_ENABLED` / `INTERVAL_MS` / `TIMEOUT_MS` / `FAIL_THRESHOLD` / `MAX_RESTARTS` / `RESTART_WINDOW_MS`（`env > 持久化 > 默认值`）。

### 行为变更说明
- **移除 Market / Full 镜像默认预装的 `@hytime/dsh-thinking-effort` 插件（#27）**：`plugins.market.list` 与镜像预装仅保留 `dshmarket@latest`，其余社区插件由用户在插件市场按需自主安装；从旧版升级的存量数据卷在启动时会自动清理悬空的旧预装软链与幽灵状态，同时完整保留用户已通过插件市场独立安装的版本。
- **上游 DSH `0.4.0-rc.2` / `0.4.1-alpha.1` 行为变更提示**：`0.4.1-alpha.1` 默认启用 Agent 模式（`ptc`），原有聊天模式（Chat）与传统模式（Traditional）移至 DSH 高级设置按需开启；`0.4.0-rc.2` 起工作区新建文件默认权限调整为 `0644`。

## [v1.0.8] - 2026-12-27

### 新增特性与优化
- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.4.0-rc.1`**：同步更新供应链 SHA-512 完整性哈希与内置容器助手默认回退版本，更新 `compatibilityV3` 兼容矩阵（推荐版本 `0.4.0-rc.1`，兼容范围 `>=0.2.3-alpha.2 <=0.4.0-rc.1`，同步收录 `0.4.0-alpha.3`、`0.4.0-alpha.2` 与 `0.3.0-rc.5`），保持 `compatibilityV2` 及更早兼容矩阵冻结。
- **新增反代 / CDN / WAF 网关热生效开关与 8 语言管理后台控制**：
  - 扩展 `CLIENT_IP_HEADER` 支持阿里云 `ali-cdn-real-ip`、腾讯云 `eo-connecting-ip` 以及自定义单值 WAF/CDN 真实 IP 头（支持 `ip:port` / `[ipv6]:port` 归一与逗号注入拦截），`auto` 探测顺序扩展为 `CF → True-Client → EO → Ali-CDN → X-Real → XFF`；
  - 新增 **`/healthz` 公网最小化开关**（`HEALTHZ_PUBLIC_MINIMAL`，默认关闭）：开启后对公网未鉴权探测仅返回 `{"ok":true}`，隐藏 `adminPath` / `vncPath` / 版本指纹，本机直连回环与已鉴权请求仍返回完整诊断；
  - 新增 **会话 Cookie `SameSite` 策略开关**（`COOKIE_SAMESITE=strict|lax`，默认 `strict`）：切换为 `lax` 可兼容 WAF 质询跳转、Cloudflare Access 与外部入口跳转；
  - 新增 **可信代理下 WebSocket 信任 `X-Forwarded-Host` 开关**（`WS_TRUST_FORWARDED_HOST`，默认关闭）：仅在 `trustProxy=1` 且命中可信代理时采信合法首跳并保持端口隔离，同时在拒绝时输出诊断日志并在后台诊断条提示 `Host` 不一致预警；
  - 新增 **回源共享密钥防绕过开关**（`ORIGIN_VERIFY_ENABLED` / `ORIGIN_VERIFY_HEADER` / `ORIGIN_VERIFY_SECRET`，默认关闭）：在 HTTP 与 WebSocket 入口以恒定时间比对 CDN/WAF 注入的回源头，拦截绕过 WAF 直连源站的流量，支持防自锁预检（`409`）、60 秒确认自动回滚、清除已存密钥、环境变量锁定标识与热启用/轮换即时踢断旧 WS 连接。
- **反代 / CDN 长连接、流式输出与缓存控制加固**：
  - 网关默认 HTTP `keepAliveTimeout` 提升至 `65s`（`headersTimeout` 联动 `max(70s, keepAlive + 5s)`，支持 `HTTP_KEEP_ALIVE_TIMEOUT_MS` 自定义），降低与 Nginx / Cloudflare / WAF 复用回源长连接时的间歇性 `502`；
  - 管理端 SSE 新增默认 `20s` 注释心跳保活（`: keep-alive`），上游 `text/event-stream` 自动补齐 `X-Accel-Buffering: no` 与 `Cache-Control: no-cache, no-transform`；
  - DSH / noVNC HTML 响应强制改写 `proxyRes.headers` 防止上游 `Cache-Control` 覆盖 `no-store`；动态 `/api/*`、OAuth 回调 HTML 及含 `Set-Cookie` 且无缓存头的响应兜底 `Cache-Control: private, no-store`；快照下载补齐 `Cache-Control: private, no-store`、`Content-Length`、`X-Content-Type-Options: nosniff` 并改用 `O_NOFOLLOW` 拒绝符号链接。

### 缺陷修复
- **封堵本机回环反代信任边界绕过与 WS 跨端口同源缺陷**：要求 `isDirectLoopback` 必须同时不存在任何代理指示头（`X-Forwarded-*` / `Forwarded` / `Via` / `CDN-Loop` / `CF-Ray` / 各类真实 IP 头），防止经本机反代转发的外部流量绕过 `originVerify` / IP ACL / `/healthz` 最小化或继承 WebSocket `localhost` 同源白名单；修复 `ws-origin` 在无端口/默认端口 `X-Forwarded-Host` 下的跨端口隔离绕过与 `:443` 无 `X-Forwarded-Proto` 误拒问题。
- **修复安全配置管理与长连接细节缺陷**：将 `/healthz` 最小化模式的 Header 鉴权纳入限流防止暴力枚举；修复保存系统配置日志未脱敏 `originVerify.secret`；修复首字节 20s 超时监听器残留在复用 keep-alive 连接上的问题；修复修改非 ACL 开关误取消正在倒计时的 60 秒回滚定时及链式变更覆盖原始已确认基线的问题。

## [v1.0.7] - 2026-12-24

### 新增特性与优化
- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.4.0-alpha.1`**：同步更新供应链 SHA-512 完整性哈希与内置容器助手默认回退版本（并优先读取 `remote:account` 服务名）；新增 `compatibilityV3` 版本兼容矩阵（推荐版本 `0.4.0-alpha.1`，兼容范围 `>=0.2.3-alpha.2 <=0.4.0-alpha.1`，大版本破坏性拦截上界提升至 `>=0.5.0-0`），同时冻结 `compatibilityV2` 以保护存量 `v1.0.4~v1.0.6` 容器。
- **新增网关统一真实 IP 解析引擎与连接诊断**：支持按 `TRUSTED_PROXIES` CIDR 校验直连来源、`CLIENT_IP_HEADER`（`x-forwarded-for` / `cf-connecting-ip` / `x-real-ip` / `true-client-ip` / `auto`）与反代部署场景预设，并在管理后台「网络与访问控制」面板提供实时连接诊断条（展示直连 IP、反代信任状态、解析出的真实 IP 与转发头来源）。
- **新增热生效 IP 黑白名单访问控制**：支持 `off` / `denylist` / `allowlist` / `both`（拒绝优先）四种模式与 IPv4/IPv6 CIDR 规则，可通过环境变量（`IP_ACL_MODE` / `IP_ALLOWLIST` / `IP_DENYLIST` / `IP_ALLOWLIST_EMERGENCY`）覆盖逃生；管理后台支持防自锁保存预检、启用白名单后 60 秒二次确认自动回滚以及规则生效时实时踢断被拒绝 IP 的活跃 WebSocket 连接。

### 缺陷修复与兼容加固
- **修复网关信任边界与鉴权限流盲区**：仅当直连来源命中 `trustedProxies` 且启用 `trustProxy` 时才采信 `X-Forwarded-For` 与 `X-Forwarded-Proto`（杜绝公网直连伪造转发头与 `Secure` Cookie 判定）；将 `Authorization: Bearer` 与 `X-DSH-Token` 鉴权路径纳入与登录口令一致的限流保护。
- **适配 `0.4.0-alpha.1` 官方目录与原生依赖变更**：将退役的 `@deepseek-ai/dsh-experimental-ralph-bundle` 及 4 个已移除内部包纳入 `stale-bundles` 自动清理清单；管理控制台插件管理器常驻拦截非 Web 桌面宿主包 `@deepseek-ai/dsh-desktop-host`；`Dockerfile` 与 `scripts/prune-runtime-deps.mjs` 补齐 `node-addon-system-linux-*`（`landlock-run` 权限与跨架构完整性检查）及 `sharp-libvips-linux-*/lib`（`libvips-cpp.so.*`）保护。

### 行为变更说明
- **上游 `0.4.0-alpha.1` 存储域单向升级提示**：上游 `0.4.0-alpha.1` 会将 `workspace` / `schedule` 等存储结构单向升级至 v3；如需从 `0.4.0-alpha.1` 回退至 `0.3.x`，请在升级前创建快照并连同数据卷快照一并还原。

## [v1.0.6] - 2026-12-19

### 新增特性与优化
- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.3.0-rc.4`**：同步更新供应链 SHA-512 完整性哈希、内置容器助手默认回退版本与 `compatibilityV2` 版本兼容矩阵（推荐核心与兼容上界更新为 `<=0.3.0-rc.4`，已适配列表同步收录 `0.3.0-rc.3` 与 `0.3.0-rc.4`）；包含上游 `0.3.0-rc.4` 对 Bash 工具省略 `description` 参数直接执行命令的兼容优化。

### 行为变更说明
- **上游聊天模式（Chat）工具白名单收敛（`0.3.0-rc.3+`）**：内置 `chat` 预设现仅暴露 `web_search` 与 `web_fetch` 并省略工作目录上下文提醒；如需调用容器浏览器桌面等插件工具（`browser_open` / `browser_screenshot` / `browser_control`），请在「标准模式（Standard）」或其他工程预设下新建会话。

## [v1.0.5] - 2026-12-14

### 新增特性与优化
- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.3.0-rc.2`**：同步更新供应链 SHA-512 完整性哈希、内置容器助手默认回退版本与 `compatibilityV2` 版本兼容矩阵（推荐版本与上界更新为 `<=0.3.0-rc.2`）。

### 缺陷修复
- **适配 `0.3.0-rc.2` 官方拓展目录变更**：将上游已退役并移入内置插件配置的 `@deepseek-ai/dsh-cua-bundle` 纳入存量数据卷幽灵 bundle 自动清理清单；管理控制台插件管理器在加载官方目录前常驻拦截非 Web Profile 模板包（`@deepseek-ai/dsh-cua-mcp`、`dsh-headless`、`dsh-sdk-*`、`dsh-acp-app`）与已退役包，避免移出 `OPTIONAL_BUNDLES` 后被误装入 Web Profile。

## [v1.0.4] - 2026-12-12

### 新增特性与优化
- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.3.0-rc.1`**：同步更新供应链哈希与内置助手默认回退版本；新增 `compatibilityV2` 版本兼容矩阵（推荐版本 `0.3.0-rc.1`，兼容范围 `>=0.2.3-alpha.2 <=0.3.0-rc.1`，破坏性阻断上界提升至 `>=0.4.0-0`），同时冻结旧版 `compatibility` 与 `compatibilityV1`（`>=0.3.0-0` 引导更新镜像）以保护存量 `v0.2.16` 及 `v1.0.0~v1.0.3` 容器。
- **适配 `0.3.0-rc.1` 新版 `TokenLoginPeers` / `Device Hub` 服务端连接鉴权**：`scripts/patch-dsh-client.mjs` 新增双世代 `auth-bypass` 补丁，兼容 `0.2.3+` 与 `0.3.0+` 鉴权载体，保留 `/connect` API 独立凭据隔离并消除反代共享会话下的多浏览器 `device-hub/recognition-conflict` 冲突。
- **管理控制台新增官方可选与默认隐藏拓展一键启停开关**：「拓展与插件」面板新增「官方可选」分类，自动读取内置核心的 8 语言官方目录元数据，支持一键启停全部 18 项 Linux Web 兼容官方可选拓展（含 DSH 原生界面默认隐藏的 **LiveShare 会话分享**、**SSH 远端执行主机 `exec-host`**、**Git Worktree 工具**、**历史会话检索**与 **Ralph 循环**），并自动过滤拦截非 Linux Web 平台专属包。
- **新增 MCP 连接器 OAuth 回调中继与免鉴权直通开关**：手动回调中继（`POST /account/callback`）新增支持 `/mcp/oauth/callback/<sha256>`（适配 Notion / Linear 等连接器授权，严格校验 `200` + `default-src 'none'` CSP 与授权确认页）；「网关与系统安全」新增 8 语言开关 `mcpOauthCallbackPublic`（`MCP_OAUTH_CALLBACK_PUBLIC`，默认关闭）。

### 缺陷修复
- **修复大体积流式上传被网关 30s 响应头超时误杀及 WebSocket `401` 换权盲区**：`gateway/src/proxy/dsh-proxy.js` 在请求流传输期间按数据分片动态续期超时计时器，并为 `POST /api/deepseek-chat-import/archive`（`0.3.0-rc.1` 新增最大 5 GiB 会话导入压缩包）与 `POST /api/session/uploadFileBinary` 放宽落盘窗口至 `120s`；补齐 WebSocket 升级返回 `401` 时失效并重换上游会话 Cookie，修复 `/__api/account/client-version` 读取热切换后活跃核心版本。
- **补齐 `0.3.0-rc.1` 改名迁移、退役包清理、快照加固与 `mini` 裁剪**：存量数据卷启动时自动将已启用的 `@deepseek-ai/dsh-client-ui-environment` 平滑迁移为 `@deepseek-ai/dsh-client-ui-exec-host`，并将 `dsh-environment*`、`dsh-client-ui-rewind` 等 9 项退役/改名包纳入幽灵 bundle 自动清理；快照打包排除瞬态 `cache/` 与 `*.sqlite-shm`，跨 `DSH_HOME` 还原时自动重定位 `.segments/*.json` 中的 SQLite 绝对路径；`mini` 构建额外裁剪 `dsh-cua-windows/native` 无关 Windows 二进制。

## [v1.0.3] - 2026-12-05

### 新增特性与优化
- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.2.3-alpha.4`**：同步更新供应链哈希与版本兼容矩阵（推荐版本与兼容区间上界更新为 `<=0.2.3-alpha.4`，最低兼容基线保持 `0.2.3-alpha.2`），并同步内置助手客户端默认回退版本。
- **新增 `/oauth/callback` 免鉴权自动回调直通开关并默认关闭**：新增持久化配置项 `oauthCallbackPublic` 与环境变量 `OAUTH_CALLBACK_PUBLIC`（默认关闭，统一通过手动粘贴回调链接或同会话已鉴权跳转完成登录；显式开启时亦前置校验单值非空 `code` + `state` `GET` 请求），管理控制台「网关与系统安全配置」提供 8 语言开关，并修复 `/admin/api/status` 回显 `trustProxy` / `publicHost` 字段。
- **新增 8 语言 README 文档与多语言版本同步门禁**：根目录 `README.md`（简体中文）与 `i18n/` 下 `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja` 完整文档提供顶部双向语言导航，`tests/gates/suite-version-sync.mjs` 同步校验 8 份文档的版本号、镜像标签、互链与相对路径完整性。

### 缺陷修复
- **修复 DeepSeek 账号 OAuth 登录与回调全链路 `Host` 不匹配问题（PR #25）**：
  - 手动回调中继（`POST /account/callback`）改用 `node:http` 透传归一后的回环 `Host`、以 `302` 严格判定兑换成功、将超时延长至 `35s`，兼容浏览器 HSTS 将 `:80` / `:443` 升级为无端口 `https://localhost` 场景并提供 8 语言 `ACCOUNT_CALLBACK_REJECTED` 错误提示；
  - 可选免鉴权反代直通（开启 `oauthCallbackPublic` 后生效，`GET /oauth/callback`）保留并归一回环 `Host`（修复本机与 SSH 隧道跨会话自动回调 `404`），跳过 HTML 垫片注入以保护失败页 CSP；
  - 修复客户端补丁 `patchAccountLoginOrigin` 在 HTTP 默认 `80` 端口及本机 HTTPS 访问下丢失显式端口导致无法发起登录的问题，并兼容存量数据卷旧版补丁自动升级；
  - 修复内置 `dsh-container-helper` 插件对 DSH `0.2.3+` 实时账号状态流 `RemoteStreamItem`（`{ value: { type, state }, accept }`）的解包、帧确认与退出状态同步。
- **修复内置桌面插件工具输出与侧栏交互细节**：`dsh-browser-desktop` 在关闭 CDP 时省略空的 `tabId` 字段以通过 `dsh-tools` JSON Schema 输出校验，修复 `__DSH_OPEN_SIDEBAR_TAB__` 侧栏打开参数签名，并为内置插件补充 Cordis `4.2` `ctx.effect` 卸载清理。

## [v1.0.2] - 2026-11-29

### 新增特性与优化
- **内置 DSH 核心升级至 `@deepseek-ai/dsh@0.2.3-alpha.3`**：同步更新供应链哈希与版本兼容矩阵（推荐版本与兼容区间上界更新为 `<=0.2.3-alpha.3`，最低兼容基线保持 `0.2.3-alpha.2`）；`standard` / `market` / `full` 变体开箱支持上游新增的 Linux 原生 LibreOffice 文档引擎、语音识别/朗读（TTS）与连接器管理页。
- **默认关闭容器 Chromium 崩溃恢复提示气泡**：`scripts/chromium-docker` 与 `/etc/chromium.d/no-crash-bubble` 默认注入 `--hide-crash-restore-bubble`；桌面管理器在浏览器启停时自动清理非活跃残留 `Singleton*` 锁文件，并原子重置持久化 Profile（`Default/Preferences`、`Profile */Preferences` 与 `Local State`）的异常退出标记，消除容器重建或桌面休眠唤醒后的「要恢复页面吗？」弹窗与跨容器锁冲突。
- **适配 `mini` 变体原生 LibreOffice 二进制裁剪**：针对上游切换的 `@deepseek-ai/libreoffice-kit-linux-{x64,arm64}-glibc` 原生包（约 244 MB），在 `mini` 构建阶段自动裁剪其 `bin/` 与 `program/` 目录并保留包外壳，配合上游依赖去重，`mini` 镜像体积由约 `2.39 GB` 进一步缩减至约 `1.87 GB`。

### 缺陷修复
- **补齐 `0.2.3-alpha.3` 退役包自动清理**：将上游移除的 `@deepseek-ai/dsh-tool-executor-native`、`@deepseek-ai/dsh-tool-executor-ptc`、`@deepseek-ai/dsh-tool-office` 纳入存量数据卷启动清理清单，避免升级后产生幽灵 bundle 告警。
- **修复同工程版本远端缓存倒挂导致误报「未适配」**：`gateway/src/dsh/version-service.js` 在远端返回同工程版本但内置 DSH 基线早于本镜像的陈旧 `version.json` 时自动跳过，并在采纳远端新版元数据时安全合并本地已适配版本列表。

## [v1.0.1] - 2026-11-28

### 缺陷修复
- **修复克隆旧容器配置重建时遗留陈旧 `DSH_SUITE_VERSION` 导致误报「发现新版」（#24）**：`gateway/src/core/project-version.js` 在采信 `DSH_SUITE_VERSION` 前与镜像内烘焙的 `gateway/package.json#version`（回退 `version.json#latest.version`）交叉校验；当容器级环境变量与镜像内真实版本不一致时，拒绝采信陈旧 `ENV`、降级采用镜像真实版本，防止管理面板假报更新及污染新建快照元数据。
- **暴露版本来源冲突诊断与多语言重建指引（#24）**：`versionSources` 新增 `conflict` 布尔标记，`/admin/api/status` 与 `/admin/api/version/check` 新增 `project.versionMismatch`、`project.envConflict`、`project.envVersion` 与 `project.imageVersion`；管理后台顶栏、侧边栏、DSH 首页横幅与版本中心同步提供 8 语言冲突告警，提示执行 `docker compose up -d --force-recreate` 按新镜像配置重建容器。
- **补齐「容器浏览器桌面」侧栏向导与顺序管理图标**：为 `@dsh-custom/dsh-browser-desktop` 的 `sidebarRightTabs` 向导条目补齐稳定 `id` 与 `36×36` 双色桌面浏览器矢量图标组件，消除 DSH 右侧栏入口与顺序调整列表中的图标留白。
- **修复经典 `docker build`（非 BuildKit）构建兼容性**：将 `Dockerfile` 中多行 heredoc 辅助脚本生成步骤改写为标准 POSIX `printf` 续行并附带非空与 `sh -n` 语法断言，兼容未安装 `docker-buildx` 的 `amd64` / `arm64` 主机。

## [v1.0.0] - 2026-11-27

### 新增特性
- **全新 DSH 同源 Web Admin 控制台**：对齐官方 DSH 视觉与交互规范，内置 8 种界面语言（`zh` / `en` / `ja` / `es` / `fr` / `de` / `ru` / `pt`）与浅色 / 深色 / 跟随系统 / 跟随 DSH 主题切换，首屏无闪烁渲染。
- **四档镜像变体体系 (`standard` / `market` / `full` / `mini`)**：
  - `standard`（`:latest`，约 `3.85 GB`）：基于 `node:24.22.3-trixie-slim`，内置 Chromium/noVNC 桌面与 `gh` CLI，不预装社区插件与 Golang；
  - `market`（`:latest-market`，约 `3.87 GB`）：同 `trixie-slim` 底座与桌面栈，预装 `dshmarket` 与 `@hytime/dsh-thinking-effort`；
  - `full`（`:latest-full` + `docker-compose.full.yml`，约 `5.41 GB`）：基于全量 `node:24.22.3-trixie`（含 `gcc`/`g++`/`make` C/C++ 编译链），同时预装官方 Golang SDK、社区插件市场与完整桌面栈；
  - `mini`（`:latest-mini`，约 `2.39 GB`）：移除桌面栈、Golang 与 `gh`，提供 `linux/amd64` + `linux/arm64` 双架构。
- **预装社区插件双通道在线更新**：`market` 与 `full` 预装插件改为标准 npm 语义化版本范围（`^x.y.z`）注册并自动迁移旧卷 `link:` 引用，支持通过 `dshmarket` 应用商店或 DSH 自带插件管理一键在线更新，重启容器后保留已升级版本。
- **模块化网关、在线换源与原生压缩透传**：网关后端按职责模块化并引入多语言结构化错误码；管理后台支持在线切换并持久化 npm / pnpm 镜像源；移除代理层对 JS 资源的内存缓冲，恢复浏览器原生 `br` / `gzip` 流式压缩。
- **有界 `pigz` 多线程备份与长耗时抗断连**：快照打包与还原默认启用有界 `pigz` 多线程压缩（上限 8 核，支持 `DSH_BACKUP_THREADS` 配置）；超时统一联动 `DSH_SNAPSHOT_TIMEOUT_MS`（默认 30 分钟）；核心切换前备份改走异步轮询，快照还原遇反向代理 `502`/`504` 断连时自动轮询恢复。
- **非 root 与容器运行加固**：支持 `PUID` / `PGID` 自动修正数据卷属主后通过 `setpriv` 降权启动，以及 `user: "1001:1001"` 纯非 root 运行；配置文件不可读时进入 fail-closed `503` 安全锁止页；`HEALTHCHECK` 自动跟随 `PROXY_PORT`。

### 缺陷修复
- **代理与反代环境变量边界加固**：配置 `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` 时自动向 `NO_PROXY` 追加 `127.0.0.1,localhost,::1`，防止劫持容器内部回环通信；显式非空 `TRUST_PROXY` 与 `PUBLIC_HOST` 环境变量优先于持久化配置。
- **自定义 `DSH_HOME` 快照打包修复**：修复非 `/root` 路径下快照打包源目录错误，归档统一归一化为 `.dsh/` 前缀并收敛文件权限为 `0600`。
- **快照还原状态与内部令牌修复**：还原时保留运行期 `.internal-api-token`（修复还原后内部接口 `401`），合并 `plugins-state.json` 防止已卸载/停用插件复活，并自动重定位跨 `DSH_HOME` 绝对软链。
- **网关配置与桌面路径修复**：修复保存系统设置时丢失 `trustProxy` / `publicHost` 字段的问题，以及自定义 `VNC_PATH` 下静态资源与 WebSocket 前缀截取异常。

### 破坏性变更与升级说明
- **DSH 引擎基线收敛至 `>= 0.2.3-alpha.2`**：主线镜像与在线版本切换强制要求 `@deepseek-ai/dsh >= 0.2.3-alpha.2`，旧版引擎请使用 `low` 分支或固定拉取 `:v0.2.16` 系列归档镜像。
- **存量 `0.x` 数据卷无缝升级**：既有 `./data/dsh`、`./data/snapshots` 与 `./workspace` 可直接挂载启动，会话 Cookie、路径映射与历史 `.tar.gz` 快照（含早期 `settings.yaml` 格式）均保持兼容。
