#!/usr/bin/env node
/**
 * ip-acl-and-trust-boundary.test.mjs — Comprehensive unit & real HTTP/WS E2E tests for:
 *   1) Real IP resolution engine (trustedProxies CIDR anti-spoofing, right-to-left XFF hop walk,
 *      CF-Connecting-IP / X-Real-IP / True-Client-IP / auto, ::ffff: normalization, diagnostics)
 *   2) isSecureRequest trust-boundary enforcement (no untrusted X-Forwarded-Proto spoofing)
 *   3) Full-path Bearer & x-dsh-auth-token rate limiting on HTTP, /account/callback, and WS upgrades
 *   4) IP ACL modes (off / denylist / allowlist / both with Deny > Allow), IPv4/IPv6 CIDR,
 *      direct-loopback-only /healthz exemption, Break-Glass env overrides
 *   5) Admin hot-apply security APIs: /api/security/{network,preview,apply,confirm,rollback},
 *      409 self-lockout protection, 60s (fast-configured) auto-rollback, and live WebSocket kick!
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ip-acl-'));
const dshDir = path.join(tmpRoot, '.dsh');
fs.mkdirSync(dshDir, { recursive: true });

process.env.DSH_HOME = tmpRoot;
process.env.DSH_DIR = dshDir;
process.env.GATEWAY_CONFIG_FILE = path.join(dshDir, 'gateway.config.json');
process.env.SESSION_SECRET_FILE = path.join(dshDir, '.session_secret');
process.env.SESSION_SECRET = 'ip-acl-unit-test-secret-0123456789abcdef';
process.env.AUTH_TOKEN = 'IpAcl-Strong-Token#2026';
process.env.DSH_IP_ACL_CONFIRM_TIMEOUT_MS = '250';
delete process.env.TRUST_PROXY;
delete process.env.TRUSTED_PROXIES;
delete process.env.CLIENT_IP_HEADER;
delete process.env.IP_ACL_MODE;
delete process.env.IP_ALLOWLIST;
delete process.env.IP_DENYLIST;
delete process.env.IP_ALLOWLIST_EMERGENCY;

const trustBoundary = require(path.join(ROOT, 'gateway/src/auth/trust-boundary.js'));
const ipAcl = require(path.join(ROOT, 'gateway/src/auth/ip-acl.js'));
const rateLimit = require(path.join(ROOT, 'gateway/src/auth/rate-limit.js'));
const session = require(path.join(ROOT, 'gateway/src/auth/session.js'));
const { buildRuntimeConfig } = require(path.join(ROOT, 'gateway/src/config/runtime-config.js'));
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
    console.log('   ❌ ' + name + '  → ' + (err && err.stack ? err.message : String(err)));
    fail++;
  }
}

function fakeReq({ remote = '203.0.113.9', headers = {}, encrypted = false } = {}) {
  return { socket: { remoteAddress: remote, encrypted }, headers };
}

function rawRequest(port, reqPath, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({ status: res.statusCode, headers: res.headers, text: buf.toString('utf8') });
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
      const lines = [
        `GET ${reqPath} HTTP/1.1`,
        `Host: 127.0.0.1:${port}`,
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
  });
}

// Mock upstream supporting HTTP and WebSocket 101 upgrade
const mockUpstream = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('ok');
});
const upstreamSockets = new Set();
mockUpstream.on('upgrade', (req, socket) => {
  upstreamSockets.add(socket);
  socket.on('close', () => upstreamSockets.delete(socket));
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n\r\n'
  );
});

function createStubServices() {
  return {
    dshManager: {
      getStatus: () => ({ version: '0.3.0-rc.4', running: true, ready: true, autoHealEnabled: true, autoHealMaxPerBoot: 5 }),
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
      getStatus: () => ({ enabled: false, running: false, width: 1440, height: 900, enableCdp: false, cdpPort: 9222, idleTimeoutMinutes: 30 }),
      start: async () => ({ ok: true }),
      stop: async () => ({ ok: true })
    },
    versionService,
    backupService: { listBackups: () => ({ ok: true, snapshots: [] }), isBusy: () => false },
    pluginManager: { listPlugins: () => ({ ok: true, plugins: [] }) },
    DshCoreWatchdog: null,
    ToolCacheHealer: null
  };
}

let upstreamPort = 0;
let app = null;
let gwPort = 0;

try {
  console.log('\n=== 1. 统一真实 IP 解析引擎与防伪造边界 ===');
  await test('公网直连对端伪造 XFF / CF-Connecting-IP / X-Real-IP / X-Forwarded-Proto 全部被忽略', () => {
    const cfg = trustBoundary.buildTrustConfig({ trustProxy: true, trustedProxies: [], clientIpHeader: 'auto' });
    const diag = trustBoundary.inspectClientIp(
      fakeReq({
        remote: '203.0.113.9',
        headers: {
          'x-forwarded-for': '1.2.3.4',
          'cf-connecting-ip': '5.6.7.8',
          'x-real-ip': '9.9.9.9',
          'x-forwarded-proto': 'https'
        }
      }),
      cfg
    );
    assert.equal(diag.clientIp, '203.0.113.9');
    assert.equal(diag.source, 'socket');
    assert.equal(diag.peerTrusted, false);
    assert.equal(diag.isSecure, false);
    assert.equal(diag.warning, 'forwarded_headers_ignored_untrusted_peer');
  });

  await test('多跳可信反代下 XFF 从右向左剥离可信跳，抵御客户端前置伪造', () => {
    const cfg = trustBoundary.buildTrustConfig({ trustProxy: true, trustedProxies: ['127.0.0.1/32', '192.0.2.0/24'], clientIpHeader: 'x-forwarded-for' });
    const diag = trustBoundary.inspectClientIp(
      fakeReq({
        remote: '::ffff:192.0.2.1',
        headers: {
          'x-forwarded-for': '1.1.1.1, 198.51.100.42, 192.0.2.9',
          'x-forwarded-proto': 'https'
        }
      }),
      cfg
    );
    assert.equal(diag.directIp, '192.0.2.1');
    assert.equal(diag.peerTrusted, true);
    assert.equal(diag.clientIp, '198.51.100.42');
    assert.equal(diag.source, 'x-forwarded-for');
    assert.equal(diag.isSecure, true);
  });

  await test('CF-Connecting-IP 单值头防逗号注入 + ::ffff: IPv4-mapped 规范化', () => {
    const cfg = trustBoundary.buildTrustConfig({ trustProxy: true, clientIpHeader: 'cf-connecting-ip' });
    const okDiag = trustBoundary.inspectClientIp(
      fakeReq({ remote: '127.0.0.1', headers: { 'cf-connecting-ip': '::ffff:198.51.100.88' } }),
      cfg
    );
    assert.equal(okDiag.clientIp, '198.51.100.88');
    assert.equal(okDiag.source, 'cf-connecting-ip');

    const badDiag = trustBoundary.inspectClientIp(
      fakeReq({ remote: '127.0.0.1', headers: { 'cf-connecting-ip': '198.51.100.88, 203.0.113.1' } }),
      cfg
    );
    assert.equal(badDiag.clientIp, '127.0.0.1');
    assert.equal(badDiag.source, 'socket');
    assert.equal(badDiag.warning, 'malformed_client_ip_header');
  });

  console.log('\n=== 2. IP ACL 引擎规则优先级、CIDR 与环境变量 Break-Glass ===');
  await test('黑白并存模式 Deny 永远优先于 Allow；支持 IPv4/IPv6 CIDR 与 ::ffff: 规范化', () => {
    const acl = ipAcl.compileAclConfig({
      mode: 'both',
      allowlist: ['203.0.113.0/24', '2001:db8::/32'],
      denylist: ['203.0.113.99', '2001:db8::dead'],
      bypassLoopback: true
    });
    assert.equal(ipAcl.evaluateAclForIp(acl, '203.0.113.10').allowed, true);
    assert.equal(ipAcl.evaluateAclForIp(acl, '::ffff:203.0.113.99').allowed, false);
    assert.equal(ipAcl.evaluateAclForIp(acl, '::ffff:203.0.113.99').reason, 'denylist_match');
    assert.equal(ipAcl.evaluateAclForIp(acl, '2001:db8::1').allowed, true);
    assert.equal(ipAcl.evaluateAclForIp(acl, '2001:db8::dead').allowed, false);
    assert.equal(ipAcl.evaluateAclForIp(acl, '198.51.100.1').allowed, false);
    assert.equal(ipAcl.evaluateAclForIp(acl, '198.51.100.1').reason, 'not_in_allowlist');
  });

  await test('环境变量 IP_ACL_MODE=off 与 IP_ALLOWLIST_EMERGENCY 拥有最高逃生优先级', () => {
    const rcOff = buildRuntimeConfig(
      { ipAcl: { mode: 'allowlist', allowlist: ['198.51.100.1'] } },
      { IP_ACL_MODE: 'off' }
    );
    assert.equal(rcOff.ipAcl.mode, 'off');
    assert.equal(rcOff.configSource.ipAclMode, 'env');

    const rcEmergency = buildRuntimeConfig(
      { ipAcl: { mode: 'both', allowlist: ['198.51.100.1'], denylist: ['203.0.113.77'] } },
      { IP_ALLOWLIST_EMERGENCY: '203.0.113.77' }
    );
    const compiled = ipAcl.compileAclConfig(rcEmergency.ipAcl);
    const verdict = ipAcl.evaluateAclForIp(compiled, '203.0.113.77');
    assert.equal(verdict.allowed, true);
    assert.equal(verdict.reason, 'emergency_allowlist');
  });

  console.log('\n=== 3. 真实 HTTP + WebSocket 端到端：全路径鉴权限流、热应用、自锁拦截、自动回滚与 WS 实时踢断 ===');
  upstreamPort = await listenServer(mockUpstream);
  app = createApp({
    capabilities: computeCapabilities({ DSH_VARIANT: 'mini' }),
    services: createStubServices(),
    env: { ...process.env, DSH_PORT: String(upstreamPort), PROXY_PORT: '0', TRUST_PROXY: '1' },
    persisted: {},
    configState: { locked: false, reason: null, files: [] }
  });
  gwPort = await listenServer(app.server);

  const adminHeaders = {
    authorization: 'Bearer IpAcl-Strong-Token#2026',
    'x-forwarded-for': '198.51.100.10',
    'content-type': 'application/json'
  };

  await test('Bearer / x-dsh-auth-token 错误尝试在 HTTP、/account/callback 与 WS 均受 IP 限流保护', async () => {
    rateLimit.clearRateLimitForTest();
    const attackerXff = '198.51.100.200';
    for (let i = 0; i < 5; i++) {
      const r = await rawRequest(gwPort, '/admin/api/status', {
        headers: {
          authorization: 'Bearer wrong-token',
          'x-forwarded-for': attackerXff
        }
      });
      assert.equal(r.status, 401);
    }
    // 6th attempt must be 429 rate-limited even on /account/callback or with valid token
    const rLocked = await rawRequest(gwPort, '/account/callback', {
      headers: {
        'x-dsh-auth-token': 'IpAcl-Strong-Token#2026',
        'x-forwarded-for': attackerXff
      }
    });
    assert.equal(rLocked.status, 429);
    assert.ok(Number(rLocked.headers['retry-after']) >= 1);

    // WebSocket upgrade from same locked IP with Bearer token also returns 429
    const wsLocked = await rawWsHandshake(gwPort, '/ws', {
      Authorization: 'Bearer IpAcl-Strong-Token#2026',
      'X-Forwarded-For': attackerXff
    });
    wsLocked.socket.destroy();
    assert.equal(wsLocked.status, 429);

    // Ordinary browser request without header token still redirects to /login cleanly
    const rBrowser = await rawRequest(gwPort, '/', {
      headers: { accept: 'text/html', 'x-forwarded-for': '198.51.100.201' }
    });
    assert.equal(rBrowser.status, 302);
    assert.ok(String(rBrowser.headers.location || '').startsWith('/login'));
    rateLimit.clearRateLimitForTest();
  });

  await test('GET /admin/api/security/network 与 POST /preview 返回准确诊断与自锁预检', async () => {
    const netRes = await rawRequest(gwPort, '/admin/api/security/network', { headers: adminHeaders });
    assert.equal(netRes.status, 200);
    const nj = JSON.parse(netRes.text);
    assert.equal(nj.ok, true);
    assert.equal(nj.diagnostics.clientIp, '198.51.100.10');
    assert.equal(nj.diagnostics.source, 'x-forwarded-for');
    assert.equal(nj.diagnostics.peerTrusted, true);

    const prevBody = JSON.stringify({
      ipAcl: { mode: 'allowlist', allowlist: ['203.0.113.5'], denylist: [], bypassLoopback: true }
    });
    const prevRes = await rawRequest(gwPort, '/admin/api/security/preview', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-length': String(Buffer.byteLength(prevBody)) },
      body: prevBody
    });
    assert.equal(prevRes.status, 200);
    const pj = JSON.parse(prevRes.text);
    assert.equal(pj.valid, true);
    assert.equal(pj.verdict.wouldSelfLockout, true);
  });

  await test('POST /admin/api/security/apply 拦截导致当前管理员自锁的规则（409 IP_ACL_SELF_LOCKOUT）与非法规则（400）', async () => {
    const badBody = JSON.stringify({
      ipAcl: { mode: 'denylist', allowlist: [], denylist: ['not-an-ip/99'] }
    });
    const rBad = await rawRequest(gwPort, '/admin/api/security/apply', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-length': String(Buffer.byteLength(badBody)) },
      body: badBody
    });
    assert.equal(rBad.status, 400);
    assert.equal(JSON.parse(rBad.text).errorCode, 'IP_RULE_INVALID');

    const lockBody = JSON.stringify({
      ipAcl: { mode: 'allowlist', allowlist: ['203.0.113.5'], denylist: [], bypassLoopback: true }
    });
    const rLock = await rawRequest(gwPort, '/admin/api/security/apply', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-length': String(Buffer.byteLength(lockBody)) },
      body: lockBody
    });
    assert.equal(rLock.status, 409);
    assert.equal(JSON.parse(rLock.text).errorCode, 'IP_ACL_SELF_LOCKOUT');
  });

  await test('热应用黑名单即时踢断活跃 WebSocket、拦截 HTTP/WS 与代理 /healthz，且保留直连回环 /healthz；超时未确认自动回滚', async () => {
    // 1) Open an active WebSocket from client 203.0.113.55
    const wsClient = await rawWsHandshake(gwPort, '/ws', {
      Authorization: 'Bearer IpAcl-Strong-Token#2026',
      'X-Forwarded-For': '203.0.113.55'
    });
    assert.equal(wsClient.status, 101);
    let wsClosed = false;
    const wsClosePromise = new Promise((resolve) => {
      wsClient.socket.once('close', () => {
        wsClosed = true;
        resolve();
      });
    });

    // 2) Hot-apply denylist blocking 203.0.113.55 (admin is 198.51.100.10, allowed)
    const applyBody = JSON.stringify({
      ipAcl: { mode: 'denylist', allowlist: [], denylist: ['203.0.113.55'], bypassLoopback: true }
    });
    const applyRes = await rawRequest(gwPort, '/admin/api/security/apply', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-length': String(Buffer.byteLength(applyBody)) },
      body: applyBody
    });
    assert.equal(applyRes.status, 200);
    const aj = JSON.parse(applyRes.text);
    assert.equal(aj.ok, true);
    assert.equal(aj.kickedWsCount, 1);
    assert.ok(aj.pendingConfirm && aj.pendingConfirm.token);

    // Active WS must be terminated immediately
    await Promise.race([wsClosePromise, new Promise((_, rej) => setTimeout(() => rej(new Error('WS was not kicked')), 1000))]);
    assert.equal(wsClosed, true);

    // Blocked IP is denied on HTTP, proxied /healthz, AND new WS upgrade
    const rBlockedHttp = await rawRequest(gwPort, '/healthz', { headers: { 'x-forwarded-for': '203.0.113.55' } });
    assert.equal(rBlockedHttp.status, 403);
    assert.equal(JSON.parse(rBlockedHttp.text).errorCode, 'IP_ACCESS_DENIED');

    const rBlockedWs = await rawWsHandshake(gwPort, '/ws', {
      Authorization: 'Bearer IpAcl-Strong-Token#2026',
      'X-Forwarded-For': '203.0.113.55'
    });
    rBlockedWs.socket.destroy();
    assert.equal(rBlockedWs.status, 403);

    // True direct loopback /healthz (no XFF) still succeeds!
    const rLocalHealth = await rawRequest(gwPort, '/healthz');
    assert.equal(rLocalHealth.status, 200);

    // 3) Do NOT confirm: wait > 250ms and verify automatic rollback restores mode='off'
    await new Promise((r) => setTimeout(r, 420));
    assert.equal(app.ipAclManager.getPendingConfirmation(), null);
    assert.equal(app.ipAclManager.getConfig().mode, 'off');

    const rAfterRollback = await rawRequest(gwPort, '/healthz', { headers: { 'x-forwarded-for': '203.0.113.55' } });
    assert.equal(rAfterRollback.status, 200);
  });

  await test('热应用后调用 /confirm 永久锁定新规则，不会触发自动回滚', async () => {
    const applyBody = JSON.stringify({
      ipAcl: { mode: 'allowlist', allowlist: ['198.51.100.10/32'], denylist: [], bypassLoopback: true }
    });
    const applyRes = await rawRequest(gwPort, '/admin/api/security/apply', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-length': String(Buffer.byteLength(applyBody)) },
      body: applyBody
    });
    assert.equal(applyRes.status, 200);
    const token = JSON.parse(applyRes.text).pendingConfirm.token;

    const confBody = JSON.stringify({ token });
    const confRes = await rawRequest(gwPort, '/admin/api/security/confirm', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-length': String(Buffer.byteLength(confBody)) },
      body: confBody
    });
    assert.equal(confRes.status, 200);
    assert.equal(JSON.parse(confRes.text).confirmed, true);

    await new Promise((r) => setTimeout(r, 350));
    assert.equal(app.ipAclManager.getConfig().mode, 'allowlist');
    const persisted = JSON.parse(fs.readFileSync(process.env.GATEWAY_CONFIG_FILE, 'utf8'));
    assert.equal(persisted.ipAcl.mode, 'allowlist');
    assert.deepEqual(persisted.ipAcl.allowlist, ['198.51.100.10/32']);
  });

  await test('热应用后调用 /rollback 立即回滚内存与持久化配置', async () => {
    const applyBody = JSON.stringify({
      ipAcl: { mode: 'both', allowlist: ['198.51.100.10/32'], denylist: ['198.51.100.99'], bypassLoopback: true }
    });
    const applyRes = await rawRequest(gwPort, '/admin/api/security/apply', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-length': String(Buffer.byteLength(applyBody)) },
      body: applyBody
    });
    assert.equal(applyRes.status, 200);
    const token = JSON.parse(applyRes.text).pendingConfirm.token;
    assert.equal(app.ipAclManager.getConfig().mode, 'both');

    const rbBody = JSON.stringify({ token });
    const rbRes = await rawRequest(gwPort, '/admin/api/security/rollback', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-length': String(Buffer.byteLength(rbBody)) },
      body: rbBody
    });
    assert.equal(rbRes.status, 200);
    assert.equal(JSON.parse(rbRes.text).rolledBack, true);
    assert.equal(app.ipAclManager.getConfig().mode, 'allowlist');
    const persisted = JSON.parse(fs.readFileSync(process.env.GATEWAY_CONFIG_FILE, 'utf8'));
    assert.equal(persisted.ipAcl.mode, 'allowlist');
  });
} finally {
  if (app && app.ipAclManager) app.ipAclManager.dispose();
  for (const s of upstreamSockets) { try { s.destroy(); } catch {} }
  await closeServer(app && app.server);
  await closeServer(mockUpstream);
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

console.log('\n────────────────────────────────────────');
console.log(
  fail === 0
    ? `✅ ip-acl-and-trust-boundary 全部通过（${pass}/${pass + fail}）`
    : `❌ ip-acl-and-trust-boundary 失败：${fail} 项`
);
process.exit(fail === 0 ? 0 : 1);
