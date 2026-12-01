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
const { AppError, translateServerMessage } = require('../i18n/errors');
const { negotiateLocale } = require('../i18n/negotiate');
const { readRawBody } = require('../http/body');
const { sendJson, sendError, sendRedirect } = require('../http/respond');
const { renderTemplate } = require('../http/pages');

const ACCOUNT_CALLBACK_PATH = '/account/callback';
const DEFAULT_CALLBACK_TIMEOUT_MS = 35000;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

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
  if (url.pathname !== '/oauth/callback') {
    return { ok: false, reason: 'invalid_path' };
  }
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

function forwardCallbackOnce(dshPort, query, targetHost, timeoutMs) {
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
        path: '/oauth/callback' + query,
        method: 'GET',
        agent: false,
        headers: { host: targetHost, connection: 'close' }
      },
      (upstream) => {
        forward.setTimeout(5000, () => forward.destroy());
        upstream.on('error', () => {});
        upstream.resume();
        done(resolve, upstream);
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
    // DSH 0.2.3+ 回调路由要求请求 Host 与发起登录时的 loopback origin 一致，
    // 且仅在授权兑换成功时返回 302（失败页返回带严格 CSP 的 200 HTML，取消返回 204）。
    // 对无显式端口的 https://localhost/... 链接，按当前请求是否 HTTPS 决定优先尝试 :443 或 :80，
    // 若上游因 Host 未命中直接放空（404 或普通 200 SPA HTML，未消费 code/state），则自动回退另一端口。
    const candidateHosts = v.altHost
      ? (session.isSecureRequest(req) ? [v.host, v.altHost] : [v.altHost, v.host])
      : [v.host];

    let resp = await forwardCallbackOnce(dshPort, v.query, candidateHosts[0], timeoutMs);
    if (candidateHosts.length > 1 && isUnhandledHostMismatchResponse(resp)) {
      resp = await forwardCallbackOnce(dshPort, v.query, candidateHosts[1], timeoutMs);
    }

    const ok = resp.statusCode >= 300 && resp.statusCode < 400;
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
  if (!session.checkRequestAuth(req)) {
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

function handleAccountClientVersion(req, res) {
  const candidates = [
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
  normalizeAccountCallbackLink,
  handleAccountCallbackRoute,
  handleAccountClientVersion,
  handleAccountStatus
};
