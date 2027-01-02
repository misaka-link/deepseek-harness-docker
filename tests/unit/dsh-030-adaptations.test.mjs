#!/usr/bin/env node
/**
 * DSH 0.3.0-rc.1 适配专项单元测试：
 *   A. patch-dsh-client.mjs 0.3.0 新世代 auth-bypass（TokenLoginPeers / Device Hub / authenticateApi 隔离）
 *   B. 官方可选与默认隐藏拓展（LiveShare / SSH Exec Host 等）发现、8 语言元数据、一键启停与平台保护
 *   C. MCP 连接器 OAuth 回调（/mcp/oauth/callback/<sha256>）手动中继与 mcpOauthCallbackPublic 开关
 *   D. 大体积流式上传（/api/deepseek-chat-import/archive）分片续期防 504 超时 & WebSocket 401 重换 Cookie
 *   E. 跨 DSH_HOME SQLite 会话标记重定位 & mini 模式 dsh-cua-windows/native 裁剪
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-030-adapt-'));

let pass = 0;
let fail = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log('   ✔ ' + name);
    pass++;
  } catch (err) {
    console.log('   ❌ ' + name + '  → ' + ((err && err.stack) || err));
    fail++;
  }
}

function listenServer(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(addr.port);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => {
    try {
      server.close(() => resolve());
    } catch {
      resolve();
    }
  });
}

try {
  console.log('\n=== A. patch-dsh-client.mjs 0.3.0 新世代 auth-bypass ===');
  const patchFixtureRoot = path.join(tmpRoot, 'patch-030', '@deepseek-ai');
  const makePkg = (name, files) => {
    const dir = path.join(patchFixtureRoot, name);
    fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: `@deepseek-ai/${name}`, version: '0.3.0-rc.1' }));
    for (const [rel, content] of Object.entries(files)) {
      const fp = path.join(dir, rel);
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      fs.writeFileSync(fp, content, 'utf8');
    }
  };

  makePkg('dsh', { 'lib/bin.js': '// cli\n' });
  makePkg('dsh-client-connection', {
    'lib/client.browser.js': 'const ok = isLoopbackHostname(pageLocation.hostname);\nexport { ok };\n',
    'lib/client.node.js': 'const ok = isLoopbackHostname(pageLocation.hostname);\nexport { ok };\n'
  });
  makePkg('dsh-client-modules', {
    'lib/index.js': [
      'const loader = {',
      '\tasync fetchBundle(requestUrl, resourceUrl, method) {',
      '\t\tconst response = this.responses.get(resourceUrl) ?? this.previousBatchResponses.get(resourceUrl) ?? this.chunkResponse(requestUrl);',
      '\t\tif (response) return {',
      '\t\t\tstatus: 200,',
      '\t\t\t...method === "HEAD" ? {} : { body: await response.body() }',
      '\t\t};',
      '\t\treturn { status: 404 };',
      '\t}',
      '};',
      'export { loader };',
      ''
    ].join('\n')
  });
  makePkg('dsh-host-authentication-token', {
    'lib/index.js': [
      'function apply(ctx) {',
      '\tconst auth = {',
      '\t\tauthenticateBrowser(request, secure) { return request.browserCred; },',
      '\t\tauthenticateApi(request, secure) { return request.apiId; }',
      '\t};',
      '\tconst peers = { admit() { throw new Error("should not call TokenLoginPeers.admit"); } };',
      '\tconst apiPeers = new Map([["api-1", { id: "api-1", kind: "api-peer" }]]);',
      '\tctx.connection.authentication.register({ authenticate(request) {',
      '\t\tconst secure = ctx.get("webServer")?.protocol === "https:";',
      '\t\tconst browser = auth.authenticateBrowser(request, secure);',
      '\t\tif (browser !== void 0) return peers.admit(request, browser);',
      '\t\tconst id = auth.authenticateApi(request, secure);',
      '\t\treturn id === void 0 ? void 0 : apiPeers.get(id);',
      '\t} });',
      '}',
      'module.exports = { apply };',
      ''
    ].join('\n')
  });

  const patchScript = path.join(root, 'scripts/patch-dsh-client.mjs');
  const runPatch = (args) =>
    spawnSync(process.execPath, [patchScript, ...args], {
      cwd: root,
      env: { ...process.env, DSH_PATCH_ONLY_DIR: patchFixtureRoot },
      encoding: 'utf8'
    });

  await check('A1. 未打补丁前 --verify 返回非 0，--build 成功修补 0.3.0 auth-bypass 后 --verify 通过', () => {
    const pre = runPatch(['--verify']);
    assert.notEqual(pre.status, 0);
    const build = runPatch(['--build']);
    assert.equal(build.status, 0, build.stdout + '\n' + build.stderr);
    const post = runPatch(['--verify']);
    assert.equal(post.status, 0, post.stdout + '\n' + post.stderr);
    const idem = runPatch([]);
    assert.equal(idem.status, 0, idem.stdout + '\n' + idem.stderr);
  });

  await check('A2. 0.3.0 auth-bypass 运行期语义：浏览器请求返回共享 owner Peer，API 凭据隔离且已撤销凭据不越权回退', () => {
    const authCarrier = path.join(patchFixtureRoot, 'dsh-host-authentication-token/lib/index.js');
    const mod = require(authCarrier);
    let registered = null;
    let createdPeers = 0;
    const ctx = {
      get: () => ({ protocol: 'http:' }),
      connection: {
        createPeer(opts) {
          createdPeers++;
          return { id: 'owner-bypass', ...opts };
        },
        authentication: {
          register(provider) {
            registered = provider;
          }
        }
      }
    };
    mod.apply(ctx);
    assert.equal(createdPeers, 1);
    assert.ok(registered && typeof registered.authenticate === 'function');

    // 普通浏览器请求（无 cookie 或任意 cookie）-> 共享 owner peer，不触发 TokenLoginPeers.admit
    const browserPeer = registered.authenticate({});
    assert.equal(browserPeer.id, 'owner-bypass');
    assert.deepEqual(browserPeer.principal, { kind: 'owner' });

    // 有效 API 凭据 -> 对应 apiPeer
    const validApi = registered.authenticate({ apiId: 'api-1' });
    assert.equal(validApi.id, 'api-1');

    // 已消费/已撤销的 API 凭据（apiPeers 中不存在）-> 返回 undefined，绝不越权提升为 owner-bypass
    const revokedApi = registered.authenticate({ apiId: 'api-revoked' });
    assert.equal(revokedApi, undefined);
  });

  console.log('\n=== B. 官方可选与默认隐藏拓展（LiveShare / SSH Exec Host）发现与一键开关 ===');
  const dshHomeB = path.join(tmpRoot, 'home-b');
  const dshDirB = path.join(dshHomeB, '.dsh');
  const coreParentB = path.join(tmpRoot, 'core-parent-b');
  const coreScopeB = path.join(coreParentB, 'dsh', 'node_modules', '@deepseek-ai');
  fs.mkdirSync(path.join(dshDirB, 'profiles', 'web'), { recursive: true });
  fs.writeFileSync(
    path.join(dshDirB, 'profiles', 'web', 'package.json'),
    JSON.stringify({
      name: 'dsh-profile-web',
      private: true,
      dependencies: {},
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } }
    }, null, 2)
  );

  // 构造 0.3.0-rc.2 官方目录与代表性 bundle（含默认隐藏的 liveshare & exec-host；cua-bundle 与 cua-mcp 已移出 OPTIONAL_BUNDLES）
  const officialDir = path.join(coreScopeB, 'dsh-official-bundles', 'lib');
  fs.mkdirSync(officialDir, { recursive: true });
  fs.writeFileSync(
    path.join(officialDir, 'index.js'),
    [
      'const OPTIONAL_BUNDLES = [',
      '  "@deepseek-ai/dsh-office-frame-forwarding-bundle",',
      '  "@deepseek-ai/dsh-experimental-liveshare",',
      '  "@deepseek-ai/dsh-client-ui-exec-host",',
      '  "@deepseek-ai/dsh-experimental-tool-worktree",',
      '  "@deepseek-ai/dsh-client-ui-connectors"',
      '];',
      'const HIDDEN_BUNDLES = new Set(["@deepseek-ai/dsh-cua-mcp", "@deepseek-ai/dsh-client-ui-exec-host"]);',
      'const DESKTOP_ONLY_BUNDLES = new Set(["@deepseek-ai/dsh-office-frame-forwarding-bundle"]);',
      'const RETIRED_BUNDLES = new Set(["@deepseek-ai/dsh-deepseek-chat-import"]);',
      'export { OPTIONAL_BUNDLES, HIDDEN_BUNDLES, DESKTOP_ONLY_BUNDLES, RETIRED_BUNDLES };'
    ].join('\n')
  );

  const writeOfficialBundle = (shortName, bundleMeta, locales) => {
    const bDir = path.join(coreScopeB, shortName);
    fs.mkdirSync(path.join(bDir, 'locale'), { recursive: true });
    fs.writeFileSync(
      path.join(bDir, 'package.json'),
      JSON.stringify({ name: `@deepseek-ai/${shortName}`, version: '0.3.0-rc.1', dsh: { bundle: bundleMeta } })
    );
    for (const [lang, meta] of Object.entries(locales)) {
      fs.writeFileSync(path.join(bDir, 'locale', `${lang}.json`), JSON.stringify({ meta }));
    }
  };

  writeOfficialBundle(
    'dsh-cua-bundle',
    { patch: './cordis.patch.yml', platforms: ['darwin', 'win32'] },
    { zh: { title: 'CUA', description: 'macOS/Win CUA' }, en: { title: 'CUA', description: 'macOS/Win CUA' } }
  );
  writeOfficialBundle(
    'dsh-cua-mcp',
    { patch: './cordis.patch.yml' },
    { zh: { title: 'CUA MCP', description: 'MCP' }, en: { title: 'CUA MCP', description: 'MCP' } }
  );
  writeOfficialBundle(
    'dsh-office-frame-forwarding-bundle',
    { patch: './cordis.patch.yml' },
    { zh: { title: 'Office', description: 'Desktop only' }, en: { title: 'Office', description: 'Desktop only' } }
  );
  writeOfficialBundle(
    'dsh-experimental-liveshare',
    { patch: './cordis.patch.yml', listedByDefault: false },
    {
      zh: { title: 'LiveShare 会话分享', description: '把当前会话分享给同事' },
      en: { title: 'LiveShare', description: 'Share live sessions with teammates' }
    }
  );
  writeOfficialBundle(
    'dsh-client-ui-exec-host',
    { patch: './cordis.patch.yml' },
    {
      zh: { title: '主机', description: '在已注册的远端执行主机上运行工具' },
      en: { title: 'Hosts', description: 'Run session tools on a registered remote execution host' }
    }
  );
  writeOfficialBundle(
    'dsh-client-ui-connectors',
    { patch: './cordis.patch.yml' },
    {
      zh: { title: '连接器', description: '查看并安装官方连接器' },
      en: { title: 'Connectors', description: 'Browse and install official connectors' }
    }
  );
  writeOfficialBundle(
    'dsh-experimental-tool-worktree',
    { patch: './cordis.patch.yml', listedByDefault: false },
    {
      zh: { title: 'Worktree 工具', description: 'Git Worktree' },
      en: { title: 'Worktree Tool', description: 'Git Worktree' }
    }
  );
  // 模拟 0.3.0 已退役但磁盘仍存在 package.json（无 bundle.patch）的包
  fs.mkdirSync(path.join(coreScopeB, 'dsh-deepseek-chat-import'), { recursive: true });
  fs.writeFileSync(
    path.join(coreScopeB, 'dsh-deepseek-chat-import', 'package.json'),
    JSON.stringify({ name: '@deepseek-ai/dsh-deepseek-chat-import', version: '0.3.0-rc.1' })
  );

  const savedEnvB = {
    DSH_HOME: process.env.DSH_HOME,
    DSH_DIR: process.env.DSH_DIR,
    DSH_TEST_CORE_PARENT: process.env.DSH_TEST_CORE_PARENT
  };
  process.env.DSH_HOME = dshHomeB;
  process.env.DSH_DIR = dshDirB;
  process.env.DSH_TEST_CORE_PARENT = coreParentB;

  const pluginManager = require(path.join(root, 'gateway/src/plugins/plugin-manager.js'));

  try {
    await check('B1. getPlugins 自动发现 Linux Web 兼容官方可选拓展，过滤非 Linux/Electron 专属包并标记 hiddenInDshUi', () => {
      const resZh = pluginManager.getPlugins({ locale: 'zh' });
      assert.equal(resZh.ok, true);
      const names = resZh.plugins.map((p) => p.name);
      assert.ok(names.includes('@deepseek-ai/dsh-experimental-liveshare'));
      assert.ok(names.includes('@deepseek-ai/dsh-client-ui-exec-host'));
      assert.ok(names.includes('@deepseek-ai/dsh-client-ui-connectors'));
      assert.ok(!names.includes('@deepseek-ai/dsh-cua-bundle'));
      assert.ok(!names.includes('@deepseek-ai/dsh-cua-mcp'));
      assert.ok(!names.includes('@deepseek-ai/dsh-office-frame-forwarding-bundle'));

      const liveshare = resZh.plugins.find((p) => p.name === '@deepseek-ai/dsh-experimental-liveshare');
      assert.equal(liveshare.type, 'official');
      assert.equal(liveshare.isOfficialOptional, true);
      assert.equal(liveshare.hiddenInDshUi, true);
      assert.equal(liveshare.title, 'LiveShare 会话分享');
      assert.equal(liveshare.i18n.en.title, 'LiveShare');

      const connectors = resZh.plugins.find((p) => p.name === '@deepseek-ai/dsh-client-ui-connectors');
      assert.equal(connectors.hiddenInDshUi, false);
    });

    await check('B2. togglePlugin 支持一键启停 LiveShare / SSH Exec Host，禁止卸载官方内置包且拦截非 Linux 平台包', async () => {
      const onRes = await pluginManager.togglePlugin('@deepseek-ai/dsh-experimental-liveshare', true);
      assert.equal(onRes.ok, true);
      assert.equal(onRes.enabled, true);

      const listAfterOn = pluginManager.getPlugins({ locale: 'en' }).plugins;
      const lsOn = listAfterOn.find((p) => p.name === '@deepseek-ai/dsh-experimental-liveshare');
      assert.equal(lsOn.enabled, true);
      assert.equal(lsOn.title, 'LiveShare');

      const offRes = await pluginManager.togglePlugin('@deepseek-ai/dsh-experimental-liveshare', false);
      assert.equal(offRes.enabled, false);

      await assert.rejects(
        () => pluginManager.uninstallPlugin('@deepseek-ai/dsh-experimental-liveshare'),
        (err) => err && err.errorCode === 'PLUGIN_CORE_PROTECTED'
      );

      if (process.platform === 'linux') {
        await assert.rejects(
          () => pluginManager.togglePlugin('@deepseek-ai/dsh-cua-bundle', true),
          (err) => err && err.errorCode === 'CAPABILITY_UNAVAILABLE'
        );
      }
    });

    await check('B3. installPlugin 拦截不支持/已退役官方包、对合法官方可选包委托启用且不污染 dependencies、停用官方 worktree 不误删 ui-workspace', async () => {
      await assert.rejects(
        () => pluginManager.installPlugin('@deepseek-ai/dsh-cua-mcp'),
        (err) => err && err.errorCode === 'CAPABILITY_UNAVAILABLE'
      );
      await assert.rejects(
        () => pluginManager.installPlugin('@deepseek-ai/dsh-cua-bundle'),
        (err) => err && err.errorCode === 'CAPABILITY_UNAVAILABLE'
      );
      await assert.rejects(
        () => pluginManager.togglePlugin('@deepseek-ai/dsh-headless', true),
        (err) => err && err.errorCode === 'CAPABILITY_UNAVAILABLE'
      );
      await assert.rejects(
        () => pluginManager.installPlugin('@deepseek-ai/dsh-deepseek-chat-import'),
        (err) => err && err.errorCode === 'CAPABILITY_UNAVAILABLE'
      );
      await assert.rejects(
        () => pluginManager.togglePlugin('@deepseek-ai/dsh-deepseek-chat-import', true),
        (err) => err && err.errorCode === 'CAPABILITY_UNAVAILABLE'
      );
      await assert.rejects(
        () => pluginManager.installPlugin('@deepseek-ai/dsh-base'),
        (err) => err && err.errorCode === 'PLUGIN_CORE_PROTECTED'
      );

      const instRes = await pluginManager.installPlugin('@deepseek-ai/dsh-experimental-tool-worktree');
      assert.equal(instRes.ok, true);
      const profilePkg = JSON.parse(fs.readFileSync(path.join(dshDirB, 'profiles', 'web', 'package.json'), 'utf8'));
      assert.equal(profilePkg.dependencies?.['@deepseek-ai/dsh-experimental-tool-worktree'], undefined);
      assert.ok(profilePkg.dsh.profile.bundles.includes('@deepseek-ai/dsh-experimental-tool-worktree'));

      const patchFileB = path.join(dshDirB, 'profiles', 'web', 'cordis.patch.yml');
      fs.writeFileSync(patchFileB, '- id: ui-workspace\n  config:\n    foo: bar\n', 'utf8');
      await pluginManager.togglePlugin('@deepseek-ai/dsh-experimental-tool-worktree', false);
      assert.ok(fs.readFileSync(patchFileB, 'utf8').includes('id: ui-workspace'), '停用官方 worktree 不得误删用户 ui-workspace 覆盖');
    });
  } finally {
    for (const [k, v] of Object.entries(savedEnvB)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  console.log('\n=== C. MCP 连接器 OAuth 回调中继与 mcpOauthCallbackPublic 开关 ===');
  const { normalizeAccountCallbackLink } = require(path.join(root, 'gateway/src/routes/account.js'));
  const { createApp } = require(path.join(root, 'gateway/src/bootstrap.js'));
  const session = require(path.join(root, 'gateway/src/auth/session.js'));
  const validHex = 'a'.repeat(64);

  await check('C1. normalizeAccountCallbackLink 校验 /mcp/oauth/callback/<64-hex> 参数与非法路径拒绝', () => {
    const okCode = normalizeAccountCallbackLink(`http://127.0.0.1:3079/mcp/oauth/callback/${validHex}?code=abc&state=xyz`);
    assert.equal(okCode.ok, true);
    assert.equal(okCode.kind, 'mcp');
    assert.equal(okCode.pathname, `/mcp/oauth/callback/${validHex}`);

    const okErr = normalizeAccountCallbackLink(`http://127.0.0.1:3079/mcp/oauth/callback/${validHex}?error=access_denied&state=xyz`);
    assert.equal(okErr.ok, true);
    assert.equal(okErr.kind, 'mcp');

    const badBoth = normalizeAccountCallbackLink(`http://127.0.0.1:3079/mcp/oauth/callback/${validHex}?code=a&error=b&state=xyz`);
    assert.equal(badBoth.ok, false);

    const badHex = normalizeAccountCallbackLink('http://127.0.0.1:3079/mcp/oauth/callback/not-hex?code=abc&state=xyz');
    assert.equal(badHex.ok, false);
    assert.equal(badHex.reason, 'invalid_path');
  });

  await check('C2. POST /account/callback 转发 MCP OAuth 回调并区分授权成功与拒绝，mcpOauthCallbackPublic 控制免鉴权直通', async () => {
    const upstreamHits = [];
    const fakeDsh = http.createServer((req, res) => {
      upstreamHits.push({ url: req.url, host: req.headers.host, cookie: req.headers.cookie || '' });
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === `/mcp/oauth/callback/${validHex}`) {
        if (u.searchParams.get('code') === 'good-code') {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
          });
          res.end('<html><body><p>Authorization received. You can close this page.</p></body></html>');
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
        });
        res.end('<html><body><p>Authorization was not completed.</p></body></html>');
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    const dshPort = await listenServer(fakeDsh);

    const authToken = 'StrongTestToken#2026';
    session.updateAuthToken(authToken);

    const makeStubServices = () => ({
      desktopManager: { getStatus: () => ({ enabled: false, running: false }), isEnabled: () => false, stop: async () => {} },
      dshManager: {
        autoHealEnabled: true,
        maxAutoHealPerBoot: 5,
        getStatus: () => ({ ready: true, running: true }),
        getCurrentVersion: () => '0.3.0-rc.1',
        ensureValidUpstreamCookie: async () => 'dsh-auth-test=secret-upstream-cookie',
        setAutoHeal: () => {},
        stop: async () => {}
      },
      versionService: { describeProjectVersion: () => ({ version: '1.0.4', versionMismatch: false, sources: [] }) },
      DshCoreWatchdog: null,
      backupService: {},
      pluginManager: { getPlugins: () => ({ ok: true, plugins: [] }) },
      ToolCacheHealer: null
    });

    const appOff = createApp({
      persisted: { authToken, mcpOauthCallbackPublic: false },
      configState: { locked: false, files: [] },
      env: { PROXY_PORT: '0', DSH_PORT: String(dshPort), AUTH_TOKEN: authToken },
      services: makeStubServices()
    });
    const gwPortOff = await listenServer(appOff.server);

    const appOn = createApp({
      persisted: { authToken, mcpOauthCallbackPublic: true },
      configState: { locked: false, files: [] },
      env: { PROXY_PORT: '0', DSH_PORT: String(dshPort), AUTH_TOKEN: authToken },
      services: makeStubServices()
    });
    const gwPortOn = await listenServer(appOn.server);

    try {
      // 1) 默认关闭时，未携带网关鉴权的 GET /mcp/oauth/callback/<hex> 被拦截（401 或重定向 /login）
      const blockedRes = await fetch(
        `http://127.0.0.1:${gwPortOff}/mcp/oauth/callback/${validHex}?code=good-code&state=s1`,
        { redirect: 'manual' }
      );
      assert.equal(blockedRes.status, 401);

      // 2) 手动回调中继（已鉴权）：good-code -> 200 ok=true
      const relayOk = await fetch(`http://127.0.0.1:${gwPortOff}/account/callback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          link: `http://127.0.0.1:${dshPort}/mcp/oauth/callback/${validHex}?code=good-code&state=s1`
        })
      });
      assert.equal(relayOk.status, 200);
      const relayOkJson = await relayOk.json();
      assert.equal(relayOkJson.ok, true);

      // 3) 手动回调中继：error=access_denied -> 502 ACCOUNT_CALLBACK_REJECTED
      const relayDenied = await fetch(`http://127.0.0.1:${gwPortOff}/account/callback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          link: `http://127.0.0.1:${dshPort}/mcp/oauth/callback/${validHex}?error=access_denied&state=s1`
        })
      });
      assert.equal(relayDenied.status, 502);
      const relayDeniedJson = await relayDenied.json();
      assert.equal(relayDeniedJson.ok, false);
      assert.equal(relayDeniedJson.errorCode, 'ACCOUNT_CALLBACK_REJECTED');

      // 4) 开启 mcpOauthCallbackPublic 后：未鉴权合法 GET 直通上游，不附带 upstreamCookie 且不注入 HTML 垫片
      upstreamHits.length = 0;
      const pubRes = await fetch(
        `http://127.0.0.1:${gwPortOn}/mcp/oauth/callback/${validHex}?code=good-code&state=s2`
      );
      assert.equal(pubRes.status, 200);
      const pubHtml = await pubRes.text();
      assert.ok(pubHtml.includes('Authorization received.'));
      assert.ok(!pubHtml.includes('__DSH_TRANSPORT__'), '不得向严格 CSP 回调页注入 HTML 垫片');
      assert.equal(upstreamHits.length, 1);
      assert.equal(upstreamHits[0].host, `127.0.0.1:${dshPort}`);
      assert.equal(upstreamHits[0].cookie, '', '免鉴权回调直通绝不附加网关上游会话 Cookie');

      // 5) 开启 mcpOauthCallbackPublic 时，缺失 state 的畸形请求仍被鉴权拦截
      const malformedRes = await fetch(
        `http://127.0.0.1:${gwPortOn}/mcp/oauth/callback/${validHex}?code=good-code`,
        { redirect: 'manual' }
      );
      assert.equal(malformedRes.status, 401);

      // 6) /__api/account/client-version 优先读取活跃 dshManager 版本
      const verRes = await fetch(`http://127.0.0.1:${gwPortOn}/__api/account/client-version`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      assert.equal(verRes.status, 200);
      assert.deepEqual(await verRes.json(), { version: '0.3.0-rc.1' });
    } finally {
      await closeServer(appOff.server);
      await closeServer(appOn.server);
      await closeServer(fakeDsh);
    }
  });

  await check('C3. /admin/api/dsh/versions 返回 compatibilityV2，且环境变量锁定 MCP_OAUTH_CALLBACK_PUBLIC=0 时不被 config/save 内存覆盖', async () => {
    const authToken = 'StrongTestToken#2026';
    session.updateAuthToken(authToken);
    const versionServiceReal = require(path.join(root, 'gateway/src/dsh/version-service.js'));
    const cfgDirC3 = path.join(tmpRoot, 'cfg-c3');
    fs.mkdirSync(cfgDirC3, { recursive: true });
    const prevCfgFile = process.env.GATEWAY_CONFIG_FILE;
    process.env.GATEWAY_CONFIG_FILE = path.join(cfgDirC3, 'gateway.config.json');

    const appEnvLocked = createApp({
      persisted: { authToken, mcpOauthCallbackPublic: false },
      configState: { locked: false, files: [] },
      env: { PROXY_PORT: '0', DSH_PORT: '3079', AUTH_TOKEN: authToken, MCP_OAUTH_CALLBACK_PUBLIC: '0' },
      services: {
        desktopManager: { getStatus: () => ({ enabled: false, running: false }), isEnabled: () => false, stop: async () => {} },
        dshManager: {
          autoHealEnabled: true,
          maxAutoHealPerBoot: 5,
          getStatus: () => ({ ready: true, running: true }),
          getCurrentVersion: () => '0.4.1-alpha.2',
          fetchAvailableVersions: async () => ({ ok: true, current: '0.4.1-alpha.2', versions: ['0.4.1-alpha.2', '0.4.1-alpha.1', '0.4.0-rc.2', '0.4.0-rc.1', '0.4.0-alpha.3', '0.4.0-alpha.2', '0.4.0-alpha.1', '0.3.0-rc.5', '0.3.0-rc.4', '0.3.0-rc.3', '0.3.0-rc.2', '0.3.0-rc.1', '0.2.3-alpha.4'] }),
          setAutoHeal: () => {},
          stop: async () => {}
        },
        versionService: versionServiceReal,
        DshCoreWatchdog: null,
        backupService: {},
        pluginManager: { getPlugins: () => ({ ok: true, plugins: [] }) },
        ToolCacheHealer: null
      },
      scheduleRestart: () => {}
    });
    const portLocked = await listenServer(appEnvLocked.server);
    try {
      const dv = await (await fetch(`http://127.0.0.1:${portLocked}/admin/api/dsh/versions`, {
        headers: { Authorization: `Bearer ${authToken}` }
      })).json();
      assert.equal(dv.compatibility?.schema, 3);
      assert.equal(dv.compatibility?.recommendedDsh, '0.4.1-alpha.2');
      assert.equal(dv.versionEvaluations?.['0.4.1-alpha.2']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.4.1-alpha.1']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.4.0-rc.2']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.4.0-rc.1']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.4.0-alpha.3']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.4.0-alpha.2']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.4.0-alpha.1']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.3.0-rc.5']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.3.0-rc.4']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.3.0-rc.3']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.3.0-rc.2']?.kind, 'adapted');
      assert.equal(dv.versionEvaluations?.['0.3.0-rc.1']?.kind, 'adapted');

      const stBefore = await (await fetch(`http://127.0.0.1:${portLocked}/admin/api/status`, {
        headers: { Authorization: `Bearer ${authToken}` }
      })).json();
      assert.equal(stBefore.configSource?.mcpOauthCallbackPublic, 'env');
      assert.equal(stBefore.mcpOauthCallbackPublic, false);

      const saveRes = await fetch(`http://127.0.0.1:${portLocked}/admin/api/config/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ proxyPort: 3080, adminPath: '/admin', vncPath: '/vnc', mcpOauthCallbackPublic: true })
      });
      assert.equal(saveRes.status, 200);

      const stAfter = await (await fetch(`http://127.0.0.1:${portLocked}/admin/api/status`, {
        headers: { Authorization: `Bearer ${authToken}` }
      })).json();
      assert.equal(stAfter.mcpOauthCallbackPublic, false, 'env 锁定的 MCP_OAUTH_CALLBACK_PUBLIC=0 不得在内存中被覆盖为 true');
    } finally {
      if (prevCfgFile === undefined) delete process.env.GATEWAY_CONFIG_FILE;
      else process.env.GATEWAY_CONFIG_FILE = prevCfgFile;
      await closeServer(appEnvLocked.server);
    }
  });

  console.log('\n=== D. 大体积流式上传分片续期防 504 & WebSocket 401 重换 Cookie ===');
  const { createDshProxy } = require(path.join(root, 'gateway/src/proxy/dsh-proxy.js'));

  await check('D1. 流式上传分片持续发送超过基础 proxyTimeoutMs 时不误触发 504，且 WS 401 自动失效并重换上游 Cookie', async () => {
    let invalidated = 0;
    let exchanged = 0;
    const fakeUpstream = http.createServer((req, res) => {
      let bytes = 0;
      req.on('data', (c) => {
        bytes += c.length;
      });
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, bytes }));
      });
    });
    fakeUpstream.on('upgrade', (req, socket) => {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    });
    const upPort = await listenServer(fakeUpstream);

    const dshProxy = createDshProxy({
      runtimeConfig: {
        proxyPort: 3080,
        dshPort: upPort,
        dshTarget: `http://127.0.0.1:${upPort}`,
        proxyTimeoutMs: 120 // 120ms 极短基础超时，验证流式上传分片续期与大文件路由放宽
      },
      dshManager: {
        invalidateUpstreamCookie: () => {
          invalidated++;
        },
        exchangeSessionCookie: async () => {
          exchanged++;
          return 'dsh-auth-new=1';
        }
      }
    });

    const proxySrv = http.createServer(async (req, res) => {
      await dshProxy.alignHeaders(req);
      dshProxy.web(req, res);
    });
    proxySrv.on('upgrade', async (req, socket, head) => {
      await dshProxy.alignHeaders(req);
      dshProxy.ws(req, socket, head);
    });
    const proxyPort = await listenServer(proxySrv);

    try {
      // 1) 持续 320ms 分 4 批发送流式分片（远超 120ms 基础超时），验证零误杀返回 200
      const uploadResp = await new Promise((resolve, reject) => {
        const req = http.request(
          {
            host: '127.0.0.1',
            port: proxyPort,
            path: '/api/deepseek-chat-import/archive?workspaceId=ws1',
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' }
          },
          (res) => {
            let raw = '';
            res.on('data', (d) => {
              raw += d.toString('utf8');
            });
            res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
          }
        );
        req.on('error', reject);
        let sent = 0;
        const tick = () => {
          sent++;
          req.write(Buffer.alloc(1024, 0x61));
          if (sent < 4) setTimeout(tick, 90);
          else req.end();
        };
        tick();
      });
      assert.equal(uploadResp.status, 200);
      assert.equal(uploadResp.body.bytes, 4096);

      // 2) WebSocket 升级被上游返回 401 时，触发 invalidateUpstreamCookie + exchangeSessionCookie
      await new Promise((resolve) => {
        const sock = net.connect(proxyPort, '127.0.0.1', () => {
          sock.write(
            [
              'GET /api/remote.mux HTTP/1.1',
              `Host: 127.0.0.1:${proxyPort}`,
              'Upgrade: websocket',
              'Connection: Upgrade',
              'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
              'Sec-WebSocket-Version: 13',
              '',
              ''
            ].join('\r\n')
          );
        });
        sock.on('data', () => {});
        sock.on('close', resolve);
        sock.on('error', resolve);
      });
      assert.equal(invalidated, 1);
      assert.equal(exchanged, 1);
    } finally {
      await closeServer(proxySrv);
      await closeServer(fakeUpstream);
    }
  });

  console.log('\n=== E. SQLite 跨 DSH_HOME 会话标记重定位 & mini 模式 dsh-cua-windows 裁剪 ===');
  const { relocateSqliteSegmentMarkers } = require(path.join(root, 'gateway/src/backup/restore.js'));

  await check('E1. relocateSqliteSegmentMarkers 自动重定位跨 DSH_HOME（含 Windows 反斜杠）的 sessions.sqlite 绝对路径并收敛 0600 权限', () => {
    const stagedDsh = path.join(tmpRoot, 'staged-dsh');
    const segDir = path.join(stagedDsh, 'sessions', '.segments');
    fs.mkdirSync(segDir, { recursive: true });
    const markerFile = path.join(segDir, 'abc123.json');
    const winMarkerFile = path.join(segDir, 'win456.json');
    fs.writeFileSync(
      markerFile,
      JSON.stringify({ id: 'sess-1', database: '/root/.dsh/sessions/.segments/sessions.sqlite' }),
      { mode: 0o644 }
    );
    fs.writeFileSync(
      winMarkerFile,
      JSON.stringify({ id: 'sess-2', database: 'C:\\Users\\demo\\.dsh\\sessions\\.segments\\sessions.sqlite' }),
      { mode: 0o644 }
    );
    const count = relocateSqliteSegmentMarkers(stagedDsh, '/home/dsh/.dsh');
    assert.equal(count, 2);
    const updated = JSON.parse(fs.readFileSync(markerFile, 'utf8'));
    assert.equal(updated.database, '/home/dsh/.dsh/sessions/.segments/sessions.sqlite');
    const updatedWin = JSON.parse(fs.readFileSync(winMarkerFile, 'utf8'));
    assert.equal(updatedWin.database, '/home/dsh/.dsh/sessions/.segments/sessions.sqlite');
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(markerFile).mode & 0o777, 0o600);
    }
  });

  await check('E2. prune-runtime-deps.mjs --level mini 自动裁剪 dsh-cua-windows/native 并保留 package.json 与 lib/*.js', () => {
    const nmRoot = path.join(tmpRoot, 'mini-prune', 'node_modules', '@deepseek-ai', 'dsh-cua-windows');
    fs.mkdirSync(path.join(nmRoot, 'native', 'bin'), { recursive: true });
    fs.mkdirSync(path.join(nmRoot, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(nmRoot, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-cua-windows' }));
    fs.writeFileSync(path.join(nmRoot, 'lib', 'index.js'), 'export {};\n');
    fs.writeFileSync(path.join(nmRoot, 'native', 'bin', 'dsh-cua-windows.exe'), Buffer.alloc(4096));

    const r = spawnSync(
      process.execPath,
      [path.join(root, 'scripts/prune-runtime-deps.mjs'), '--root', path.join(tmpRoot, 'mini-prune', 'node_modules'), '--level', 'mini'],
      { encoding: 'utf8' }
    );
    assert.equal(r.status, 0, r.stdout + '\n' + r.stderr);
    assert.equal(fs.existsSync(path.join(nmRoot, 'native')), false);
    assert.equal(fs.existsSync(path.join(nmRoot, 'package.json')), true);
    assert.equal(fs.existsSync(path.join(nmRoot, 'lib', 'index.js')), true);
  });

  await check('E3. migrateRenamedOfficialBundles 支持 0.2.3 <-> 0.3.0 双向平滑迁移且不受 profile 残留副本干扰', () => {
    const { migrateRenamedOfficialBundles } = require(path.join(root, 'scripts/lib/stale-bundles.cjs'));
    // 构造 0.3.0 核心锚点（仅含 dsh-client-ui-exec-host）
    const anchor030Dir = path.join(tmpRoot, 'anchor-030', 'node_modules', '@deepseek-ai');
    fs.mkdirSync(path.join(anchor030Dir, 'dsh'), { recursive: true });
    fs.mkdirSync(path.join(anchor030Dir, 'dsh-client-ui-exec-host'), { recursive: true });
    const anchor030Pkg = path.join(anchor030Dir, 'dsh', 'package.json');
    fs.writeFileSync(anchor030Pkg, JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.3.0-rc.1' }));
    fs.writeFileSync(path.join(anchor030Dir, 'dsh-client-ui-exec-host', 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-client-ui-exec-host' }));

    const pkg = {
      dependencies: { '@deepseek-ai/dsh-client-ui-environment': '^0.2.3-alpha.4' },
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-client-ui-environment'] } }
    };
    const state = { disabled: [], uninstalled: [], known: ['@deepseek-ai/dsh-client-ui-environment'] };
    const fwd = migrateRenamedOfficialBundles(pkg, state, { installAnchors: [anchor030Pkg] });
    assert.equal(fwd.pkgChanged, true);
    assert.equal(fwd.stateChanged, true);
    assert.deepEqual(pkg.dsh.profile.bundles, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-client-ui-exec-host']);
    assert.equal(pkg.dependencies['@deepseek-ai/dsh-client-ui-environment'], undefined);
    assert.deepEqual(state.known, ['@deepseek-ai/dsh-client-ui-exec-host']);

    // 构造 0.2.3 核心锚点（仅含 dsh-client-ui-environment），验证在线回滚反向迁移
    const anchor023Dir = path.join(tmpRoot, 'anchor-023', 'node_modules', '@deepseek-ai');
    fs.mkdirSync(path.join(anchor023Dir, 'dsh'), { recursive: true });
    fs.mkdirSync(path.join(anchor023Dir, 'dsh-client-ui-environment'), { recursive: true });
    const anchor023Pkg = path.join(anchor023Dir, 'dsh', 'package.json');
    fs.writeFileSync(anchor023Pkg, JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.2.3-alpha.4' }));
    fs.writeFileSync(path.join(anchor023Dir, 'dsh-client-ui-environment', 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-client-ui-environment' }));

    const rev = migrateRenamedOfficialBundles(pkg, state, { installAnchors: [anchor023Pkg] });
    assert.equal(rev.pkgChanged, true);
    assert.equal(rev.stateChanged, true);
    assert.deepEqual(pkg.dsh.profile.bundles, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-client-ui-environment']);
    assert.deepEqual(state.known, ['@deepseek-ai/dsh-client-ui-environment']);
  });
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

console.log('\n────────────────────────────────────────');
console.log(
  fail === 0
    ? `✅ DSH 0.3.0-rc.1 适配专项单测通过（${pass}/${pass + fail}）`
    : `❌ DSH 0.3.0-rc.1 适配专项单测失败：${fail} 项`
);
process.exit(fail === 0 ? 0 : 1);
