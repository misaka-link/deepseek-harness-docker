#!/usr/bin/env node
/**
 * cdn-waf-adaptations.test.mjs — Comprehensive unit & real HTTP/WS E2E tests for
 * Wave 1 reverse-proxy / CDN / WAF adaptations and switches:
 *   1) SSE Heartbeat (gateway/src/http/sse.js)
 *   2) DSH Proxy Streaming & Dynamic API Anti-Cache (gateway/src/proxy/dsh-proxy.js)
 *   3) Snapshot Download Security Headers (gateway/src/routes/admin/snapshots.js)
 *   4) /healthz Public Minimal Switch (gateway/src/routes/health.js)
 *   5) HTTP Keep-Alive Timeouts (gateway/src/bootstrap.js & runtime-config.js)
 *   6) Cookie SameSite Switch (gateway/src/auth/session.js & runtime-config.js)
 *   7) Extended & Custom CLIENT_IP_HEADER (gateway/src/auth/trust-boundary.js)
 *   8) WebSocket wsTrustForwardedHost Switch (gateway/src/auth/ws-origin.js & ws-upgrade.js)
 *   9) Origin Verify Secret Gate + Anti-Lockout + Hot-Apply + 60s Rollback + Env Overrides
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import util from 'node:util';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cdn-waf-'));
const dshDir = path.join(tmpRoot, '.dsh');
fs.mkdirSync(dshDir, { recursive: true });

process.env.DSH_SKIP_PM_CONFIG_SYNC = '1';
process.env.DSH_HOME = tmpRoot;
process.env.DSH_DIR = dshDir;
process.env.GATEWAY_CONFIG_FILE = path.join(dshDir, 'gateway.config.json');
process.env.SESSION_SECRET_FILE = path.join(dshDir, '.session_secret');
process.env.SESSION_SECRET = 'cdn-waf-unit-test-secret-0123456789abcdef';
process.env.AUTH_TOKEN = 'CdnWaf-Strong-Token#2026';
process.env.DSH_IP_ACL_CONFIRM_TIMEOUT_MS = '250';

for (const k of [
  'TRUST_PROXY',
  'TRUSTED_PROXIES',
  'CLIENT_IP_HEADER',
  'IP_ACL_MODE',
  'IP_ALLOWLIST',
  'IP_DENYLIST',
  'IP_ALLOWLIST_EMERGENCY',
  'HEALTHZ_PUBLIC_MINIMAL',
  'COOKIE_SAMESITE',
  'WS_TRUST_FORWARDED_HOST',
  'HTTP_KEEP_ALIVE_TIMEOUT_MS',
  'ORIGIN_VERIFY_ENABLED',
  'ORIGIN_VERIFY_HEADER',
  'ORIGIN_VERIFY_SECRET',
  'OAUTH_CALLBACK_PUBLIC',
  'MCP_OAUTH_CALLBACK_PUBLIC'
]) {
  delete process.env[k];
}

const { openSse } = require(path.join(ROOT, 'gateway/src/http/sse.js'));
const trustBoundary = require(path.join(ROOT, 'gateway/src/auth/trust-boundary.js'));
const wsOrigin = require(path.join(ROOT, 'gateway/src/auth/ws-origin.js'));
const ipAcl = require(path.join(ROOT, 'gateway/src/auth/ip-acl.js'));
const originVerify = require(path.join(ROOT, 'gateway/src/auth/origin-verify.js'));
const session = require(path.join(ROOT, 'gateway/src/auth/session.js'));
const rateLimit = require(path.join(ROOT, 'gateway/src/auth/rate-limit.js'));
const internalToken = require(path.join(ROOT, 'gateway/src/auth/internal-token.js'));
const gatewayConfig = require(path.join(ROOT, 'gateway/src/config/gateway-config.js'));
const { buildRuntimeConfig, resolveKeepAliveTimeoutMs } = require(path.join(ROOT, 'gateway/src/config/runtime-config.js'));
const { createApp } = require(path.join(ROOT, 'gateway/src/bootstrap.js'));
const { computeCapabilities } = require(path.join(ROOT, 'gateway/src/core/capabilities.js'));
const versionService = require(path.join(ROOT, 'gateway/src/dsh/version-service.js'));

let pass = 0;
let fail = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log('   ✔ ' + name);
    pass++;
  } catch (err) {
    console.log('   ❌ ' + name + '  → ' + (err && err.stack ? err.stack : String(err)));
    fail++;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fakeReq({ remote = '127.0.0.1', headers = {}, encrypted = false, url = '/' } = {}) {
  return { socket: { remoteAddress: remote, encrypted }, headers, url };
}

function createMockSseRes() {
  const res = new EventEmitter();
  res.headersSent = false;
  res.writableEnded = false;
  res.statusCode = null;
  res.headers = {};
  res.writes = [];
  res.writeHead = (status, headers = {}) => {
    res.statusCode = status;
    res.headers = { ...headers };
    res.headersSent = true;
  };
  res.write = (chunk) => {
    if (res.writableEnded) {
      throw new Error('write after end');
    }
    res.writes.push(String(chunk));
    return true;
  };
  res.end = (chunk) => {
    if (chunk !== undefined) res.writes.push(String(chunk));
    res.writableEnded = true;
    res.emit('finish');
  };
  return res;
}

function rawRequest(port, reqPath, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          headers: res.headers,
          buffer: buf,
          text: buf.toString('utf8')
        });
      });
    });
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

function rawWsHandshake(port, reqPath, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1', () => {
      const hostHeader = Object.keys(extraHeaders).some((k) => k.toLowerCase() === 'host')
        ? []
        : [`Host: 127.0.0.1:${port}`];
      const lines = [
        `GET ${reqPath} HTTP/1.1`,
        ...hostHeader,
        'Upgrade: websocket',
        'Connection: Upgrade',
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version: 13',
        ...Object.entries(extraHeaders).map(([k, v]) => `${k}: ${v}`),
        '',
        ''
      ];
      sock.write(lines.join('\r\n'));
    });

    let buf = '';
    const onData = (chunk) => {
      buf += chunk.toString('utf8');
      const idx = buf.indexOf('\r\n\r\n');
      if (idx !== -1) {
        sock.off('data', onData);
        const head = buf.slice(0, idx);
        const statusMatch = head.match(/^HTTP\/1\.1\s+(\d+)/);
        const status = statusMatch ? Number(statusMatch[1]) : 0;
        resolve({ status, head, socket: sock });
      }
    };
    sock.on('data', onData);
    sock.once('error', reject);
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
    if (typeof srv.closeAllConnections === 'function') {
      try { srv.closeAllConnections(); } catch {}
    }
  });
}

const sampleSnapshotPath = path.join(tmpRoot, 'test-snapshot-2026.tar.gz');
const sampleSnapshotBytes = zlib.gzipSync(Buffer.from('dsh-snapshot-binary-payload-0123456789'));
fs.writeFileSync(sampleSnapshotPath, sampleSnapshotBytes);

const staticJsPlain = 'console.log("hello static bundle");\n';
const staticJsGzip = zlib.gzipSync(Buffer.from(staticJsPlain));

function createStubServices(overrides = {}) {
  const base = {
    dshManager: {
      getStatus: () => ({ version: '0.4.0', running: true, ready: true, autoHealEnabled: true, autoHealMaxPerBoot: 5 }),
      getNpmRegistry: () => 'https://registry.npmmirror.com',
      setAutoHeal: () => {},
      ensureValidUpstreamCookie: async () => '',
      invalidateUpstreamCookie: () => {},
      boot: async () => ({ ok: true }),
      stop: async () => ({ ok: true })
    },
    desktopManager: {
      isEnabled: () => false,
      updateConfig: () => {},
      touchActivity: () => {},
      getStatus: () => ({ enabled: false, running: false, width: 1440, height: 900, enableCdp: false, cdpPort: 9222, idleTimeoutMinutes: 30 }),
      start: async () => ({ ok: true }),
      stop: async () => ({ ok: true })
    },
    versionService,
    backupService: {
      listBackups: () => ({ ok: true, snapshots: [] }),
      isBusy: () => false,
      getBackupPath: (file) => (file === 'test-snapshot-2026.tar.gz' ? sampleSnapshotPath : null)
    },
    pluginManager: { listPlugins: () => ({ ok: true, plugins: [] }) },
    DshCoreWatchdog: null,
    ToolCacheHealer: null
  };
  return {
    ...base,
    dshManager: { ...base.dshManager, ...(overrides.dshManager || {}) },
    desktopManager: { ...base.desktopManager, ...(overrides.desktopManager || {}) },
    backupService: { ...base.backupService, ...(overrides.backupService || {}) },
    pluginManager: { ...base.pluginManager, ...(overrides.pluginManager || {}) }
  };
}

// Mock upstream server supporting SSE, dynamic API, Set-Cookie, compressed static JS, HTML, OAuth callback, and WS 101 upgrade
const mockUpstream = http.createServer((req, res) => {
  const pathname = (req.url || '/').split('?')[0];
  if (pathname === '/events/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'public, max-age=60'
    });
    res.write('data: {"ok":true}\n\n');
    res.end();
    return;
  }
  if (pathname === '/cached-page.html') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    });
    res.end('<!doctype html><html><head><title>App</title></head><body>cached-html</body></html>');
    return;
  }
  if (pathname === '/novnc-1.6.0/vnc.html') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    });
    res.end('<!doctype html><html><head><title>noVNC</title></head><body>vnc-html</body></html>');
    return;
  }
  if (pathname === '/oauth/callback') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8'
    });
    res.end('<!doctype html><html><body>oauth-callback-ok</body></html>');
    return;
  }
  if (pathname === '/api/some-endpoint') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ dynamic: true }));
    return;
  }
  if (pathname === '/api/cached-endpoint') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, max-age=15'
    });
    res.end(JSON.stringify({ explicit: true }));
    return;
  }
  if (pathname === '/session/init') {
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Set-Cookie': 'upstream_sid=abc123; Path=/; HttpOnly'
    });
    res.end('cookie-set');
    return;
  }
  if (pathname === '/assets/app.js') {
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Content-Encoding': 'gzip',
      'Cache-Control': 'public, max-age=31536000, immutable'
    });
    res.end(staticJsGzip);
    return;
  }
  if (pathname === '/assets/plain.js') {
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8'
    });
    res.end(staticJsPlain);
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('ok');
});

const upstreamSockets = new Set();
mockUpstream.on('upgrade', (req, socket) => {
  upstreamSockets.add(socket);
  socket.on('close', () => upstreamSockets.delete(socket));
  socket.on('end', () => socket.destroy());
  socket.on('error', () => {});
  socket.resume();
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n\r\n'
  );
});

const activeApps = [];
async function spawnGateway({
  env = {},
  persisted = {},
  variant = 'mini',
  backupService = null,
  desktopManager = null,
  dshManager = null,
  pluginManager = null,
  scheduleRestart = undefined
} = {}) {
  const app = createApp({
    capabilities: computeCapabilities({ DSH_VARIANT: variant }),
    services: createStubServices({ backupService, desktopManager, dshManager, pluginManager }),
    env: { ...process.env, DSH_PORT: String(upstreamPort), PROXY_PORT: '0', ...env },
    persisted,
    configState: { locked: false, reason: null, files: [] },
    scheduleRestart
  });
  const port = await listenServer(app.server);
  activeApps.push(app);
  return { app, port };
}

async function stopGateway(app) {
  if (!app) return;
  const idx = activeApps.indexOf(app);
  if (idx !== -1) activeApps.splice(idx, 1);
  if (app.ipAclManager) app.ipAclManager.dispose();
  await closeServer(app.server);
}

let upstreamPort = 0;

try {
  upstreamPort = await listenServer(mockUpstream);

  // =========================================================================
  console.log('\n=== 1. SSE Heartbeat (gateway/src/http/sse.js) ===');
  // =========================================================================

  await test('openSse 按配置 heartbeatMs 周期发送 : keep-alive 帧，且 end() 后彻底停止无泄漏', async () => {
    const res = createMockSseRes();
    const sse = openSse(res, fakeReq(), { heartbeatMs: 40 });

    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['X-Accel-Buffering'], 'no');
    assert.equal(res.headers['Cache-Control'], 'no-cache, no-transform');
    assert.equal(res.listenerCount('close'), 1);
    assert.equal(res.listenerCount('finish'), 1);

    await sleep(145);
    const keepAlives = res.writes.filter((w) => w === ': keep-alive\n\n');
    assert.ok(keepAlives.length >= 2, `expected >=2 keep-alive frames, got ${keepAlives.length}`);

    sse.end();
    assert.equal(res.writableEnded, true);
    assert.equal(res.listenerCount('close'), 0);
    assert.equal(res.listenerCount('finish'), 0);

    const countAtEnd = res.writes.length;
    await sleep(120);
    assert.equal(res.writes.length, countAtEnd, 'no writes should occur after end()');
  });

  await test('openSse 在 res 触发 close 事件后立即停止心跳定时器且移除监听器', async () => {
    const res = createMockSseRes();
    openSse(res, fakeReq(), { heartbeatMs: 40 });

    await sleep(95);
    assert.ok(res.writes.includes(': keep-alive\n\n'));

    res.emit('close');
    assert.equal(res.listenerCount('close'), 0);
    assert.equal(res.listenerCount('finish'), 0);

    const countAtClose = res.writes.length;
    await sleep(120);
    assert.equal(res.writes.length, countAtClose, 'no writes should occur after res close');
  });

  await test('heartbeatMs: 0 或 false 完全禁用心跳定时器', async () => {
    for (const opt of [{ heartbeatMs: 0 }, { heartbeatMs: false }]) {
      const res = createMockSseRes();
      const sse = openSse(res, fakeReq(), opt);
      assert.equal(res.listenerCount('close'), 0);
      assert.equal(res.listenerCount('finish'), 0);
      await sleep(110);
      assert.equal(res.writes.length, 0);
      sse.end();
    }
  });

  // =========================================================================
  console.log('\n=== 2. DSH Proxy Streaming & Dynamic API Anti-Cache ===');
  // =========================================================================

  {
    const { app, port } = await spawnGateway({ env: { TRUST_PROXY: '1' } });
    const authHdr = { authorization: `Bearer ${process.env.AUTH_TOKEN}` };

    await test('上游 text/event-stream 强制下发 x-accel-buffering: no 与 cache-control: no-cache, no-transform', async () => {
      const r = await rawRequest(port, '/events/stream', { headers: authHdr });
      assert.equal(r.status, 200);
      assert.equal(r.headers['x-accel-buffering'], 'no');
      assert.equal(r.headers['cache-control'], 'no-cache, no-transform');
      assert.ok(r.text.includes('data: {"ok":true}'));
    });

    await test('上游 /api/* 无 cache-control 时自动注入 cache-control: private, no-store；已有则保留原值', async () => {
      const r1 = await rawRequest(port, '/api/some-endpoint', { headers: authHdr });
      assert.equal(r1.status, 200);
      assert.equal(r1.headers['cache-control'], 'private, no-store');
      assert.deepEqual(JSON.parse(r1.text), { dynamic: true });

      const r2 = await rawRequest(port, '/api/cached-endpoint', { headers: authHdr });
      assert.equal(r2.status, 200);
      assert.equal(r2.headers['cache-control'], 'private, max-age=15');
    });

    await test('上游带 set-cookie 且无 cache-control 的响应自动注入 cache-control: private, no-store', async () => {
      const r = await rawRequest(port, '/session/init', { headers: authHdr });
      assert.equal(r.status, 200);
      assert.ok(Array.isArray(r.headers['set-cookie']) && r.headers['set-cookie'][0].includes('upstream_sid=abc123'));
      assert.equal(r.headers['cache-control'], 'private, no-store');
    });

    await test('上游压缩静态 JS 保留原 cache-control、content-encoding 与原始压缩字节不变；普通静态路径不误加 anti-cache', async () => {
      const rGzip = await rawRequest(port, '/assets/app.js', {
        headers: { ...authHdr, 'accept-encoding': 'gzip' }
      });
      assert.equal(rGzip.status, 200);
      assert.equal(rGzip.headers['cache-control'], 'public, max-age=31536000, immutable');
      assert.equal(rGzip.headers['content-encoding'], 'gzip');
      assert.equal(Buffer.compare(rGzip.buffer, staticJsGzip), 0, 'compressed JS bytes must pass through untouched');

      const rPlain = await rawRequest(port, '/assets/plain.js', { headers: authHdr });
      assert.equal(rPlain.status, 200);
      assert.equal(rPlain.headers['cache-control'], undefined);
      assert.equal(rPlain.text, staticJsPlain);
    });

    // =========================================================================
    console.log('\n=== 3. Snapshot Download Security Headers ===');
    // =========================================================================

    await test('GET /admin/api/snapshots/download 返回 Content-Length 与防缓存/防嗅探安全头', async () => {
      const r = await rawRequest(port, '/admin/api/snapshots/download?file=test-snapshot-2026.tar.gz', {
        headers: authHdr
      });
      assert.equal(r.status, 200);
      assert.equal(r.headers['content-type'], 'application/gzip');
      assert.equal(r.headers['content-length'], String(sampleSnapshotBytes.length));
      assert.equal(r.headers['cache-control'], 'private, no-store, no-cache, must-revalidate');
      assert.equal(r.headers['pragma'], 'no-cache');
      assert.equal(r.headers['x-content-type-options'], 'nosniff');
      assert.ok(String(r.headers['content-disposition'] || '').includes('test-snapshot-2026.tar.gz'));
      assert.equal(Buffer.compare(r.buffer, sampleSnapshotBytes), 0);
    });

    await stopGateway(app);
  }

  // =========================================================================
  console.log('\n=== 4. /healthz Public Minimal Switch ===');
  // =========================================================================

  await test('默认 healthzPublicMinimal=false 时，未认证远程代理请求返回完整 payload', async () => {
    const { app, port } = await spawnGateway({ env: { TRUST_PROXY: '1' } });
    try {
      const r = await rawRequest(port, '/healthz', {
        headers: { 'x-forwarded-for': '203.0.113.5' }
      });
      assert.equal(r.status, 200);
      const data = JSON.parse(r.text);
      assert.equal(data.ok, true);
      assert.equal(data.adminPath, '/admin');
      assert.ok(typeof data.projectVersion === 'string' && data.projectVersion.length > 0);
      assert.ok(data.configSource && typeof data.configSource === 'object');
    } finally {
      await stopGateway(app);
    }
  });

  await test('开启 healthzPublicMinimal=true 时：直连回环与已认证代理返回完整 payload，未认证远程代理仅返回 { ok: true }', async () => {
    const { app, port } = await spawnGateway({
      env: { TRUST_PROXY: '1', HEALTHZ_PUBLIC_MINIMAL: '1' }
    });
    try {
      // 1) Direct loopback (no proxy headers) -> FULL payload
      const rLoopback = await rawRequest(port, '/healthz');
      assert.equal(rLoopback.status, 200);
      const dLoop = JSON.parse(rLoopback.text);
      assert.equal(dLoop.ok, true);
      assert.equal(dLoop.adminPath, '/admin');
      assert.ok(dLoop.projectVersion);
      assert.ok(dLoop.configSource);

      // 2) Proxied unauthenticated -> ONLY { ok: true }
      const rAnon = await rawRequest(port, '/healthz', {
        headers: { 'x-forwarded-for': '203.0.113.5' }
      });
      assert.equal(rAnon.status, 200);
      const dAnon = JSON.parse(rAnon.text);
      assert.deepEqual(dAnon, { ok: true });
      assert.equal('adminPath' in dAnon, false);
      assert.equal('vncPath' in dAnon, false);
      assert.equal('projectVersion' in dAnon, false);
      assert.equal('configSource' in dAnon, false);

      // 3) Proxied authenticated with Bearer token -> FULL payload
      const rBearer = await rawRequest(port, '/healthz', {
        headers: {
          'x-forwarded-for': '203.0.113.5',
          authorization: `Bearer ${process.env.AUTH_TOKEN}`
        }
      });
      assert.equal(rBearer.status, 200);
      const dBearer = JSON.parse(rBearer.text);
      assert.equal(dBearer.ok, true);
      assert.equal(dBearer.adminPath, '/admin');
      assert.ok(dBearer.projectVersion);

      // 4) Proxied authenticated with valid session cookie -> FULL payload
      const cookieVal = session.signSession();
      const rCookie = await rawRequest(port, '/healthz', {
        headers: {
          'x-forwarded-for': '203.0.113.5',
          cookie: `${session.COOKIE_NAME}=${encodeURIComponent(cookieVal)}`
        }
      });
      assert.equal(rCookie.status, 200);
      const dCookie = JSON.parse(rCookie.text);
      assert.equal(dCookie.ok, true);
      assert.equal(dCookie.adminPath, '/admin');
      assert.ok(dCookie.configSource);
    } finally {
      await stopGateway(app);
    }
  });

  // =========================================================================
  console.log('\n=== 5. HTTP Keep-Alive Timeouts ===');
  // =========================================================================

  await test('默认 keepAliveTimeout=65000 / headersTimeout=70000；HTTP_KEEP_ALIVE_TIMEOUT_MS=80000 时为 80000 / 85000', async () => {
    assert.equal(resolveKeepAliveTimeoutMs({}), 65000);
    assert.equal(resolveKeepAliveTimeoutMs({ HTTP_KEEP_ALIVE_TIMEOUT_MS: '80000' }), 80000);
    assert.equal(resolveKeepAliveTimeoutMs({ HTTP_KEEP_ALIVE_TIMEOUT_MS: '100' }), 65000);
    assert.equal(resolveKeepAliveTimeoutMs({ HTTP_KEEP_ALIVE_TIMEOUT_MS: '999999' }), 65000);
    assert.equal(resolveKeepAliveTimeoutMs({ HTTP_KEEP_ALIVE_TIMEOUT_MS: 'invalid' }), 65000);

    const { app: appDefault } = await spawnGateway();
    try {
      assert.equal(appDefault.runtimeConfig.httpKeepAliveTimeoutMs, 65000);
      assert.equal(appDefault.server.keepAliveTimeout, 65000);
      assert.equal(appDefault.server.headersTimeout, 70000);
    } finally {
      await stopGateway(appDefault);
    }

    const { app: appCustom } = await spawnGateway({ env: { HTTP_KEEP_ALIVE_TIMEOUT_MS: '80000' } });
    try {
      assert.equal(appCustom.runtimeConfig.httpKeepAliveTimeoutMs, 80000);
      assert.equal(appCustom.server.keepAliveTimeout, 80000);
      assert.equal(appCustom.server.headersTimeout, 85000);
    } finally {
      await stopGateway(appCustom);
    }
  });

  // =========================================================================
  console.log('\n=== 6. Cookie SameSite Switch ===');
  // =========================================================================

  await test('默认 strict 在 setAuthCookie 与 clearAuthCookie 均输出 SameSite=Strict', () => {
    session.setCookieSameSite('strict');
    let setHdr = '';
    let clearHdr = '';
    session.setAuthCookie({ setHeader: (_k, v) => { setHdr = v; } }, fakeReq());
    session.clearAuthCookie({ setHeader: (_k, v) => { clearHdr = v; } });
    assert.ok(setHdr.includes('SameSite=Strict'), `expected SameSite=Strict in: ${setHdr}`);
    assert.ok(clearHdr.includes('SameSite=Strict'), `expected SameSite=Strict in: ${clearHdr}`);
  });

  await test('通过 COOKIE_SAMESITE=lax 与 POST /admin/api/security/apply 切换 SameSite=Lax 立即生效', async () => {
    rateLimit.clearRateLimitForTest();
    // 1) Via env COOKIE_SAMESITE=lax
    const { app: appEnv, port: portEnv } = await spawnGateway({ env: { COOKIE_SAMESITE: 'lax' } });
    try {
      assert.equal(appEnv.runtimeConfig.cookieSameSite, 'lax');
      assert.equal(appEnv.runtimeConfig.configSource.cookieSameSite, 'env');
      const verifyBody = JSON.stringify({ token: process.env.AUTH_TOKEN });
      const rLogin = await rawRequest(portEnv, '/__auth/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(verifyBody)) },
        body: verifyBody
      });
      assert.equal(rLogin.status, 200);
      const loginCookie = String((rLogin.headers['set-cookie'] || [])[0] || '');
      assert.ok(loginCookie.includes('SameSite=Lax'), `expected SameSite=Lax in login cookie: ${loginCookie}`);

      const rLogout = await rawRequest(portEnv, '/logout');
      const logoutCookie = String((rLogout.headers['set-cookie'] || [])[0] || '');
      assert.ok(logoutCookie.includes('SameSite=Lax'), `expected SameSite=Lax in logout cookie: ${logoutCookie}`);
    } finally {
      await stopGateway(appEnv);
    }

    // 2) Via POST /admin/api/security/apply hot-switch from default strict -> lax
    const { app: appHot, port: portHot } = await spawnGateway({ env: { TRUST_PROXY: '1' } });
    try {
      const verifyBody = JSON.stringify({ token: process.env.AUTH_TOKEN });
      const rBefore = await rawRequest(portHot, '/__auth/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(verifyBody)) },
        body: verifyBody
      });
      assert.ok(String((rBefore.headers['set-cookie'] || [])[0] || '').includes('SameSite=Strict'));

      const applyBody = JSON.stringify({ cookieSameSite: 'lax' });
      const rApply = await rawRequest(portHot, '/admin/api/security/apply', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${process.env.AUTH_TOKEN}`,
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(applyBody))
        },
        body: applyBody
      });
      assert.equal(rApply.status, 200);
      assert.equal(JSON.parse(rApply.text).cookieSameSite, 'lax');

      const rAfter = await rawRequest(portHot, '/__auth/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(verifyBody)) },
        body: verifyBody
      });
      assert.equal(rAfter.status, 200);
      const afterCookie = String((rAfter.headers['set-cookie'] || [])[0] || '');
      assert.ok(afterCookie.includes('SameSite=Lax'), `expected SameSite=Lax after hot-apply: ${afterCookie}`);

      const rLogoutAfter = await rawRequest(portHot, '/logout');
      const logoutCookieAfter = String((rLogoutAfter.headers['set-cookie'] || [])[0] || '');
      assert.ok(logoutCookieAfter.includes('SameSite=Lax'));
    } finally {
      await stopGateway(appHot);
      session.setCookieSameSite('strict');
    }
  });

  // =========================================================================
  console.log('\n=== 7. Extended & Custom CLIENT_IP_HEADER ===');
  // =========================================================================

  await test('ali-cdn-real-ip 与 eo-connecting-ip 对可信代理生效，对不可信对端与 trustProxy=false 忽略', () => {
    for (const headerName of ['ali-cdn-real-ip', 'eo-connecting-ip']) {
      const trustedCfg = trustBoundary.buildTrustConfig({ trustProxy: true, clientIpHeader: headerName });
      const ok = trustBoundary.inspectClientIp(
        fakeReq({ remote: '127.0.0.1', headers: { [headerName]: '198.51.100.25' } }),
        trustedCfg
      );
      assert.equal(ok.clientIp, '198.51.100.25');
      assert.equal(ok.source, headerName);
      assert.equal(ok.peerTrusted, true);

      const untrustedPeer = trustBoundary.inspectClientIp(
        fakeReq({ remote: '203.0.113.9', headers: { [headerName]: '198.51.100.25' } }),
        trustedCfg
      );
      assert.equal(untrustedPeer.clientIp, '203.0.113.9');
      assert.equal(untrustedPeer.source, 'socket');
      assert.equal(untrustedPeer.warning, 'forwarded_headers_ignored_untrusted_peer');

      const offCfg = trustBoundary.buildTrustConfig({ trustProxy: false, clientIpHeader: headerName });
      const offDiag = trustBoundary.inspectClientIp(
        fakeReq({ remote: '127.0.0.1', headers: { [headerName]: '198.51.100.25' } }),
        offCfg
      );
      assert.equal(offDiag.clientIp, '127.0.0.1');
      assert.equal(offDiag.source, 'socket');
      assert.equal(offDiag.warning, 'forwarded_headers_ignored_trust_proxy_off');
    }
  });

  await test('自定义 Header（x-waf-real-ip、cloudfront-viewer-address 带端口 IPv4/IPv6）正常提取，拒绝逗号注入与危险/非法头名', () => {
    // Custom header x-waf-real-ip
    const wafCfg = trustBoundary.buildTrustConfig({ trustProxy: true, clientIpHeader: 'x-waf-real-ip' });
    const wafOk = trustBoundary.inspectClientIp(
      fakeReq({ remote: '127.0.0.1', headers: { 'x-waf-real-ip': '198.51.100.66' } }),
      wafCfg
    );
    assert.equal(wafOk.clientIp, '198.51.100.66');
    assert.equal(wafOk.source, 'x-waf-real-ip');

    // CloudFront Viewer Address with ip:port and [ipv6]:port
    const cfViewerCfg = trustBoundary.buildTrustConfig({ trustProxy: true, clientIpHeader: 'cloudfront-viewer-address' });
    const v4Port = trustBoundary.inspectClientIp(
      fakeReq({ remote: '127.0.0.1', headers: { 'cloudfront-viewer-address': '198.51.100.10:44321' } }),
      cfViewerCfg
    );
    assert.equal(v4Port.clientIp, '198.51.100.10');
    assert.equal(v4Port.source, 'cloudfront-viewer-address');

    const v6Port = trustBoundary.inspectClientIp(
      fakeReq({ remote: '127.0.0.1', headers: { 'cloudfront-viewer-address': '[2001:db8::9]:51234' } }),
      cfViewerCfg
    );
    assert.equal(v6Port.clientIp, '2001:db8::9');
    assert.equal(v6Port.source, 'cloudfront-viewer-address');

    // Comma-injected multi-value rejected
    const commaInject = trustBoundary.inspectClientIp(
      fakeReq({ remote: '127.0.0.1', headers: { 'x-waf-real-ip': '198.51.100.10, 203.0.113.1' } }),
      wafCfg
    );
    assert.equal(commaInject.clientIp, '127.0.0.1');
    assert.equal(commaInject.source, 'socket');
    assert.equal(commaInject.warning, 'malformed_client_ip_header');

    // Forbidden and syntactically invalid header names rejected
    for (const forbidden of [
      'host',
      'cookie',
      'authorization',
      'x-dsh-auth-token',
      'bad header',
      '123-starts-with-digit',
      'x',
      'x_underscore',
      ''
    ]) {
      assert.equal(trustBoundary.isValidClientIpHeaderName(forbidden), false, `should reject header: ${forbidden}`);
      assert.equal(trustBoundary.normalizeClientIpHeader(forbidden), 'x-forwarded-for');
    }
    assert.equal(trustBoundary.isValidClientIpHeaderName('x-waf-real-ip'), true);
    assert.equal(trustBoundary.isValidClientIpHeaderName('cloudfront-viewer-address'), true);
  });

  await test('auto 模式按严格优先级选取: cf-connecting-ip > true-client-ip > eo-connecting-ip > ali-cdn-real-ip > x-real-ip > x-forwarded-for', () => {
    const autoCfg = trustBoundary.buildTrustConfig({ trustProxy: true, clientIpHeader: 'auto' });
    const allHeaders = {
      'cf-connecting-ip': '198.51.100.1',
      'true-client-ip': '198.51.100.2',
      'eo-connecting-ip': '198.51.100.3',
      'ali-cdn-real-ip': '198.51.100.4',
      'x-real-ip': '198.51.100.5',
      'x-forwarded-for': '198.51.100.6'
    };

    const ladder = [
      ['cf-connecting-ip', '198.51.100.1'],
      ['true-client-ip', '198.51.100.2'],
      ['eo-connecting-ip', '198.51.100.3'],
      ['ali-cdn-real-ip', '198.51.100.4'],
      ['x-real-ip', '198.51.100.5'],
      ['x-forwarded-for', '198.51.100.6']
    ];

    const currentHeaders = { ...allHeaders };
    for (const [expectedSource, expectedIp] of ladder) {
      const diag = trustBoundary.inspectClientIp(
        fakeReq({ remote: '127.0.0.1', headers: { ...currentHeaders } }),
        autoCfg
      );
      assert.equal(diag.source, expectedSource);
      assert.equal(diag.clientIp, expectedIp);
      delete currentHeaders[expectedSource];
    }
  });

  await test('inspectClientIp 暴露 requestHost 与 headersPresent.xForwardedHost 等诊断字段', () => {
    const cfg = trustBoundary.buildTrustConfig({ trustProxy: true, clientIpHeader: 'auto' });
    const diag = trustBoundary.inspectClientIp(
      fakeReq({
        remote: '127.0.0.1',
        headers: {
          host: '127.0.0.1:3080',
          'x-forwarded-host': 'cdn.example.com',
          'ali-cdn-real-ip': '198.51.100.30',
          'eo-connecting-ip': '198.51.100.31'
        }
      }),
      cfg
    );
    assert.equal(diag.requestHost, '127.0.0.1:3080');
    assert.equal(diag.headersPresent.xForwardedHost, 'cdn.example.com');
    assert.equal(diag.headersPresent.aliCdnRealIp, '198.51.100.30');
    assert.equal(diag.headersPresent.eoConnectingIp, '198.51.100.31');
  });

  // =========================================================================
  console.log('\n=== 8. WebSocket wsTrustForwardedHost Switch ===');
  // =========================================================================

  await test('wsOrigin 单元测试：默认拒绝 XFH、开启后仅对可信代理放行、不可信对端/trustProxy=false/畸形 XFH 均拒绝', () => {
    const trustedCfg = trustBoundary.buildTrustConfig({ trustProxy: true });
    const untrustedCfg = trustBoundary.buildTrustConfig({ trustProxy: false });

    const reqFromTrusted = fakeReq({
      remote: '127.0.0.1',
      headers: {
        host: '127.0.0.1:3080',
        origin: 'https://cdn.example.com',
        'x-forwarded-host': 'cdn.example.com'
      }
    });

    // Default (wsTrustForwardedHost: false) -> REJECT even from trusted peer
    assert.equal(wsOrigin.isAllowedWsOrigin(reqFromTrusted, [], { trustForwardedHost: false, trustConfig: trustedCfg }), false);

    // Enabled + trusted peer -> ALLOW
    assert.equal(wsOrigin.isAllowedWsOrigin(reqFromTrusted, [], { trustForwardedHost: true, trustConfig: trustedCfg }), true);

    // Enabled + UNTRUSTED peer -> REJECT (anti-spoofing!)
    const reqFromUntrusted = fakeReq({
      remote: '198.51.100.77',
      headers: {
        host: '127.0.0.1:3080',
        origin: 'https://cdn.example.com',
        'x-forwarded-host': 'cdn.example.com'
      }
    });
    assert.equal(wsOrigin.isAllowedWsOrigin(reqFromUntrusted, [], { trustForwardedHost: true, trustConfig: trustedCfg }), false);

    // Enabled + trustProxy=false -> REJECT
    assert.equal(wsOrigin.isAllowedWsOrigin(reqFromTrusted, [], { trustForwardedHost: true, trustConfig: untrustedCfg }), false);

    // Malformed X-Forwarded-Host values -> REJECT
    for (const badXfh of ['evil.com@good.com', 'evil.com/path', 'evil.com?q=1', 'evil.com#frag', 'evil.com\\bad', 'evil .com']) {
      const reqBad = fakeReq({
        remote: '127.0.0.1',
        headers: {
          host: '127.0.0.1:3080',
          origin: 'https://evil.com',
          'x-forwarded-host': badXfh
        }
      });
      assert.equal(
        wsOrigin.isAllowedWsOrigin(reqBad, [], { trustForwardedHost: true, trustConfig: trustedCfg }),
        false,
        `malformed X-Forwarded-Host must be rejected: ${badXfh}`
      );
    }
  });

  await test('真实 WS 握手 E2E：wsTrustForwardedHost=false 拒绝(403)、true+trustProxy=true 放行(101)、trustProxy=false 拒绝(403)、畸形 XFH 拒绝(403)', async () => {
    const authHeaders = { Authorization: `Bearer ${process.env.AUTH_TOKEN}` };

    // 1) Default wsTrustForwardedHost=false (with trustProxy=true) -> 403
    const { app: appOff, port: portOff } = await spawnGateway({ env: { TRUST_PROXY: '1' } });
    try {
      const ws1 = await rawWsHandshake(portOff, '/ws', {
        ...authHeaders,
        Origin: 'https://cdn.example.com',
        'X-Forwarded-Host': 'cdn.example.com'
      });
      ws1.socket.destroy();
      assert.equal(ws1.status, 403);
    } finally {
      await stopGateway(appOff);
    }

    // 2) Enabled wsTrustForwardedHost=true + trustProxy=true -> 101 for valid XFH, 403 for malformed XFH
    const { app: appOn, port: portOn } = await spawnGateway({
      env: { TRUST_PROXY: '1', WS_TRUST_FORWARDED_HOST: '1' }
    });
    try {
      const wsOk = await rawWsHandshake(portOn, '/ws', {
        ...authHeaders,
        Origin: 'https://cdn.example.com',
        'X-Forwarded-Host': 'cdn.example.com'
      });
      wsOk.socket.destroy();
      assert.equal(wsOk.status, 101);

      const wsBad = await rawWsHandshake(portOn, '/ws', {
        ...authHeaders,
        Origin: 'https://good.com',
        'X-Forwarded-Host': 'evil.com@good.com'
      });
      wsBad.socket.destroy();
      assert.equal(wsBad.status, 403);

      const wsBadPath = await rawWsHandshake(portOn, '/ws', {
        ...authHeaders,
        Origin: 'https://evil.com',
        'X-Forwarded-Host': 'evil.com/path'
      });
      wsBadPath.socket.destroy();
      assert.equal(wsBadPath.status, 403);
    } finally {
      await stopGateway(appOn);
    }

    // 3) Enabled wsTrustForwardedHost=true + trustProxy=false -> 403
    const { app: appNoTrust, port: portNoTrust } = await spawnGateway({
      env: { TRUST_PROXY: '0', WS_TRUST_FORWARDED_HOST: '1' }
    });
    try {
      const wsNoTrust = await rawWsHandshake(portNoTrust, '/ws', {
        ...authHeaders,
        Origin: 'https://cdn.example.com',
        'X-Forwarded-Host': 'cdn.example.com'
      });
      wsNoTrust.socket.destroy();
      assert.equal(wsNoTrust.status, 403);
    } finally {
      await stopGateway(appNoTrust);
    }
  });

  // =========================================================================
  console.log('\n=== 9. Origin Verify Secret Gate + Anti-Lockout + Hot-Apply + Rollback + Env Overrides ===');
  // =========================================================================

  await test('Env 启用 Origin Verify：拦截缺失/错误密钥的代理 HTTP 与 WS，放行正确密钥，且直连回环 /healthz 与 /__internal/desktop/* 豁免', async () => {
    const SECRET = 'OriginSecret-SuperStrong#2026';
    const { app, port } = await spawnGateway({
      variant: 'full',
      env: {
        TRUST_PROXY: '1',
        ORIGIN_VERIFY_ENABLED: '1',
        ORIGIN_VERIFY_HEADER: 'x-cdn-origin-key',
        ORIGIN_VERIFY_SECRET: SECRET
      },
      persisted: {
        originVerify: { bypassLoopback: false }
      }
    });
    try {
      // Proxied HTTP without secret -> 403 ORIGIN_VERIFY_FAILED
      const rMissing = await rawRequest(port, '/healthz', {
        headers: { 'x-forwarded-for': '203.0.113.40' }
      });
      assert.equal(rMissing.status, 403);
      assert.equal(JSON.parse(rMissing.text).errorCode, 'ORIGIN_VERIFY_FAILED');

      // Proxied HTTP with wrong secret -> 403 ORIGIN_VERIFY_FAILED
      const rWrong = await rawRequest(port, '/healthz', {
        headers: {
          'x-forwarded-for': '203.0.113.40',
          'x-cdn-origin-key': 'wrong-secret-value'
        }
      });
      assert.equal(rWrong.status, 403);
      assert.equal(JSON.parse(rWrong.text).errorCode, 'ORIGIN_VERIFY_FAILED');

      // Proxied HTTP with matching secret -> 200
      const rMatch = await rawRequest(port, '/healthz', {
        headers: {
          'x-forwarded-for': '203.0.113.40',
          'x-cdn-origin-key': SECRET
        }
      });
      assert.equal(rMatch.status, 200);
      assert.equal(JSON.parse(rMatch.text).ok, true);

      // Proxied WS without secret -> 403
      const wsNoSecret = await rawWsHandshake(port, '/ws', {
        Authorization: `Bearer ${process.env.AUTH_TOKEN}`,
        'X-Forwarded-For': '203.0.113.40'
      });
      wsNoSecret.socket.destroy();
      assert.equal(wsNoSecret.status, 403);

      // Proxied WS with matching secret -> 101
      const wsWithSecret = await rawWsHandshake(port, '/ws', {
        Authorization: `Bearer ${process.env.AUTH_TOKEN}`,
        'X-Forwarded-For': '203.0.113.40',
        'X-CDN-Origin-Key': SECRET
      });
      wsWithSecret.socket.destroy();
      assert.equal(wsWithSecret.status, 101);

      // Even with bypassLoopback: false:
      //   - Direct loopback non-exempt route without secret -> 403 ORIGIN_VERIFY_FAILED
      const rDirectAdmin = await rawRequest(port, '/admin/api/status', {
        headers: { authorization: `Bearer ${process.env.AUTH_TOKEN}` }
      });
      assert.equal(rDirectAdmin.status, 403);
      assert.equal(JSON.parse(rDirectAdmin.text).errorCode, 'ORIGIN_VERIFY_FAILED');

      //   - Direct loopback /healthz without secret -> 200 (EXEMPT!)
      const rDirectHealth = await rawRequest(port, '/healthz');
      assert.equal(rDirectHealth.status, 200);

      //   - Direct loopback /__internal/desktop/status without origin secret -> 200 (EXEMPT!)
      const intTok = internalToken.getInternalToken();
      const rDirectInternal = await rawRequest(port, '/__internal/desktop/status', {
        headers: { 'x-dsh-internal-token': intTok }
      });
      assert.equal(rDirectInternal.status, 200);
      assert.equal(JSON.parse(rDirectInternal.text).vncPath, '/vnc/');
    } finally {
      await stopGateway(app);
    }

    // With bypassLoopback: true (default), all direct loopback requests bypass Origin Verify
    const { app: appBypass, port: portBypass } = await spawnGateway({
      env: {
        TRUST_PROXY: '1',
        ORIGIN_VERIFY_ENABLED: '1',
        ORIGIN_VERIFY_SECRET: SECRET
      }
    });
    try {
      const rLoopStatus = await rawRequest(portBypass, '/admin/api/status', {
        headers: { authorization: `Bearer ${process.env.AUTH_TOKEN}` }
      });
      assert.equal(rLoopStatus.status, 200);
      const wsLoop = await rawWsHandshake(portBypass, '/ws', {
        Authorization: `Bearer ${process.env.AUTH_TOKEN}`
      });
      wsLoop.socket.destroy();
      assert.equal(wsLoop.status, 101);
    } finally {
      await stopGateway(appBypass);
    }
  });

  await test('Admin API /preview 与 /apply：校验非法头名/短密钥、拦截自锁(409)、热应用不泄露明文密钥、arm pendingConfirm 与手动/自动回滚', async () => {
    // Ensure clean persisted config file
    try { fs.unlinkSync(process.env.GATEWAY_CONFIG_FILE); } catch {}
    gatewayConfig.__resetConfigStateForTest();

    const { app, port } = await spawnGateway({ env: { TRUST_PROXY: '1' } });
    const proxiedAdminHeaders = {
      authorization: `Bearer ${process.env.AUTH_TOKEN}`,
      'x-forwarded-for': '198.51.100.10',
      'content-type': 'application/json'
    };

    const postJson = (p, payload, extraHeaders = {}) => {
      const body = JSON.stringify(payload);
      return rawRequest(port, p, {
        method: 'POST',
        headers: {
          ...proxiedAdminHeaders,
          ...extraHeaders,
          'content-length': String(Buffer.byteLength(body))
        },
        body
      });
    };

    try {
      // 1) Invalid clientIpHeader -> 400 REQ_FIELD_INVALID
      const rBadIpHdr = await postJson('/admin/api/security/apply', { clientIpHeader: 'authorization' });
      assert.equal(rBadIpHdr.status, 400);
      assert.equal(JSON.parse(rBadIpHdr.text).errorCode, 'REQ_FIELD_INVALID');

      // 2) Invalid originVerify.header (forbidden + bad syntax) -> 400 ORIGIN_VERIFY_INVALID_HEADER
      for (const badHdr of ['authorization', 'bad header']) {
        const rPrevBadHdr = await postJson('/admin/api/security/preview', {
          originVerify: { enabled: true, header: badHdr, secret: 'valid-secret-12345' }
        });
        assert.equal(rPrevBadHdr.status, 200);
        const prevJson = JSON.parse(rPrevBadHdr.text);
        assert.equal(prevJson.valid, false);
        assert.equal(prevJson.invalidOriginVerifyHeader, badHdr);

        const rApplyBadHdr = await postJson('/admin/api/security/apply', {
          originVerify: { enabled: true, header: badHdr, secret: 'valid-secret-12345' }
        });
        assert.equal(rApplyBadHdr.status, 400);
        assert.equal(JSON.parse(rApplyBadHdr.text).errorCode, 'ORIGIN_VERIFY_INVALID_HEADER');
      }

      // 3) Enabling originVerify with short (<8) or empty secret -> 400 ORIGIN_VERIFY_SECRET_REQUIRED
      for (const badSecret of ['', '1234567']) {
        const rPrevShort = await postJson('/admin/api/security/preview', {
          originVerify: { enabled: true, header: 'x-origin-secret', secret: badSecret }
        });
        assert.equal(rPrevShort.status, 200);
        const pj = JSON.parse(rPrevShort.text);
        assert.equal(pj.valid, false);
        assert.equal(pj.missingOriginVerifySecret, true);

        const rApplyShort = await postJson('/admin/api/security/apply', {
          originVerify: { enabled: true, header: 'x-origin-secret', secret: badSecret }
        });
        assert.equal(rApplyShort.status, 400);
        assert.equal(JSON.parse(rApplyShort.text).errorCode, 'ORIGIN_VERIFY_SECRET_REQUIRED');
      }

      // 4) Self-lockout test: proxied admin request WITHOUT matching origin header
      const NEW_SECRET = 'HotApplied-Secret-Key#9988';
      const ovPayload = {
        originVerify: {
          enabled: true,
          header: 'x-edge-origin-token',
          secret: NEW_SECRET,
          bypassLoopback: true
        }
      };

      const rPrevLock = await postJson('/admin/api/security/preview', ovPayload);
      assert.equal(rPrevLock.status, 200);
      const prevLockJson = JSON.parse(rPrevLock.text);
      assert.equal(prevLockJson.valid, true);
      assert.equal(prevLockJson.verdict.wouldSelfLockout, true);
      assert.equal(prevLockJson.verdict.reason, 'origin_verify_mismatch');

      const rApplyLock = await postJson('/admin/api/security/apply', ovPayload);
      assert.equal(rApplyLock.status, 409);
      assert.equal(JSON.parse(rApplyLock.text).errorCode, 'ORIGIN_VERIFY_SELF_LOCKOUT');

      // 5) Proxied admin request WITH matching origin header succeeds!
      const rApplyOk = await postJson('/admin/api/security/apply', ovPayload, {
        'x-edge-origin-token': NEW_SECRET
      });
      assert.equal(rApplyOk.status, 200);
      const applyJson = JSON.parse(rApplyOk.text);
      assert.equal(applyJson.ok, true);
      assert.equal(applyJson.originVerify.enabled, true);
      assert.equal(applyJson.originVerify.header, 'x-edge-origin-token');
      assert.equal(applyJson.originVerify.hasSecret, true);
      assert.equal('secret' in applyJson.originVerify, false);
      assert.equal(rApplyOk.text.includes(NEW_SECRET), false, 'apply response must never leak plaintext secret');
      assert.ok(applyJson.pendingConfirm && applyJson.pendingConfirm.token, 'must arm pendingConfirm');

      // Hot-applied immediately: proxied request without secret -> 403, with secret -> 200
      const rBlocked = await rawRequest(port, '/healthz', {
        headers: { 'x-forwarded-for': '203.0.113.50' }
      });
      assert.equal(rBlocked.status, 403);
      assert.equal(JSON.parse(rBlocked.text).errorCode, 'ORIGIN_VERIFY_FAILED');

      const rAllowed = await rawRequest(port, '/healthz', {
        headers: { 'x-forwarded-for': '203.0.113.50', 'x-edge-origin-token': NEW_SECRET }
      });
      assert.equal(rAllowed.status, 200);

      // Never leaks plaintext secret in /admin/api/status or /admin/api/security/network
      const rStatus = await rawRequest(port, '/admin/api/status', {
        headers: { ...proxiedAdminHeaders, 'x-edge-origin-token': NEW_SECRET }
      });
      assert.equal(rStatus.status, 200);
      const statusJson = JSON.parse(rStatus.text);
      assert.equal(statusJson.originVerify.enabled, true);
      assert.equal(statusJson.originVerify.hasSecret, true);
      assert.equal('secret' in statusJson.originVerify, false);
      assert.equal(rStatus.text.includes(NEW_SECRET), false, '/api/status must never leak plaintext secret');

      const rNet = await rawRequest(port, '/admin/api/security/network', {
        headers: { ...proxiedAdminHeaders, 'x-edge-origin-token': NEW_SECRET }
      });
      assert.equal(rNet.status, 200);
      const netJson = JSON.parse(rNet.text);
      assert.equal(netJson.originVerify.enabled, true);
      assert.equal(netJson.originVerify.hasSecret, true);
      assert.equal('secret' in netJson.originVerify, false);
      assert.equal(rNet.text.includes(NEW_SECRET), false, '/api/security/network must never leak plaintext secret');

      // 6) POST /admin/api/security/rollback restores previous config cleanly
      const rRollback = await postJson(
        '/admin/api/security/rollback',
        { token: applyJson.pendingConfirm.token },
        { 'x-edge-origin-token': NEW_SECRET }
      );
      assert.equal(rRollback.status, 200);
      const rbJson = JSON.parse(rRollback.text);
      assert.equal(rbJson.ok, true);
      assert.equal(rbJson.rolledBack, true);
      assert.equal(rbJson.originVerify.enabled, false);
      assert.equal(app.originVerifyManager.getConfig().enabled, false);

      // After rollback, proxied requests without origin header work again
      const rAfterRb = await rawRequest(port, '/healthz', {
        headers: { 'x-forwarded-for': '203.0.113.50' }
      });
      assert.equal(rAfterRb.status, 200);

      const persistedAfterRb = JSON.parse(fs.readFileSync(process.env.GATEWAY_CONFIG_FILE, 'utf8'));
      assert.equal(persistedAfterRb.originVerify.enabled, false);

      // 7) Auto-rollback after timeout (250ms in test env) when not confirmed
      const rApplyAutoRb = await postJson('/admin/api/security/apply', ovPayload, {
        'x-edge-origin-token': NEW_SECRET
      });
      assert.equal(rApplyAutoRb.status, 200);
      assert.equal(app.originVerifyManager.getConfig().enabled, true);

      await sleep(600);
      assert.equal(app.ipAclManager.getPendingConfirmation(), null);
      assert.equal(app.originVerifyManager.getConfig().enabled, false);
      const rAfterAutoRb = await rawRequest(port, '/healthz', {
        headers: { 'x-forwarded-for': '203.0.113.50' }
      });
      assert.equal(rAfterAutoRb.status, 200);
    } finally {
      await stopGateway(app);
    }
  });

  await test('环境变量优先级：ORIGIN_VERIFY_ENABLED=0 / HEALTHZ_PUBLIC_MINIMAL=1 / COOKIE_SAMESITE=lax 覆盖持久化配置并标记 configSource=env', () => {
    const persisted = {
      healthzPublicMinimal: false,
      cookieSameSite: 'strict',
      wsTrustForwardedHost: false,
      clientIpHeader: 'x-forwarded-for',
      originVerify: {
        enabled: true,
        header: 'x-persisted-origin',
        secret: 'persisted-secret-12345'
      }
    };
    const env = {
      ORIGIN_VERIFY_ENABLED: '0',
      ORIGIN_VERIFY_HEADER: 'x-env-origin',
      ORIGIN_VERIFY_SECRET: 'env-secret-98765',
      HEALTHZ_PUBLIC_MINIMAL: '1',
      COOKIE_SAMESITE: 'lax',
      WS_TRUST_FORWARDED_HOST: '1',
      CLIENT_IP_HEADER: 'ali-cdn-real-ip'
    };

    const rc = buildRuntimeConfig(persisted, env);
    assert.equal(rc.originVerify.enabled, false);
    assert.equal(rc.originVerify.header, 'x-env-origin');
    assert.equal(rc.originVerify.secret, 'env-secret-98765');
    assert.equal(rc.healthzPublicMinimal, true);
    assert.equal(rc.cookieSameSite, 'lax');
    assert.equal(rc.wsTrustForwardedHost, true);
    assert.equal(rc.clientIpHeader, 'ali-cdn-real-ip');

    assert.equal(rc.configSource.originVerifyEnabled, 'env');
    assert.equal(rc.configSource.originVerifyHeader, 'env');
    assert.equal(rc.configSource.originVerifySecret, 'env');
    assert.equal(rc.configSource.healthzPublicMinimal, 'env');
    assert.equal(rc.configSource.cookieSameSite, 'env');
    assert.equal(rc.configSource.wsTrustForwardedHost, 'env');
    assert.equal(rc.configSource.clientIpHeader, 'env');

    // Sanity check originVerify module validation helper
    assert.equal(originVerify.isValidOriginVerifyHeader('x-origin-secret'), true);
    assert.equal(originVerify.isValidOriginVerifyHeader('authorization'), false);
    assert.equal(originVerify.isValidOriginVerifyHeader('x-forwarded-for'), false);
    assert.equal(originVerify.isValidOriginVerifyHeader('ali-cdn-real-ip'), false);
    assert.equal(originVerify.isValidOriginVerifyHeader('eo-connecting-ip'), false);
  });

  // =========================================================================
  console.log('\n=== 10. 安全加固回归（回环反代防绕过、fail-closed、WS 踢断、端口隔离、防暴力探测与符号链接） ===');
  // =========================================================================

  await test('C1: 本机 127.0.0.1 反代携带任意代理头（即使 trustProxy=false 或缺严格 CDN 头）绝不判定为 isDirectLoopback', () => {
    const diagOff = trustBoundary.inspectClientIp(
      { headers: { 'x-forwarded-for': '203.0.113.9' }, socket: { remoteAddress: '127.0.0.1' } },
      { trustProxy: false, trustedProxies: [], clientIpHeader: 'x-forwarded-for' }
    );
    assert.equal(diagOff.isDirectLoopback, false);

    // CDN-bypass via local Nginx: trustProxy=true, cf-connecting-ip missing, but X-Forwarded-For or X-Forwarded-Proto present
    const diagCfBypass = trustBoundary.inspectClientIp(
      { headers: { 'x-forwarded-proto': 'https' }, socket: { remoteAddress: '127.0.0.1' } },
      { trustProxy: true, trustedProxies: [], clientIpHeader: 'cf-connecting-ip' }
    );
    assert.equal(diagCfBypass.isDirectLoopback, false);

    // True direct loopback without proxy headers remains isDirectLoopback === true
    const diagTrueDirect = trustBoundary.inspectClientIp(
      { headers: { host: '127.0.0.1:3080' }, socket: { remoteAddress: '127.0.0.1' } },
      { trustProxy: true, trustedProxies: [], clientIpHeader: 'cf-connecting-ip' }
    );
    assert.equal(diagTrueDirect.isDirectLoopback, true);
  });

  await test('H2: healthzPublicMinimal=true 下对 /healthz 的错误 Bearer 尝试受限流保护，防止无限制暴力探测', async () => {
    const { app, port } = await spawnGateway({
      env: { TRUST_PROXY: '1', HEALTHZ_PUBLIC_MINIMAL: '1' }
    });
    try {
      const attackerIp = '198.51.100.222';
      for (let i = 0; i < 6; i++) {
        const r = await rawRequest(port, '/healthz', {
          headers: {
            'x-forwarded-for': attackerIp,
            authorization: `Bearer wrong-guess-${i}`
          }
        });
        assert.equal(r.status, 200);
        assert.deepEqual(JSON.parse(r.text), { ok: true });
      }
      // Even with the real AUTH_TOKEN now, this attacker IP is locked out by rate limiter and still sees minimal response
      const rLocked = await rawRequest(port, '/healthz', {
        headers: {
          'x-forwarded-for': attackerIp,
          authorization: `Bearer ${process.env.AUTH_TOKEN}`
        }
      });
      assert.equal(rLocked.status, 200);
      assert.deepEqual(JSON.parse(rLocked.text), { ok: true });
    } finally {
      await stopGateway(app);
    }
  });

  await test('H3: ORIGIN_VERIFY_ENABLED=1 但未配置密钥时对非回环请求 fail-closed 拒绝，本机直连回环仍豁免', async () => {
    const { app, port } = await spawnGateway({
      env: {
        TRUST_PROXY: '1',
        ORIGIN_VERIFY_ENABLED: '1',
        ORIGIN_VERIFY_SECRET: ''
      }
    });
    try {
      const rProxied = await rawRequest(port, '/healthz', {
        headers: { 'x-forwarded-for': '203.0.113.88' }
      });
      assert.equal(rProxied.status, 403);
      assert.equal(JSON.parse(rProxied.text).errorCode, 'ORIGIN_VERIFY_FAILED');

      const rDirect = await rawRequest(port, '/healthz');
      assert.equal(rDirect.status, 200);
    } finally {
      await stopGateway(app);
    }
  });

  await test('M1: 热启用或轮换 Origin Verify 时立即踢断不匹配新密钥的已建连活跃 WebSocket', async () => {
    const { app, port } = await spawnGateway({
      env: { TRUST_PROXY: '1' }
    });
    try {
      // Connect a proxied WS before Origin Verify is enabled
      const wsBefore = await rawWsHandshake(port, '/ws', {
        Authorization: `Bearer ${process.env.AUTH_TOKEN}`,
        'X-Forwarded-For': '203.0.113.91'
      });
      assert.equal(wsBefore.status, 101);
      const closedPromise = new Promise((resolve) => wsBefore.socket.once('close', () => resolve(true)));

      // Enable Origin Verify via hot-apply (admin sends matching secret header)
      const SECRET = 'KickActiveWs-Secret#2026';
      const applyBody = JSON.stringify({
        trustProxy: true,
        trustedProxies: [],
        clientIpHeader: 'x-forwarded-for',
        ipAcl: { mode: 'off', allowlist: [], denylist: [], bypassLoopback: true },
        originVerify: { enabled: true, header: 'x-origin-secret', secret: SECRET, bypassLoopback: true }
      });
      const rApply = await rawRequest(port, '/admin/api/security/apply', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${process.env.AUTH_TOKEN}`,
          'x-forwarded-for': '203.0.113.92',
          'x-origin-secret': SECRET,
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(applyBody))
        },
        body: applyBody
      });
      assert.equal(rApply.status, 200);
      const aj = JSON.parse(rApply.text);
      assert.equal(aj.kickedWsCount, 1);

      const wasClosed = await Promise.race([
        closedPromise,
        new Promise((resolve) => setTimeout(() => resolve(false), 1500))
      ]);
      assert.equal(wasClosed, true, 'existing proxied WS without origin secret must be disconnected');
    } finally {
      await stopGateway(app);
    }
  });

  await test('M2: wsTrustForwardedHost 保持非标准端口隔离，不同端口 Origin 被拒绝', () => {
    const trustedCfg = trustBoundary.buildTrustConfig({ trustProxy: true, trustedProxies: [] });
    const reqSamePort = {
      headers: {
        origin: 'https://shared.example.com:8443',
        host: '127.0.0.1:3080',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'shared.example.com:8443'
      },
      socket: { remoteAddress: '127.0.0.1' }
    };
    assert.equal(wsOrigin.isAllowedWsOrigin(reqSamePort, [], { trustForwardedHost: true, trustConfig: trustedCfg }), true);

    const reqDiffPort = {
      headers: {
        origin: 'https://shared.example.com:9000',
        host: '127.0.0.1:3080',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'shared.example.com:8443'
      },
      socket: { remoteAddress: '127.0.0.1' }
    };
    assert.equal(wsOrigin.isAllowedWsOrigin(reqDiffPort, [], { trustForwardedHost: true, trustConfig: trustedCfg }), false);

    // Standard HTTPS :443 normalizes cleanly
    const reqDefault443 = {
      headers: {
        origin: 'https://cdn.example.com',
        host: '127.0.0.1:3080',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'cdn.example.com:443'
      },
      socket: { remoteAddress: '127.0.0.1' }
    };
    assert.equal(wsOrigin.isAllowedWsOrigin(reqDefault443, [], { trustForwardedHost: true, trustConfig: trustedCfg }), true);
  });

  await test('M3: 快照下载正常放行真实文件并拒绝符号链接文件 (O_NOFOLLOW)', async () => {
    const realSnapPath = path.join(tmpRoot, 'real-snapshot-m3.tar.gz');
    const realSnapBytes = zlib.gzipSync(Buffer.from('real-m3-snapshot-content-0123456789'));
    fs.writeFileSync(realSnapPath, realSnapBytes);

    const secretTarget = path.join(tmpRoot, 'target-secret.txt');
    fs.writeFileSync(secretTarget, 'do-not-leak', 'utf8');
    const symlinkSnap = path.join(tmpRoot, 'symlink-evil.tar.gz');
    fs.symlinkSync(secretTarget, symlinkSnap);

    const { app, port } = await spawnGateway({
      backupService: {
        getBackupPath: (f) => {
          if (f === 'real-snapshot-m3.tar.gz') return realSnapPath;
          if (f === 'symlink-evil.tar.gz') return symlinkSnap;
          return null;
        }
      }
    });
    try {
      // 1) Real snapshot file must succeed with exact content & anti-cache headers (proving backupService override works)
      const rReal = await rawRequest(port, '/admin/api/snapshots/download?file=real-snapshot-m3.tar.gz', {
        headers: { authorization: `Bearer ${process.env.AUTH_TOKEN}` }
      });
      assert.equal(rReal.status, 200);
      assert.equal(rReal.headers['content-type'], 'application/gzip');
      assert.equal(rReal.headers['content-length'], String(realSnapBytes.length));
      assert.equal(rReal.headers['cache-control'], 'private, no-store, no-cache, must-revalidate');
      assert.equal(rReal.headers['pragma'], 'no-cache');
      assert.equal(rReal.headers['x-content-type-options'], 'nosniff');
      assert.equal(Buffer.compare(rReal.buffer, realSnapBytes), 0);

      // 2) Symlink snapshot must be rejected by O_NOFOLLOW with 404 SNAPSHOT_NOT_FOUND
      const rLink = await rawRequest(port, '/admin/api/snapshots/download?file=symlink-evil.tar.gz', {
        headers: { authorization: `Bearer ${process.env.AUTH_TOKEN}` }
      });
      assert.equal(rLink.status, 404);
      assert.equal(JSON.parse(rLink.text).errorCode, 'SNAPSHOT_NOT_FOUND');
      assert.equal(rLink.text.includes('do-not-leak'), false);
    } finally {
      await stopGateway(app);
    }
  });

  // =========================================================================
  console.log('\n=== 11. Phase 2 P0/P1 修复专项回归 ===');
  // =========================================================================

  await test('P0-WS-Origin: 无端口/:443 XFH 端口隔离、缺 X-Forwarded-Proto 仍正确匹配 :443、本机反代禁止继承回环 Origin', () => {
    const trustedCfg = trustBoundary.buildTrustConfig({ trustProxy: true, trustedProxies: [] });
    const untrustedCfg = trustBoundary.buildTrustConfig({ trustProxy: false, trustedProxies: [] });

    // 1) Portless X-Forwarded-Host: shared.example.com accepts https://shared.example.com and rejects :9000
    assert.equal(
      wsOrigin.isAllowedWsOrigin(
        fakeReq({
          remote: '127.0.0.1',
          headers: {
            host: '127.0.0.1:3080',
            origin: 'https://shared.example.com',
            'x-forwarded-proto': 'https',
            'x-forwarded-host': 'shared.example.com'
          }
        }),
        [],
        { trustForwardedHost: true, trustConfig: trustedCfg }
      ),
      true
    );
    assert.equal(
      wsOrigin.isAllowedWsOrigin(
        fakeReq({
          remote: '127.0.0.1',
          headers: {
            host: '127.0.0.1:3080',
            origin: 'https://shared.example.com:9000',
            'x-forwarded-proto': 'https',
            'x-forwarded-host': 'shared.example.com'
          }
        }),
        [],
        { trustForwardedHost: true, trustConfig: trustedCfg }
      ),
      false
    );

    // 2) Default HTTPS port X-Forwarded-Host: shared.example.com:443 accepts https://shared.example.com and rejects :9000
    assert.equal(
      wsOrigin.isAllowedWsOrigin(
        fakeReq({
          remote: '127.0.0.1',
          headers: {
            host: '127.0.0.1:3080',
            origin: 'https://shared.example.com',
            'x-forwarded-proto': 'https',
            'x-forwarded-host': 'shared.example.com:443'
          }
        }),
        [],
        { trustForwardedHost: true, trustConfig: trustedCfg }
      ),
      true
    );
    assert.equal(
      wsOrigin.isAllowedWsOrigin(
        fakeReq({
          remote: '127.0.0.1',
          headers: {
            host: '127.0.0.1:3080',
            origin: 'https://shared.example.com:9000',
            'x-forwarded-proto': 'https',
            'x-forwarded-host': 'shared.example.com:443'
          }
        }),
        [],
        { trustForwardedHost: true, trustConfig: trustedCfg }
      ),
      false
    );

    // 3) X-Forwarded-Host: example.com:443 WITHOUT X-Forwarded-Proto still accepts https://example.com and rejects http://example.com
    assert.equal(
      wsOrigin.isAllowedWsOrigin(
        fakeReq({
          remote: '127.0.0.1',
          headers: {
            host: '127.0.0.1:3080',
            origin: 'https://example.com',
            'x-forwarded-host': 'example.com:443'
          }
        }),
        [],
        { trustForwardedHost: true, trustConfig: trustedCfg }
      ),
      true
    );
    assert.equal(
      wsOrigin.isAllowedWsOrigin(
        fakeReq({
          remote: '127.0.0.1',
          headers: {
            host: '127.0.0.1:3080',
            origin: 'http://example.com',
            'x-forwarded-host': 'example.com:443'
          }
        }),
        [],
        { trustForwardedHost: true, trustConfig: trustedCfg }
      ),
      false
    );

    // 4) Proxied traffic from 127.0.0.1 with X-Forwarded-For must NOT inherit loopback localhost:9999 origin
    for (const cfg of [trustedCfg, untrustedCfg]) {
      assert.equal(
        wsOrigin.isAllowedWsOrigin(
          fakeReq({
            remote: '127.0.0.1',
            headers: {
              host: '127.0.0.1:3080',
              'x-forwarded-for': '203.0.113.5',
              origin: 'http://localhost:9999'
            }
          }),
          [],
          { trustForwardedHost: true, trustConfig: cfg }
        ),
        false
      );
    }

    // Direct loopback without proxy headers still allows localhost:9999
    assert.equal(
      wsOrigin.isAllowedWsOrigin(
        fakeReq({
          remote: '127.0.0.1',
          headers: {
            host: '127.0.0.1:3080',
            origin: 'http://localhost:9999'
          }
        }),
        [],
        { trustForwardedHost: false, trustConfig: trustedCfg }
      ),
      true
    );
  });

  await test('P0-Rollback: requiresConfirmation 仅对访问控制/回源校验紧缩变更返回 true，非 ACL 开关返回 false', () => {
    const base = {
      trustProxy: true,
      trustedProxies: [],
      clientIpHeader: 'x-forwarded-for',
      healthzPublicMinimal: false,
      cookieSameSite: 'strict',
      wsTrustForwardedHost: false,
      ipAcl: { mode: 'allowlist', allowlist: ['198.51.100.10'], denylist: [], bypassLoopback: true },
      originVerify: { enabled: true, header: 'x-origin-secret', secret: 'BaselineSecret#123', bypassLoopback: true }
    };

    assert.equal(ipAcl.requiresConfirmation(base, { ...base, healthzPublicMinimal: true }), false);
    assert.equal(ipAcl.requiresConfirmation(base, { ...base, cookieSameSite: 'lax' }), false);
    assert.equal(ipAcl.requiresConfirmation(base, { ...base, wsTrustForwardedHost: true }), false);
    assert.equal(
      ipAcl.requiresConfirmation(base, {
        ...base,
        healthzPublicMinimal: true,
        cookieSameSite: 'lax',
        wsTrustForwardedHost: true
      }),
      false
    );

    assert.equal(
      ipAcl.requiresConfirmation(base, {
        ...base,
        originVerify: { ...base.originVerify, secret: 'RotatedSecret#456' }
      }),
      true
    );
    assert.equal(
      ipAcl.requiresConfirmation(base, {
        ...base,
        originVerify: { ...base.originVerify, header: 'x-edge-secret' }
      }),
      true
    );
    assert.equal(
      ipAcl.requiresConfirmation(base, {
        ...base,
        originVerify: { ...base.originVerify, bypassLoopback: false }
      }),
      true
    );
  });

  await test('P0-Rollback: 待确认期间修改非 ACL 开关不取消 pendingConfirm 且回滚保留该开关；连续紧缩变更回滚恢复至最初已确认基线', async () => {
    const prevTimeout = process.env.DSH_IP_ACL_CONFIRM_TIMEOUT_MS;
    process.env.DSH_IP_ACL_CONFIRM_TIMEOUT_MS = '5000';
    try { fs.unlinkSync(process.env.GATEWAY_CONFIG_FILE); } catch {}
    gatewayConfig.__resetConfigStateForTest();

    const { app, port } = await spawnGateway({ env: { TRUST_PROXY: '1' } });
    const postJson = (p, payload, extraHeaders = {}) => {
      const body = JSON.stringify(payload);
      return rawRequest(port, p, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${process.env.AUTH_TOKEN}`,
          'x-forwarded-for': '198.51.100.10',
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(body)),
          ...extraHeaders
        },
        body
      });
    };

    try {
      // Sub-case A: non-ACL change while originVerify change is pending
      const SECRET1 = 'PendingState-Secret#1001';
      const rOv1 = await postJson(
        '/admin/api/security/apply',
        { originVerify: { enabled: true, header: 'x-origin-secret', secret: SECRET1, bypassLoopback: true } },
        { 'x-origin-secret': SECRET1 }
      );
      assert.equal(rOv1.status, 200);
      const ov1Json = JSON.parse(rOv1.text);
      assert.ok(ov1Json.pendingConfirm && ov1Json.pendingConfirm.token);
      const pendingToken = ov1Json.pendingConfirm.token;

      // Apply non-ACL toggle (healthzPublicMinimal: true) while pending
      const rNonAcl = await postJson(
        '/admin/api/security/apply',
        { healthzPublicMinimal: true },
        { 'x-origin-secret': SECRET1 }
      );
      assert.equal(rNonAcl.status, 200);
      const nonAclJson = JSON.parse(rNonAcl.text);
      assert.equal(nonAclJson.healthzPublicMinimal, true);
      assert.ok(nonAclJson.pendingConfirm, 'non-ACL toggle must NOT cancel pendingConfirm');
      assert.equal(nonAclJson.pendingConfirm.token, pendingToken);
      assert.equal(app.ipAclManager.getPendingConfirmation()?.token, pendingToken);

      // Manually rollback: originVerify.enabled restored to false, healthzPublicMinimal stays true!
      const rRbA = await postJson(
        '/admin/api/security/rollback',
        { token: pendingToken },
        { 'x-origin-secret': SECRET1 }
      );
      assert.equal(rRbA.status, 200);
      const rbAJson = JSON.parse(rRbA.text);
      assert.equal(rbAJson.rolledBack, true);
      assert.equal(rbAJson.originVerify.enabled, false);
      assert.equal(rbAJson.healthzPublicMinimal, true);
      assert.equal(app.originVerifyManager.getConfig().enabled, false);
      assert.equal(app.runtimeConfig.healthzPublicMinimal, true);
      const diskAfterA = JSON.parse(fs.readFileSync(process.env.GATEWAY_CONFIG_FILE, 'utf8'));
      assert.equal(diskAfterA.originVerify.enabled, false);
      assert.equal(diskAfterA.healthzPublicMinimal, true);

      // Sub-case B: chaining a second tightening change before confirming the first preserves ORIGINAL confirmed baseline
      const STEP1_SECRET = 'ChainStep1-Secret#2001';
      const STEP2_SECRET = 'ChainStep2-Secret#2002';

      const rStep1 = await postJson(
        '/admin/api/security/apply',
        { originVerify: { enabled: true, header: 'x-origin-step1', secret: STEP1_SECRET, bypassLoopback: true } },
        { 'x-origin-step1': STEP1_SECRET }
      );
      assert.equal(rStep1.status, 200);
      const step1Json = JSON.parse(rStep1.text);
      assert.ok(step1Json.pendingConfirm && step1Json.pendingConfirm.token);

      // Second tightening change without confirming Step 1 (pass Step 1 header for active gate + Step 2 header for candidate anti-lockout)
      const rStep2 = await postJson(
        '/admin/api/security/apply',
        {
          originVerify: { enabled: true, header: 'x-origin-step2', secret: STEP2_SECRET, bypassLoopback: true },
          ipAcl: { mode: 'denylist', denylist: ['203.0.113.200'], bypassLoopback: true }
        },
        { 'x-origin-step1': STEP1_SECRET, 'x-origin-step2': STEP2_SECRET }
      );
      assert.equal(rStep2.status, 200);
      const step2Json = JSON.parse(rStep2.text);
      assert.ok(step2Json.pendingConfirm && step2Json.pendingConfirm.token);

      // Rollback must restore ORIGINAL confirmed baseline (originVerify.enabled=false, header=x-origin-secret, ipAcl.mode=off)
      const rRbB = await postJson(
        '/admin/api/security/rollback',
        { token: step2Json.pendingConfirm.token },
        { 'x-origin-step2': STEP2_SECRET }
      );
      assert.equal(rRbB.status, 200);
      const rbBJson = JSON.parse(rRbB.text);
      assert.equal(rbBJson.rolledBack, true);
      assert.equal(rbBJson.originVerify.enabled, false);
      assert.equal(rbBJson.originVerify.header, 'x-origin-secret');
      assert.equal(rbBJson.ipAcl.mode, 'off');
      assert.deepEqual(rbBJson.ipAcl.denylist, []);
      assert.equal(app.originVerifyManager.getConfig().enabled, false);
      assert.equal(app.ipAclManager.getConfig().mode, 'off');
      const diskAfterB = JSON.parse(fs.readFileSync(process.env.GATEWAY_CONFIG_FILE, 'utf8'));
      assert.equal(diskAfterB.originVerify.enabled, false);
      assert.equal(diskAfterB.ipAcl.mode, 'off');
    } finally {
      if (prevTimeout === undefined) delete process.env.DSH_IP_ACL_CONFIRM_TIMEOUT_MS;
      else process.env.DSH_IP_ACL_CONFIRM_TIMEOUT_MS = prevTimeout;
      await stopGateway(app);
    }
  });

  await test('P1-Validation: originVerify.secret 短密钥校验、clearSecret 清除、cookieSameSite 非法值校验与短 env 密钥不阻断无关保存', async () => {
    try { fs.unlinkSync(process.env.GATEWAY_CONFIG_FILE); } catch {}
    gatewayConfig.__resetConfigStateForTest();

    const EXISTING_SECRET = 'ExistingValidSecret#9900';
    const { app, port } = await spawnGateway({
      env: { TRUST_PROXY: '1' },
      persisted: {
        originVerify: { enabled: false, header: 'x-origin-secret', secret: EXISTING_SECRET, bypassLoopback: true }
      }
    });
    const adminHdr = {
      authorization: `Bearer ${process.env.AUTH_TOKEN}`,
      'content-type': 'application/json'
    };
    const postJson = (p, payload) => {
      const body = JSON.stringify(payload);
      return rawRequest(port, p, {
        method: 'POST',
        headers: { ...adminHdr, 'content-length': String(Buffer.byteLength(body)) },
        body
      });
    };

    try {
      // 1) Short secret ('123') when originVerify.enabled === false -> 400 ORIGIN_VERIFY_SECRET_REQUIRED without corrupting existing secret
      const rPrevShort = await postJson('/admin/api/security/preview', {
        originVerify: { enabled: false, secret: '123' }
      });
      assert.equal(rPrevShort.status, 200);
      const prevShortJson = JSON.parse(rPrevShort.text);
      assert.equal(prevShortJson.valid, false);
      assert.equal(prevShortJson.missingOriginVerifySecret, true);

      const rApplyShort = await postJson('/admin/api/security/apply', {
        originVerify: { enabled: false, secret: '123' }
      });
      assert.equal(rApplyShort.status, 400);
      assert.equal(JSON.parse(rApplyShort.text).errorCode, 'ORIGIN_VERIFY_SECRET_REQUIRED');
      assert.equal(app.originVerifyManager.getSecret(), EXISTING_SECRET, 'existing valid secret must remain intact');

      // 2) Clearing persisted secret with { originVerify: { enabled: false, clearSecret: true } }
      const rClear = await postJson('/admin/api/security/apply', {
        originVerify: { enabled: false, clearSecret: true }
      });
      assert.equal(rClear.status, 200);
      assert.equal(JSON.parse(rClear.text).originVerify.hasSecret, false);
      assert.equal(app.originVerifyManager.getSecret(), '');

      const rStatus = await rawRequest(port, '/admin/api/status', { headers: { authorization: adminHdr.authorization } });
      assert.equal(rStatus.status, 200);
      assert.equal(JSON.parse(rStatus.text).originVerify.hasSecret, false);

      const rNet = await rawRequest(port, '/admin/api/security/network', { headers: { authorization: adminHdr.authorization } });
      assert.equal(rNet.status, 200);
      assert.equal(JSON.parse(rNet.text).originVerify.hasSecret, false);

      const diskCleared = JSON.parse(fs.readFileSync(process.env.GATEWAY_CONFIG_FILE, 'utf8'));
      assert.equal(diskCleared.originVerify.secret, '');

      // 3) Invalid cookieSameSite: 'none' -> preview valid=false + invalidCookieSameSite=true; apply -> 400 REQ_FIELD_INVALID
      const rPrevSameSite = await postJson('/admin/api/security/preview', { cookieSameSite: 'none' });
      assert.equal(rPrevSameSite.status, 200);
      const prevSsJson = JSON.parse(rPrevSameSite.text);
      assert.equal(prevSsJson.valid, false);
      assert.equal(prevSsJson.invalidCookieSameSite, true);

      const rApplySameSite = await postJson('/admin/api/security/apply', { cookieSameSite: 'none' });
      assert.equal(rApplySameSite.status, 400);
      const applySsJson = JSON.parse(rApplySameSite.text);
      assert.equal(applySsJson.errorCode, 'REQ_FIELD_INVALID');
      assert.equal(applySsJson.params.field, 'cookieSameSite');
    } finally {
      await stopGateway(app);
    }

    // 4) Env-locked short ORIGIN_VERIFY_SECRET ('short') while ORIGIN_VERIFY_ENABLED is off -> unrelated save still succeeds (200)
    const { app: appShortEnv, port: portShortEnv } = await spawnGateway({
      env: { TRUST_PROXY: '1', ORIGIN_VERIFY_SECRET: 'short' }
    });
    try {
      const body = JSON.stringify({ healthzPublicMinimal: true });
      const rUnrelated = await rawRequest(portShortEnv, '/admin/api/security/apply', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${process.env.AUTH_TOKEN}`,
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(body))
        },
        body
      });
      assert.equal(rUnrelated.status, 200);
      const uj = JSON.parse(rUnrelated.text);
      assert.equal(uj.ok, true);
      assert.equal(uj.healthzPublicMinimal, true);
      assert.equal(uj.originVerify.secretTooShort, true);
    } finally {
      await stopGateway(appShortEnv);
    }
  });

  await test('P1-Proxy-AntiCache: 真实 http-proxy 覆写上游可缓存 HTML（DSH 与 noVNC）并给无头 /oauth/callback 注入 private, no-store', async () => {
    const { app, port } = await spawnGateway({
      variant: 'full',
      env: {
        OAUTH_CALLBACK_PUBLIC: '1',
        VNC_PORT: String(upstreamPort)
      },
      desktopManager: {
        isEnabled: () => true,
        getStatus: () => ({
          enabled: true,
          running: true,
          width: 1440,
          height: 900,
          enableCdp: false,
          cdpPort: 9222,
          idleTimeoutMinutes: 30
        })
      }
    });
    const authHdr = { authorization: `Bearer ${process.env.AUTH_TOKEN}` };
    try {
      // 1) DSH proxy HTML with upstream Cache-Control: public, max-age=3600 -> overridden with no-store...
      const rHtml = await rawRequest(port, '/cached-page.html', { headers: authHdr });
      assert.equal(rHtml.status, 200);
      assert.equal(rHtml.headers['cache-control'], 'no-store, no-cache, must-revalidate, proxy-revalidate');
      assert.equal(rHtml.headers['pragma'], 'no-cache');
      assert.equal(rHtml.headers['expires'], '0');
      assert.ok(rHtml.text.includes('globalThis.__DSH_TRANSPORT__'));
      assert.ok(rHtml.text.includes('cached-html'));

      // 2) VNC proxy HTML with upstream Cache-Control: public, max-age=3600 -> overridden with no-store...
      const rVnc = await rawRequest(port, '/vnc/novnc-1.6.0/vnc.html', { headers: authHdr });
      assert.equal(rVnc.status, 200);
      assert.equal(rVnc.headers['cache-control'], 'no-store, no-cache, must-revalidate, proxy-revalidate');
      assert.equal(rVnc.headers['pragma'], 'no-cache');
      assert.equal(rVnc.headers['expires'], '0');
      assert.ok(rVnc.text.includes('vnc-html'));

      // 3) Public /oauth/callback HTML without upstream Cache-Control -> gateway injects private, no-store
      const rOauth = await rawRequest(port, '/oauth/callback?code=abc123&state=xyz789');
      assert.equal(rOauth.status, 200);
      assert.equal(rOauth.headers['cache-control'], 'private, no-store');
      assert.ok(rOauth.text.includes('oauth-callback-ok'));
      assert.equal(rOauth.text.includes('__DSH_TRANSPORT__'), false);
    } finally {
      await stopGateway(app);
    }
  });

  await test('P1-ConfigSave: POST /admin/api/config/save 完整保留 Wave 1 安全字段并在日志中脱敏 originVerify.secret', async () => {
    try { fs.unlinkSync(process.env.GATEWAY_CONFIG_FILE); } catch {}
    gatewayConfig.__resetConfigStateForTest();

    const SECRET = 'TopSecret-DoNotLog#99';
    const initialPersisted = {
      healthzPublicMinimal: true,
      cookieSameSite: 'lax',
      wsTrustForwardedHost: true,
      originVerify: {
        enabled: true,
        header: 'x-origin-secret',
        secret: SECRET,
        bypassLoopback: true
      }
    };
    const initSave = gatewayConfig.mergeSaveGatewayConfig(initialPersisted);
    assert.equal(initSave.ok, true);

    let restartCalled = false;
    const { app, port } = await spawnGateway({
      persisted: initialPersisted,
      scheduleRestart: () => {
        restartCalled = true;
      }
    });

    const capturedLogs = [];
    const origConsoleLog = console.log;
    try {
      console.log = (...args) => {
        capturedLogs.push(args);
      };

      const saveBody = JSON.stringify({
        proxyPort: 3080,
        adminPath: '/admin',
        vncPath: '/vnc',
        autoHealPlugins: true,
        autoHealMaxPerBoot: 5,
        pruneStaleBundles: 'known'
      });
      const rSave = await rawRequest(port, '/admin/api/config/save', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${process.env.AUTH_TOKEN}`,
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(saveBody))
        },
        body: saveBody
      });
      console.log = origConsoleLog;

      assert.equal(rSave.status, 200);
      assert.equal(JSON.parse(rSave.text).ok, true);
      assert.equal(restartCalled, true);

      // Verify all 4 fields are preserved in gateway.config.json
      const diskCfg = JSON.parse(fs.readFileSync(process.env.GATEWAY_CONFIG_FILE, 'utf8'));
      assert.equal(diskCfg.healthzPublicMinimal, true);
      assert.equal(diskCfg.cookieSameSite, 'lax');
      assert.equal(diskCfg.wsTrustForwardedHost, true);
      assert.equal(diskCfg.originVerify.enabled, true);
      assert.equal(diskCfg.originVerify.header, 'x-origin-secret');
      assert.equal(diskCfg.originVerify.secret, SECRET);

      // Verify console.log never emitted the plaintext secret and explicitly redacted it
      const serializedLogs = capturedLogs
        .map((args) => args.map((a) => (typeof a === 'string' ? a : util.inspect(a, { depth: 6 }))).join(' '))
        .join('\n');
      assert.equal(serializedLogs.includes(SECRET), false, 'console.log must NEVER print plaintext originVerify.secret');

      const configLogEntry = capturedLogs.find(
        (args) => typeof args[0] === 'string' && args[0].includes('管理后台提交新配置')
      );
      assert.ok(configLogEntry && configLogEntry[1] && typeof configLogEntry[1] === 'object');
      assert.equal(configLogEntry[1].originVerify.secret, '******');
    } finally {
      console.log = origConsoleLog;
      await stopGateway(app);
      session.setCookieSameSite('strict');
    }
  });

  await test('P1-TrustBoundary: 本机 127.0.0.1 携带 cdn-loop 或 cf-ray 时 isDirectLoopback 必为 false', () => {
    for (const trustProxy of [false, true]) {
      const cfg = trustBoundary.buildTrustConfig({ trustProxy, trustedProxies: [] });
      const diagCdnLoop = trustBoundary.inspectClientIp(
        fakeReq({ remote: '127.0.0.1', headers: { 'cdn-loop': 'cloudflare; loops=1' } }),
        cfg
      );
      assert.equal(diagCdnLoop.isDirectLoopback, false);

      const diagCfRay = trustBoundary.inspectClientIp(
        fakeReq({ remote: '127.0.0.1', headers: { 'cf-ray': '8a1b2c3d4e5f6789-SJC' } }),
        cfg
      );
      assert.equal(diagCfRay.isDirectLoopback, false);
    }
  });

  await test('P1-Bootstrap: 真实 HTTP Keep-Alive 连接首包后清除 slowloris onFirstByteTimeout 监听器且复用连接无泄漏', async () => {
    const { app, port } = await spawnGateway();
    const observed = [];
    app.server.on('connection', (sock) => {
      observed.push({
        socket: sock,
        onConnectFirstByteCount: sock.listeners('timeout').filter((fn) => fn.name === 'onFirstByteTimeout').length,
        onConnectTotalTimeoutCount: sock.listenerCount('timeout')
      });
    });

    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    const keepAliveGet = (reqPath) =>
      new Promise((resolve, reject) => {
        const req = http.request(
          { hostname: '127.0.0.1', port, path: reqPath, method: 'GET', agent },
          (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
          }
        );
        req.on('error', reject);
        req.end();
      });

    try {
      const r1 = await keepAliveGet('/healthz');
      assert.equal(r1.status, 200);
      assert.equal(observed.length, 1);

      const entry = observed[0];
      assert.equal(entry.onConnectFirstByteCount, 1, 'onFirstByteTimeout must be attached on connection');
      assert.equal(
        entry.socket.listeners('timeout').filter((fn) => fn.name === 'onFirstByteTimeout').length,
        0,
        'onFirstByteTimeout must be removed after first data chunk'
      );
      assert.equal(
        entry.socket.listenerCount('timeout'),
        entry.onConnectTotalTimeoutCount - 1
      );

      // Wait one tick so http.Agent returns the keep-alive socket to freeSockets, then reuse it
      await new Promise((resolve) => setImmediate(resolve));
      const r2 = await keepAliveGet('/healthz');
      assert.equal(r2.status, 200);
      assert.equal(observed.length, 1, 'second request should reuse the same keep-alive socket');
      assert.equal(
        entry.socket.listeners('timeout').filter((fn) => fn.name === 'onFirstByteTimeout').length,
        0
      );
    } finally {
      agent.destroy();
      await stopGateway(app);
    }
  });
} finally {
  for (const app of [...activeApps]) {
    await stopGateway(app);
  }
  for (const s of upstreamSockets) {
    try { s.destroy(); } catch {}
  }
  await closeServer(mockUpstream);
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

console.log('\n────────────────────────────────────────');
console.log(
  fail === 0
    ? `✅ cdn-waf-adaptations 全部通过（${pass}/${pass + fail}）`
    : `❌ cdn-waf-adaptations 失败：${fail} 项`
);
process.exit(fail === 0 ? 0 : 1);
