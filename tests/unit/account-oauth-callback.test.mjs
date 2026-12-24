#!/usr/bin/env node
/**
 * 回归测试：DeepSeek 账号 OAuth 回调 Host 对齐、HSTS 回退与状态判定（PR #25 补完）
 *
 * 覆盖：
 *   1) normalizeAccountCallbackLink / resolveOAuthCallbackHost 归一规则（HSTS 443/80、默认 80、IPv6、远端域名防透传、trustProxy 边界）
 *   2) POST /account/callback 手动粘贴回调中继（Host 透传、RFC 6797 HSTS 80/443 自动回退、302 判定成功、200 失败页 / 204 取消 / 404 / 400 / 410 均判拒绝、非字符串 JSON 防护、超时返回 502）
 *   3) GET /oauth/callback 免鉴权反代透传（proxyReq 覆盖 loopback Host、不挂载特权 Cookie、不破坏上游失败页 CSP 与 <!doctype html>、反斜杠 URL 混淆防护）
 *   4) 前端 8 语言词典 ACCOUNT_CALLBACK_REJECTED 与 dsh-container-helper 0.2.3+ watch 流解包验证
 *
 * 用法: node tests/unit/account-oauth-callback.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

const ENV_KEYS = [
  'DSH_HOME',
  'DSH_DIR',
  'DSH_SNAPSHOTS_DIR',
  'DSH_VERSIONS_DIR',
  'GATEWAY_CONFIG_FILE',
  'SESSION_SECRET_FILE',
  'DSH_SKIP_PM_CONFIG_SYNC',
  'AUTH_TOKEN',
  'ACCESS_CODE'
];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-oauth-cb-'));
const dshDir = path.join(tmpRoot, '.dsh');
fs.mkdirSync(dshDir, { recursive: true });

process.env.DSH_HOME = tmpRoot;
process.env.DSH_DIR = dshDir;
process.env.DSH_SNAPSHOTS_DIR = path.join(tmpRoot, '.dsh-snapshots');
process.env.DSH_VERSIONS_DIR = path.join(tmpRoot, '.dsh-versions');
process.env.GATEWAY_CONFIG_FILE = path.join(dshDir, 'gateway.config.json');
process.env.SESSION_SECRET_FILE = path.join(dshDir, '.session_secret');
process.env.DSH_SKIP_PM_CONFIG_SYNC = '1';
process.env.AUTH_TOKEN = 'OAuth-Test-Strong-Token#2026';
delete process.env.ACCESS_CODE;

const { createApp } = require(path.join(root, 'gateway/src/bootstrap.js'));
const { computeCapabilities } = require(path.join(root, 'gateway/src/core/capabilities.js'));
const { normalizeAccountCallbackLink } = require(path.join(root, 'gateway/src/routes/account.js'));
const { resolveOAuthCallbackHost } = require(path.join(root, 'gateway/src/proxy/dsh-proxy.js'));
const versionService = require(path.join(root, 'gateway/src/dsh/version-service.js'));
const { isValidVersion } = require(path.join(root, 'gateway/src/dsh/dsh-version.js'));

let pass = 0;
let fail = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log('   ✔ ' + name);
    pass++;
  } catch (err) {
    console.log('   ❌ ' + name + '  → ' + (err && err.message ? err.message : String(err)));
    fail++;
  }
}

function rawRequest(port, reqPath, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method, headers },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          resolve({
            status: res.statusCode,
            headers: res.headers,
            text: buf.toString('utf8')
          });
        });
      }
    );
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

function listenServer(srv) {
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => resolve(srv.address().port));
  });
}

function closeServer(srv) {
  return new Promise((resolve) => {
    if (!srv) return resolve();
    srv.close(() => resolve());
  });
}

function createStubServices() {
  return {
    dshManager: {
      getStatus: () => ({ version: '0.2.3-alpha.3', running: true, ready: true }),
      getCurrentVersion: () => '0.2.3-alpha.3',
      getNpmRegistry: () => 'https://registry.npmmirror.com',
      setNpmRegistry: (u) => u,
      setAutoHeal: () => {},
      isValidVersion,
      ensureValidUpstreamCookie: async () => 'dsh_session=upstream_ok',
      invalidateUpstreamCookie: () => {},
      boot: async () => ({ ok: true }),
      stop: async () => ({ ok: true }),
      restart: async () => ({ ok: true })
    },
    desktopManager: {
      isEnabled: () => false,
      updateConfig: () => {},
      getStatus: () => ({ enabled: false, running: false }),
      start: async () => ({ ok: true }),
      stop: async () => ({ ok: true })
    },
    versionService,
    backupService: {
      listBackups: () => ({ ok: true, snapshots: [] }),
      isBusy: () => false,
      getActiveTask: () => null,
      getBackupJob: () => null
    },
    pluginManager: {
      listPlugins: () => ({ ok: true, plugins: [] })
    },
    DshCoreWatchdog: null,
    ToolCacheHealer: null
  };
}

// 复刻 dsh-deepseek-account@0.2.3-alpha.3 的 webserver/request 回调匹配与响应语义
const state = {
  attemptOrigin: 'http://localhost:443',
  expectedState: 'valid_state_1',
  mode: 'authorized', // 'authorized' | 'exchange_failed_web' | 'cancelled' | 'expired' | 'slow'
  unmatchedSpa200: false,
  lastSeenHost: '',
  seenHosts: [],
  lastSeenCookie: ''
};

function resetSeen() {
  state.lastSeenHost = '';
  state.seenHosts = [];
  state.lastSeenCookie = '';
}

const FAILED_HTML =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>登录失败</title>' +
  '<body><p>登录失败，请关闭此标签页并在原页面重试。</p><script nonce="testnonce">window.close()</script></body></html>';

const mockDsh = http.createServer((req, res) => {
  state.lastSeenHost = req.headers.host || '';
  state.seenHosts.push(state.lastSeenHost);
  state.lastSeenCookie = req.headers.cookie || '';

  if ((req.url || '').startsWith('/oauth/callback')) {
    const callbackOrigin = new URL(state.attemptOrigin);
    let receivedOrigin;
    try {
      receivedOrigin = new URL(`http://${req.headers.host ?? ''}`);
    } catch {
      res.writeHead(404).end('invalid host');
      return;
    }
    if (receivedOrigin.href !== callbackOrigin.href) {
      if (state.unmatchedSpa200) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><html><body>SPA</body></html>');
      } else {
        res.writeHead(404).end('host mismatch');
      }
      return;
    }
    const url = new URL(req.url, callbackOrigin);
    if (url.origin !== callbackOrigin.origin || url.pathname !== '/oauth/callback') {
      res.writeHead(404).end('path mismatch');
      return;
    }
    const code = url.searchParams.get('code');
    const st = url.searchParams.get('state') || '';
    if (
      req.method !== 'GET' ||
      !code ||
      st !== state.expectedState ||
      url.searchParams.getAll('code').length !== 1 ||
      url.searchParams.getAll('state').length !== 1
    ) {
      res.writeHead(400, { 'cache-control': 'no-store' }).end();
      return;
    }
    if (state.mode === 'expired') {
      res.writeHead(410, { 'cache-control': 'no-store' }).end();
      return;
    }
    if (state.mode === 'slow') {
      const slowTimer = setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(302, {
            location: 'https://platform.deepseek.com/dsh/authorized?login_source=web',
            'cache-control': 'no-store'
          }).end();
        }
      }, 250);
      if (slowTimer.unref) slowTimer.unref();
      res.on('close', () => clearTimeout(slowTimer));
      return;
    }
    if (state.mode === 'exchange_failed_web') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'none'; script-src 'nonce-testnonce'; frame-ancestors 'none'"
      }).end(FAILED_HTML);
      return;
    }
    if (state.mode === 'cancelled') {
      res.writeHead(204, { 'cache-control': 'no-store' }).end();
      return;
    }
    res.writeHead(302, {
      location: 'https://platform.deepseek.com/dsh/authorized?login_source=web',
      'cache-control': 'no-store'
    }).end();
    return;
  }

  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end('<!DOCTYPE html><html><head><title>DSH</title></head><body>ok</body></html>');
});

let dshPort = 0;
let app = null;
let gwPort = 0;
let fastTimeoutApp = null;
let fastTimeoutPort = 0;

try {
  console.log('\n=== 1. normalizeAccountCallbackLink 与 resolveOAuthCallbackHost 单测 ===');

  await test('normalizeAccountCallbackLink 处理标准、HSTS 升级、默认 80、IPv6 与远端域名归一', () => {
    const c1 = normalizeAccountCallbackLink('http://localhost:443/oauth/callback?code=c1&state=s1');
    assert.deepEqual(c1, { ok: true, query: '?code=c1&state=s1', host: 'localhost:443' });

    const c2 = normalizeAccountCallbackLink('https://localhost:443/oauth/callback?code=c1&state=s1');
    assert.deepEqual(c2, { ok: true, query: '?code=c1&state=s1', host: 'localhost:443' });

    // 无显式端口的 https://localhost/... 同时携带 altHost 以兼容 RFC 6797 §8.3 对 :80 的 HSTS 升级
    const c3 = normalizeAccountCallbackLink('https://localhost/oauth/callback?code=c1&state=s1#frag');
    assert.deepEqual(c3, { ok: true, query: '?code=c1&state=s1', host: 'localhost:443', altHost: 'localhost:80' });

    const c4 = normalizeAccountCallbackLink('http://localhost/oauth/callback?code=c1&state=s1');
    assert.deepEqual(c4, { ok: true, query: '?code=c1&state=s1', host: 'localhost:80' });

    assert.equal(normalizeAccountCallbackLink('http://127.0.0.1:3080/oauth/callback?code=a&state=b').host, '127.0.0.1:3080');
    assert.equal(normalizeAccountCallbackLink('http://[::1]:3080/oauth/callback?code=a&state=b').host, '[::1]:3080');

    // 用户手工将 localhost 改为外部域名/文档网段 IP 时统一归一为 localhost，不向上游透传任意 Host
    assert.equal(normalizeAccountCallbackLink('https://dsh.example.com/oauth/callback?code=a&state=b').host, 'localhost:443');
    assert.equal(normalizeAccountCallbackLink('http://192.0.2.10:5666/oauth/callback?code=a&state=b').host, 'localhost:5666');
  });

  await test('normalizeAccountCallbackLink 拒绝非法类型、端口、凭据、重复参数等异常输入', () => {
    assert.equal(normalizeAccountCallbackLink('').reason, 'empty_url');
    assert.equal(normalizeAccountCallbackLink(Object.create(null)).reason, 'invalid_url');
    assert.equal(normalizeAccountCallbackLink(['http://localhost:3080/oauth/callback?code=a&state=b']).reason, 'invalid_url');
    assert.equal(normalizeAccountCallbackLink('not-url').reason, 'invalid_url');
    assert.equal(normalizeAccountCallbackLink('ftp://localhost:3080/oauth/callback?code=a&state=b').reason, 'invalid_protocol');
    assert.equal(normalizeAccountCallbackLink('http://u:p@localhost:3080/oauth/callback?code=a&state=b').reason, 'credentials_not_allowed');
    assert.equal(normalizeAccountCallbackLink('http://localhost:0/oauth/callback?code=a&state=b').reason, 'invalid_port');
    assert.equal(normalizeAccountCallbackLink('http://localhost:3080/other?code=a&state=b').reason, 'invalid_path');
    assert.equal(normalizeAccountCallbackLink('http://localhost:3080/oauth/callback?code=a').reason, 'missing_code_or_state');
    assert.equal(normalizeAccountCallbackLink('http://localhost:3080/oauth/callback?code=a&code=b&state=s').reason, 'missing_code_or_state');
  });

  await test('resolveOAuthCallbackHost 严格区分 trustProxy 边界并处理异常 Host 回退', () => {
    const rcDefault = { proxyPort: 3080, trustProxy: false };
    assert.equal(resolveOAuthCallbackHost({ headers: { host: 'localhost:3080' } }, rcDefault), 'localhost:3080');
    assert.equal(resolveOAuthCallbackHost({ headers: { host: '127.0.0.1:3080' } }, rcDefault), '127.0.0.1:3080');
    assert.equal(resolveOAuthCallbackHost({ headers: { host: '[::1]:3080' } }, rcDefault), '[::1]:3080');
    assert.equal(resolveOAuthCallbackHost({ headers: { host: 'localhost' } }, rcDefault), 'localhost:80');
    assert.equal(resolveOAuthCallbackHost({ headers: { host: '192.0.2.10:3080' } }, rcDefault), 'localhost:3080');
    assert.equal(
      resolveOAuthCallbackHost({ socket: { remoteAddress: '203.0.113.9' }, headers: { host: 'dsh.example.com', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'evil.com:9999', 'x-forwarded-port': '9999' } }, rcDefault),
      'localhost:80'
    );
    assert.equal(resolveOAuthCallbackHost({ headers: {} }, rcDefault), 'localhost:3080');
    assert.equal(resolveOAuthCallbackHost({ headers: { host: 'localhost:0' } }, rcDefault), 'localhost:3080');
    assert.equal(resolveOAuthCallbackHost({ headers: { host: '[::1]:0' } }, rcDefault), 'localhost:3080');
    assert.equal(resolveOAuthCallbackHost({ headers: { host: 'localhost:99999' } }, rcDefault), 'localhost:3080');
    assert.equal(resolveOAuthCallbackHost({ headers: { host: '@127.0.0.1:9999' } }, rcDefault), 'localhost:3080');
    assert.equal(resolveOAuthCallbackHost({ headers: { host: 'evil.com/sub' } }, rcDefault), 'localhost:3080');

    // trustProxy=true 且命中可信代理对端时采信反代注入的 X-Forwarded-Host / X-Forwarded-Port / X-Forwarded-Proto
    const rcTrusted = { proxyPort: 3080, trustProxy: true };
    assert.equal(
      resolveOAuthCallbackHost({ socket: { remoteAddress: '127.0.0.1' }, headers: { host: '127.0.0.1:3080', 'x-forwarded-host': 'dsh.example.com:8443', 'x-forwarded-proto': 'https' } }, rcTrusted),
      'localhost:8443'
    );
    assert.equal(
      resolveOAuthCallbackHost({ socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'localhost', 'x-forwarded-port': '8443', 'x-forwarded-proto': 'https' } }, rcTrusted),
      'localhost:8443'
    );
    assert.equal(
      resolveOAuthCallbackHost({ socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'dsh.example.com', 'x-forwarded-proto': 'https' } }, rcTrusted),
      'localhost:443'
    );
    // trustProxy=true 但直连对端为公网非可信 IP 时，仍拒绝转发头伪造
    assert.equal(
      resolveOAuthCallbackHost({ socket: { remoteAddress: '203.0.113.9' }, headers: { host: 'dsh.example.com', 'x-forwarded-host': 'evil.com:9999', 'x-forwarded-proto': 'https' } }, rcTrusted),
      'localhost:80'
    );
  });

  dshPort = await listenServer(mockDsh);

  app = createApp({
    capabilities: computeCapabilities({ DSH_VARIANT: 'full' }),
    services: createStubServices(),
    env: { ...process.env, DSH_PORT: String(dshPort), PROXY_PORT: '0' },
    persisted: {},
    configState: { locked: false, reason: null, files: [] }
  });
  gwPort = await listenServer(app.server);

  const authHeaders = {
    authorization: 'Bearer OAuth-Test-Strong-Token#2026',
    'content-type': 'application/json'
  };

  console.log('\n=== 2. POST /account/callback 手动回调中继端到端验证 ===');

  await test('未鉴权调用 POST /account/callback 返回 401 AUTH_REQUIRED', async () => {
    const body = JSON.stringify({ link: 'http://localhost:443/oauth/callback?code=ok&state=valid_state_1' });
    const r = await rawRequest(gwPort, '/account/callback', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) },
      body
    });
    assert.equal(r.status, 401);
  });

  await test('非字符串 JSON link 返回 400，反斜杠畸形 URL 不触发 500 崩溃或路径越权混淆', async () => {
    for (const badPayload of [
      JSON.stringify({ link: { toString: 1 } }),
      JSON.stringify({ link: ['http://localhost:443/oauth/callback?code=ok&state=valid_state_1'] })
    ]) {
      const r = await rawRequest(gwPort, '/account/callback', {
        method: 'POST',
        headers: {
          authorization: 'Bearer OAuth-Test-Strong-Token#2026',
          'content-type': 'Application/JSON; charset=utf-8',
          'content-length': String(Buffer.byteLength(badPayload))
        },
        body: badPayload
      });
      assert.equal(r.status, 400);
    }

    // 反斜杠前缀不再被 WHATWG URL 误解析为 authority（未鉴权返回 401 而非 500；鉴权后不会重写命中 /admin/api/status）
    const rBackslash = await rawRequest(gwPort, '/\\:99999');
    assert.equal(rBackslash.status, 401);

    const rDesync = await rawRequest(gwPort, '/\\dummy/admin/api/status', {
      headers: { authorization: 'Bearer OAuth-Test-Strong-Token#2026' }
    });
    assert.ok(!rDesync.text.includes('"npmRegistry"'), '反斜杠前缀不得将 /\\dummy/admin/api/status 改写为 /admin/api/status');
  });

  await test('远程 HTTPS (443)、HSTS 升级与外部域名替换链接均归一为 localhost:443 并返回 200 ok=true', async () => {
    state.attemptOrigin = 'http://localhost:443';
    state.mode = 'authorized';
    state.unmatchedSpa200 = false;

    for (const link of [
      'http://localhost:443/oauth/callback?code=ok&state=valid_state_1',
      'https://localhost:443/oauth/callback?code=ok&state=valid_state_1',
      'https://localhost/oauth/callback?code=ok&state=valid_state_1',
      'https://dsh.example.com/oauth/callback?code=ok&state=valid_state_1'
    ]) {
      resetSeen();
      const body = JSON.stringify({ link });
      const r = await rawRequest(gwPort, '/account/callback', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'x-forwarded-proto': 'https',
          'content-length': String(Buffer.byteLength(body))
        },
        body
      });
      assert.equal(r.status, 200, `failed for ${link}: ${r.text}`);
      const j = JSON.parse(r.text);
      assert.equal(j.ok, true);
      assert.equal(j.status, 302);
      assert.equal(state.lastSeenHost, 'localhost:443');
    }
  });

  await test('远程 HTTP 默认 80 端口（含表单提交与 RFC 6797 HSTS 升级为 https://localhost 场景）均命中 localhost:80', async () => {
    state.attemptOrigin = 'http://localhost:80';
    state.mode = 'authorized';

    // 1) 标准 http://localhost/... + x-www-form-urlencoded 表单提交
    resetSeen();
    const formBody = new URLSearchParams({ link: 'http://localhost/oauth/callback?code=ok&state=valid_state_1' }).toString();
    const rForm = await rawRequest(gwPort, '/account/callback', {
      method: 'POST',
      headers: {
        authorization: 'Bearer OAuth-Test-Strong-Token#2026',
        'content-type': 'application/x-www-form-urlencoded',
        'content-length': String(Buffer.byteLength(formBody))
      },
      body: formBody
    });
    assert.equal(rForm.status, 200);
    assert.equal(state.lastSeenHost, 'localhost:80');

    // 2) 浏览器 HSTS 将 http://localhost:80 升级为 https://localhost（经可信 HTTPS 反代首次尝试 :443 返回 SPA 200 也能回退 :80）
    const trustBoundary = require(path.join(root, 'gateway/src/auth/trust-boundary.js'));
    trustBoundary.setTrustProxy(true);
    state.unmatchedSpa200 = true;
    resetSeen();
    const hstsBody = JSON.stringify({ link: 'https://localhost/oauth/callback?code=ok&state=valid_state_1' });
    const rHsts = await rawRequest(gwPort, '/account/callback', {
      method: 'POST',
      headers: {
        ...authHeaders,
        'x-forwarded-proto': 'https',
        'content-length': String(Buffer.byteLength(hstsBody))
      },
      body: hstsBody
    });
    state.unmatchedSpa200 = false;
    trustBoundary.setTrustProxy(false);
    assert.equal(rHsts.status, 200);
    assert.deepEqual(state.seenHosts, ['localhost:443', 'localhost:80']);
  });

  await test('上游 auth_exchange 失败返回 200 HTML 错误页时必须判为 502 拒绝（杜绝假阳性）', async () => {
    state.attemptOrigin = 'http://localhost:443';
    state.mode = 'exchange_failed_web';
    resetSeen();

    const body = JSON.stringify({ link: 'http://localhost:443/oauth/callback?code=used&state=valid_state_1' });
    const r = await rawRequest(gwPort, '/account/callback', {
      method: 'POST',
      headers: { ...authHeaders, 'accept-language': 'zh-CN', 'content-length': String(Buffer.byteLength(body)) },
      body
    });
    assert.equal(r.status, 502);
    const j = JSON.parse(r.text);
    assert.equal(j.ok, false);
    assert.equal(j.status, 200);
    assert.equal(j.errorCode, 'ACCOUNT_CALLBACK_REJECTED');
    assert.ok(j.error && j.error === j.message, 'error 字段与 message 对齐以兼容前端 translateError');
  });

  await test('上游返回 204 取消、400 state 错误、410 过期、404 Host 不匹配均判为 502 拒绝', async () => {
    state.attemptOrigin = 'http://localhost:443';

    for (const [mode, link, expectedUpstreamStatus] of [
      ['cancelled', 'http://localhost:443/oauth/callback?code=ok&state=valid_state_1', 204],
      ['authorized', 'http://localhost:443/oauth/callback?code=ok&state=wrong_state', 400],
      ['expired', 'http://localhost:443/oauth/callback?code=ok&state=valid_state_1', 410],
      ['authorized', 'http://localhost:9999/oauth/callback?code=ok&state=valid_state_1', 404]
    ]) {
      state.mode = mode;
      resetSeen();
      const body = JSON.stringify({ link });
      const r = await rawRequest(gwPort, '/account/callback', {
        method: 'POST',
        headers: { ...authHeaders, 'content-length': String(Buffer.byteLength(body)) },
        body
      });
      assert.equal(r.status, 502);
      const j = JSON.parse(r.text);
      assert.equal(j.ok, false);
      assert.equal(j.status, expectedUpstreamStatus);
      assert.equal(j.errorCode, 'ACCOUNT_CALLBACK_REJECTED');
    }
  });

  await test('上游换取 Token 超时时返回 502 ACCOUNT_CALLBACK_FORWARD_FAILED', async () => {
    fastTimeoutApp = createApp({
      capabilities: computeCapabilities({ DSH_VARIANT: 'full' }),
      services: createStubServices(),
      env: { ...process.env, DSH_PORT: String(dshPort), PROXY_PORT: '0' },
      persisted: {},
      configState: { locked: false, reason: null, files: [] }
    });
    fastTimeoutApp.runtimeConfig.accountCallbackTimeoutMs = 60;
    fastTimeoutPort = await listenServer(fastTimeoutApp.server);

    state.attemptOrigin = 'http://localhost:443';
    state.mode = 'slow';
    resetSeen();
    const body = JSON.stringify({ link: 'http://localhost:443/oauth/callback?code=ok&state=valid_state_1' });
    const r = await rawRequest(fastTimeoutPort, '/account/callback', {
      method: 'POST',
      headers: { ...authHeaders, 'content-length': String(Buffer.byteLength(body)) },
      body
    });
    assert.equal(r.status, 502);
    const j = JSON.parse(r.text);
    assert.equal(j.ok, false);
    assert.equal(j.errorCode, 'ACCOUNT_CALLBACK_FORWARD_FAILED');
  });

  console.log('\n=== 3. GET /oauth/callback 默认手动模式与可选免鉴权直通开关端到端验证 ===');

  await test('默认关闭免鉴权直通（oauthCallbackPublic=false）：未登录请求拦截为 401/302 且不触达上游，已登录同会话正常转发', async () => {
    const { buildRuntimeConfig } = require(path.join(root, 'gateway/src/config/runtime-config.js'));
    assert.equal(buildRuntimeConfig({}, {}).oauthCallbackPublic, false, '默认必须关闭免鉴权直通');
    assert.equal(buildRuntimeConfig({ oauthCallbackPublic: true }, {}).oauthCallbackPublic, true, '持久化开启生效');
    assert.equal(
      buildRuntimeConfig({ oauthCallbackPublic: true }, { OAUTH_CALLBACK_PUBLIC: '0' }).oauthCallbackPublic,
      false,
      '环境变量 OAUTH_CALLBACK_PUBLIC=0 优先关闭'
    );
    assert.equal(
      buildRuntimeConfig({ oauthCallbackPublic: false }, { OAUTH_CALLBACK_PUBLIC: '1' }).oauthCallbackPublic,
      true,
      '环境变量 OAUTH_CALLBACK_PUBLIC=1 优先开启'
    );

    assert.equal(app.runtimeConfig.oauthCallbackPublic, false);
    state.mode = 'authorized';
    state.attemptOrigin = `http://localhost:${gwPort}`;
    resetSeen();

    // 1) 未鉴权 API/探测请求直接 401，绝不触达上游 DSH
    const rUnauth = await rawRequest(gwPort, '/oauth/callback?code=ok&state=valid_state_1', {
      headers: { host: `localhost:${gwPort}` }
    });
    assert.equal(rUnauth.status, 401);
    assert.equal(state.seenHosts.length, 0, '默认关闭时未鉴权请求不得转发至上游 DSH');

    // 2) 未鉴权浏览器 HTML 导航重定向至 /login（保留原始 callback 地址）
    const rHtml = await rawRequest(gwPort, '/oauth/callback?code=ok&state=valid_state_1', {
      headers: { host: `localhost:${gwPort}`, accept: 'text/html' }
    });
    assert.equal(rHtml.status, 302);
    assert.ok(String(rHtml.headers.location || '').startsWith('/login?redirect='), 'HTML 导航应重定向到 /login');
    assert.equal(state.seenHosts.length, 0);

    // 3) 已持有网关鉴权的同浏览器请求仍正常对齐 loopback Host 完成回调
    const rAuthed = await rawRequest(gwPort, '/oauth/callback?code=ok&state=valid_state_1', {
      headers: {
        host: `localhost:${gwPort}`,
        authorization: 'Bearer OAuth-Test-Strong-Token#2026'
      }
    });
    assert.equal(rAuthed.status, 302);
    assert.equal(state.lastSeenHost, `localhost:${gwPort}`);

    // 4) /admin/api/status 暴露 oauthCallbackPublic / trustProxy / publicHost 当前状态
    const rStatus = await rawRequest(gwPort, '/admin/api/status', {
      headers: { authorization: 'Bearer OAuth-Test-Strong-Token#2026' }
    });
    assert.equal(rStatus.status, 200);
    const statusJson = JSON.parse(rStatus.text);
    assert.equal(statusJson.oauthCallbackPublic, false);
    assert.equal(statusJson.trustProxy, false);
    assert.equal(statusJson.publicHost, '');
  });

  // 开启 oauthCallbackPublic 后验证免鉴权直通与参数边界守卫
  app.runtimeConfig.oauthCallbackPublic = true;

  await test('显式开启 oauthCallbackPublic=true 后：合法单值 code+state 的 GET 请求免鉴权直通且不挂载特权 Cookie，缺失/重复参数与非 GET 仍拦截 401', async () => {
    state.mode = 'authorized';

    for (const hostHeader of [`localhost:${gwPort}`, `127.0.0.1:${gwPort}`, `[::1]:${gwPort}`, 'localhost:9090']) {
      resetSeen();
      state.attemptOrigin = `http://${hostHeader}`;
      const r = await rawRequest(gwPort, '/oauth/callback?code=ok&state=valid_state_1', {
        headers: { host: hostHeader }
      });
      assert.equal(r.status, 302, `expected 302 for Host: ${hostHeader}, got ${r.status}`);
      assert.equal(r.headers.location, 'https://platform.deepseek.com/dsh/authorized?login_source=web');
      assert.equal(state.lastSeenHost, hostHeader);
      assert.ok(!state.lastSeenCookie.includes('dsh_session=upstream_ok'), '免鉴权直通路径不得自动注入上游特权 Cookie');
    }

    // 缺失 code/state、重复参数、HEAD 与 POST 均在网关层直接拦截 401（不触达上游）
    resetSeen();
    for (const [method, urlPath] of [
      ['GET', '/oauth/callback'],
      ['GET', '/oauth/callback?code=ok'],
      ['GET', '/oauth/callback?state=valid_state_1'],
      ['GET', '/oauth/callback?code=a&code=b&state=valid_state_1'],
      ['HEAD', '/oauth/callback?code=ok&state=valid_state_1'],
      ['POST', '/oauth/callback?code=ok&state=valid_state_1']
    ]) {
      const rBad = await rawRequest(gwPort, urlPath, { method });
      assert.equal(rBad.status, 401, `expected 401 for ${method} ${urlPath}, got ${rBad.status}`);
    }
    assert.equal(state.seenHosts.length, 0, '非法参数或非 GET 方法不得触达上游 DSH');
  });

  await test('远端地址栏手动改 IP 或 HTTPS 反代直连 GET /oauth/callback 自动归一为 localhost:<port>', async () => {
    state.mode = 'authorized';
    resetSeen();
    state.attemptOrigin = `http://localhost:${gwPort}`;
    const rLan = await rawRequest(gwPort, `/oauth/callback?code=ok&state=valid_state_1`, {
      headers: { host: `192.0.2.10:${gwPort}` }
    });
    assert.equal(rLan.status, 302);
    assert.equal(state.lastSeenHost, `localhost:${gwPort}`);

    resetSeen();
    state.attemptOrigin = 'http://localhost:443';
    const trustBoundary = require(path.join(root, 'gateway/src/auth/trust-boundary.js'));
    app.runtimeConfig.trustProxy = true;
    trustBoundary.setTrustProxy(true);
    const rTls = await rawRequest(gwPort, '/oauth/callback?code=ok&state=valid_state_1', {
      headers: { host: 'dsh.example.com', 'x-forwarded-proto': 'https' }
    });
    app.runtimeConfig.trustProxy = false;
    trustBoundary.setTrustProxy(false);
    assert.equal(rTls.status, 302);
    assert.equal(state.lastSeenHost, 'localhost:443');
  });

  await test('GET /oauth/callback 返回失败 HTML 页时不注入垫片（保留 <!doctype html> 与 CSP），而 GET / 仍正常注入', async () => {
    state.mode = 'exchange_failed_web';
    state.attemptOrigin = `http://localhost:${gwPort}`;
    resetSeen();
    const rCb = await rawRequest(gwPort, '/oauth/callback?code=bad&state=valid_state_1', {
      headers: { host: `localhost:${gwPort}`, accept: 'text/html' }
    });
    assert.equal(rCb.status, 200);
    assert.equal(rCb.text, FAILED_HTML);
    assert.ok(!rCb.text.includes('__DSH_TRANSPORT__'));

    resetSeen();
    const rHome = await rawRequest(gwPort, '/', {
      headers: {
        host: `localhost:${gwPort}`,
        authorization: 'Bearer OAuth-Test-Strong-Token#2026',
        accept: 'text/html'
      }
    });
    assert.equal(rHome.status, 200);
    assert.ok(rHome.text.includes('__DSH_TRANSPORT__'));
    assert.equal(state.lastSeenHost, `127.0.0.1:${dshPort}`);
    assert.ok(state.lastSeenCookie.includes('dsh_session=upstream_ok'));
  });

  console.log('\n=== 4. 前端 8 语言错误码与容器助手插件流解包校验 ===');

  await test('前端 8 语言词典均收录 ACCOUNT_CALLBACK_REJECTED / INVALID / FORWARD_FAILED', async () => {
    for (const lang of ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt']) {
      const mod = await import(pathToFileURL(path.join(root, 'gateway/public/ui/i18n', lang, 'index.js')).href);
      const dict = mod.default || mod;
      for (const key of ['ACCOUNT_CALLBACK_INVALID', 'ACCOUNT_CALLBACK_FORWARD_FAILED', 'ACCOUNT_CALLBACK_REJECTED']) {
        assert.ok(
          dict.errors && typeof dict.errors[key] === 'string' && dict.errors[key].trim().length > 0,
          `${lang} missing errors.${key}`
        );
      }
    }
  });

  await test('dsh-container-helper 源码兼容 0.2.3+ RemoteStreamItem ({ value: { type, state }, accept }) 解包与 40s 超时', () => {
    const helperSrc = fs.readFileSync(path.join(root, 'plugins/dsh-container-helper/client.js'), 'utf8');
    assert.ok(helperSrc.includes("'value' in rawItem") && !helperSrc.includes('rawItem.ok === true'), 'must unwrap RemoteStreamItem.value without requiring .ok');
    assert.ok(helperSrc.includes('rawItem.accept()'), 'must acknowledge RemoteStreamItem frames via accept()');
    assert.ok(helperSrc.includes('unwrapped.state'), 'must unwrap AccountUpdate.state');
    assert.ok(helperSrc.includes("state.status === 'signed-out'"), 'must reset signedIn on signed-out event');
    assert.ok(helperSrc.includes('AbortSignal.timeout(40000)'), 'submitCallbackLink must guard against hanging fetch');
  });
} finally {
  await closeServer(fastTimeoutApp && fastTimeoutApp.server);
  await closeServer(app && app.server);
  await closeServer(mockDsh);
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

console.log(`\n===== 汇总: 通过 ${pass} / 失败 ${fail} =====`);
process.exit(fail === 0 ? 0 : 1);
