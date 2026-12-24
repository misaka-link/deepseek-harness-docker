'use strict';

/**
 * DeepSeek account helper endpoints:
 *   GET/POST /account/callback          (manual OAuth callback relay)
 *   GET      /__api/account/client-version
 *   GET      /__api/account/status
 */

const fs = require('fs');
const path = require('path');
const http = require('node:http');
const paths = require('../core/paths');
const session = require('../auth/session');
const rateLimit = require('../auth/rate-limit');
const { AppError, translateServerMessage } = require('../i18n/errors');
const { negotiateLocale } = require('../i18n/negotiate');
const { readRawBody } = require('../http/body');
const { sendJson, sendError, sendRedirect } = require('../http/respond');
const { renderTemplate } = require('../http/pages');

const ACCOUNT_CALLBACK_PATH = '/account/callback';
const MCP_CALLBACK_PATH_RE = /^\/mcp\/oauth\/callback\/[0-9a-f]{64}$/;
const DEFAULT_CALLBACK_TIMEOUT_MS = 35000;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function hasValidMcpOAuthCallbackQuery(searchParams) {
  if (!searchParams) return false;
  const states = searchParams.getAll('state');
  const issList = searchParams.getAll('iss');
  const codes = searchParams.getAll('code');
  const errors = searchParams.getAll('error');
  if (states.length !== 1 || !states[0]) return false;
  if (issList.length > 1) return false;
  const hasSingleCode = codes.length === 1 && Boolean(codes[0]) && errors.length === 0;
  const hasSingleError = errors.length === 1 && Boolean(errors[0]) && codes.length === 0;
  return hasSingleCode || hasSingleError;
}

function normalizeAccountCallbackLink(link) {
  if (link !== undefined && link !== null && typeof link !== 'string') {
    return { ok: false, reason: 'invalid_url' };
  }
  const raw = typeof link === 'string' ? link.trim() : '';
  if (!raw) return { ok: false, reason: 'empty_url' };
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: 'invalid_url' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'invalid_protocol' };
  }
  if (url.username || url.password) {
    return { ok: false, reason: 'credentials_not_allowed' };
  }
  if (/^https?:\/\/(?:\[[^\]]+\]|[^/:?#]+):0+(?:\/|\?|#|$)/i.test(raw)) {
    return { ok: false, reason: 'invalid_port' };
  }
  const hasExplicitPort = /^https?:\/\/(?:\[[^\]]+\]|[^/:?#]+):[0-9]+(?:\/|\?|#|$)/i.test(raw);
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  const portNum = Number(port);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return { ok: false, reason: 'invalid_port' };
  }
  if (url.pathname === '/oauth/callback') {
    const codes = url.searchParams.getAll('code');
    const states = url.searchParams.getAll('state');
    if (codes.length !== 1 || !codes[0] || states.length !== 1 || !states[0]) {
      return { ok: false, reason: 'missing_code_or_state' };
    }
    const hostname = LOOPBACK_HOSTS.has(url.hostname) ? url.hostname : 'localhost';
    const result = {
      ok: true,
      query: url.search,
      host: `${hostname}:${portNum}`
    };
    // RFC 6797 §8.3: 浏览器对 localhost 启用 HSTS 时会将 http://localhost:80/... 升级为
    // 无显式端口的 https://localhost/...（与 https://localhost:443 归一结果外观相同）。
    if (url.protocol === 'https:' && !hasExplicitPort && portNum === 443) {
      result.altHost = `${hostname}:80`;
    }
    return result;
  }

  if (MCP_CALLBACK_PATH_RE.test(url.pathname)) {
    if (!hasValidMcpOAuthCallbackQuery(url.searchParams)) {
      return { ok: false, reason: 'missing_code_or_state' };
    }
    return {
      ok: true,
      kind: 'mcp',
      pathname: url.pathname,
      query: url.search,
      host: `127.0.0.1:${portNum}`
    };
  }

  return { ok: false, reason: 'invalid_path' };
}

function forwardCallbackOnce(dshPort, pathname, query, targetHost, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn, val) => {
      if (settled) return;
      settled = true;
      fn(val);
    };
    const forward = http.request(
      {
        host: '127.0.0.1',
        port: dshPort,
        path: pathname + query,
        method: 'GET',
        agent: false,
        headers: { host: targetHost, connection: 'close' }
      },
      (upstream) => {
        forward.setTimeout(5000, () => forward.destroy());
        const chunks = [];
        let totalBytes = 0;
        upstream.on('data', (chunk) => {
          if (totalBytes < 8192) {
            const slice = totalBytes + chunk.length > 8192 ? chunk.subarray(0, 8192 - totalBytes) : chunk;
            chunks.push(slice);
            totalBytes += slice.length;
          }
        });
        upstream.on('error', () => {});
        upstream.on('end', () => {
          upstream.body = Buffer.concat(chunks).toString('utf8');
          done(resolve, upstream);
        });
        upstream.on('close', () => {
          if (!settled) {
            upstream.body = Buffer.concat(chunks).toString('utf8');
            done(resolve, upstream);
          }
        });
      }
    );
    forward.on('error', (err) => done(reject, err));
    forward.setTimeout(timeoutMs, () => {
      const err = new Error('callback forward timeout');
      forward.destroy(err);
      done(reject, err);
    });
    forward.end();
  });
}

function isUnhandledHostMismatchResponse(resp) {
  if (!resp) return false;
  if (resp.statusCode === 404) return true;
  if (resp.statusCode === 200) {
    const csp = String((resp.headers && resp.headers['content-security-policy']) || '');
    return !csp.includes("default-src 'none'");
  }
  return false;
}

async function handleAccountManualCallback(req, res, ctx) {
  const locale = negotiateLocale(req);
  let body = '';
  try {
    body = await readRawBody(req, { maxBytes: 8192 });
  } catch (err) {
    return sendError(res, req, err);
  }

  let link = '';
  try {
    if (String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
      const parsed = JSON.parse(body || '{}');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return sendError(res, req, new AppError('REQ_INVALID_JSON', {}, 400));
      }
      if (parsed.link !== undefined && parsed.link !== null && typeof parsed.link !== 'string') {
        return sendError(res, req, new AppError('ACCOUNT_CALLBACK_INVALID', { reason: 'invalid_url' }, 400));
      }
      link = parsed.link || '';
    } else {
      link = new URLSearchParams(body).get('link') || '';
    }
  } catch {
    return sendError(res, req, new AppError('REQ_INVALID_JSON', {}, 400));
  }

  const v = normalizeAccountCallbackLink(link);
  if (!v.ok) {
    return sendError(res, req, new AppError('ACCOUNT_CALLBACK_INVALID', { reason: v.reason }, 400));
  }

  const dshPort = (ctx.runtimeConfig && ctx.runtimeConfig.dshPort) || 3079;
  const timeoutMs =
    ctx.runtimeConfig && Number(ctx.runtimeConfig.accountCallbackTimeoutMs) > 0
      ? Number(ctx.runtimeConfig.accountCallbackTimeoutMs)
      : DEFAULT_CALLBACK_TIMEOUT_MS;
  try {
    let resp;
    let ok = false;
    if (v.kind === 'mcp') {
      // MCP OAuth 回调（/mcp/oauth/callback/<sha256>）固定校验 webServer.getOrigin() (127.0.0.1:<dshPort>)，
      // 授权成功返回 200 + 严格 CSP HTML（含 "Authorization received."）。
      resp = await forwardCallbackOnce(dshPort, v.pathname, v.query, `127.0.0.1:${dshPort}`, timeoutMs);
      const csp = String((resp.headers && resp.headers['content-security-policy']) || '');
      ok =
        resp.statusCode === 200 &&
        csp.includes("default-src 'none'") &&
        String(resp.body || '').includes('Authorization received.');
    } else {
      // DSH 0.2.3+ 账号回调路由要求请求 Host 与发起登录时的 loopback origin 一致，
      // 且仅在授权兑换成功时返回 302（失败页返回带严格 CSP 的 200 HTML，取消返回 204）。
      const targetPathname = v.pathname || '/oauth/callback';
      const candidateHosts = v.altHost
        ? (session.isSecureRequest(req) ? [v.host, v.altHost] : [v.altHost, v.host])
        : [v.host];

      resp = await forwardCallbackOnce(dshPort, targetPathname, v.query, candidateHosts[0], timeoutMs);
      if (candidateHosts.length > 1 && isUnhandledHostMismatchResponse(resp)) {
        resp = await forwardCallbackOnce(dshPort, targetPathname, v.query, candidateHosts[1], timeoutMs);
      }
      ok = resp.statusCode >= 300 && resp.statusCode < 400;
    }
    const message = ok
      ? translateServerMessage(locale, 'ACCOUNT_CALLBACK_SUCCESS')
      : translateServerMessage(locale, 'ACCOUNT_CALLBACK_REJECTED');
    return sendJson(res, ok ? 200 : 502, {
      ok,
      status: resp.statusCode,
      ...(ok ? {} : { errorCode: 'ACCOUNT_CALLBACK_REJECTED', params: {}, error: message }),
      message
    });
  } catch {
    return sendError(res, req, new AppError('ACCOUNT_CALLBACK_FORWARD_FAILED', { status: 502 }, 502));
  }
}

async function handleAccountCallbackRoute(req, res, ctx) {
  const authRes = session.authenticateRequestWithRateLimit(req, rateLimit);
  if (authRes.rateLimited) {
    if (!res.headersSent) {
      res.setHeader('Retry-After', String(authRes.retryAfterSec || 60));
    }
    return sendError(res, req, new AppError('AUTH_RATE_LIMITED', { retryAfterSec: authRes.retryAfterSec }, 429));
  }
  if (!authRes.ok) {
    if (req.method === 'GET') {
      return sendRedirect(res, '/login?redirect=' + encodeURIComponent(req.url || ACCOUNT_CALLBACK_PATH));
    }
    return sendError(res, req, new AppError('AUTH_REQUIRED', {}, 401));
  }

  if (req.method === 'GET') {
    return renderTemplate(req, res, 'account-callback', {}, 200, {
      runtimeConfig: ctx.runtimeConfig,
      capabilities: ctx.capabilities
    });
  }
  if (req.method === 'POST') {
    return handleAccountManualCallback(req, res, ctx);
  }
  return sendError(res, req, new AppError('NOT_FOUND', {}, 404, 'NOT_FOUND'));
}

function handleAccountClientVersion(req, res, ctx = null) {
  const liveVer =
    ctx && ctx.dshManager && typeof ctx.dshManager.getCurrentVersion === 'function'
      ? ctx.dshManager.getCurrentVersion()
      : null;
  if (liveVer && liveVer !== 'unknown') {
    return sendJson(res, 200, { version: liveVer });
  }
  const liveCoreParent = process.env.DSH_TEST_CORE_PARENT || '/usr/local/lib/node_modules/@deepseek-ai';
  const candidates = [
    path.join(liveCoreParent, 'dsh', 'package.json'),
    '/usr/local/lib/node_modules/@deepseek-ai/dsh/package.json',
    '/app/node_modules/@deepseek-ai/dsh/package.json'
  ];
  let version = null;
  for (const p of candidates) {
    try {
      version = JSON.parse(fs.readFileSync(p, 'utf8')).version || null;
    } catch {}
    if (version) break;
  }
  return sendJson(res, 200, { version });
}

function handleAccountStatus(req, res) {
  const candidates = [
    path.join(paths.getDshDir(), '.credentials.yaml'),
    process.env.DSH_HOME ? path.join(process.env.DSH_HOME, '.credentials.yaml') : null,
    path.join(paths.LEGACY_ROOT_DSH_DIR, '.credentials.yaml'),
    '/home/node/.dsh/.credentials.yaml'
  ].filter(Boolean);

  const uniqueCandidates = [...new Set(candidates)];
  let signedIn = false;
  let reason = null;
  for (const file of uniqueCandidates) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      signedIn = /(^|\n)\s*deepseek-account-platform\/default:/.test(text);
      reason = null;
      break;
    } catch (err) {
      reason = (err && err.code) || (err && err.message) || 'READ_ERROR';
    }
  }
  return sendJson(res, 200, { signedIn, reason });
}

module.exports = {
  ACCOUNT_CALLBACK_PATH,
  MCP_CALLBACK_PATH_RE,
  hasValidMcpOAuthCallbackQuery,
  normalizeAccountCallbackLink,
  handleAccountCallbackRoute,
  handleAccountClientVersion,
  handleAccountStatus
};
