'use strict';

/**
 * Origin Verification (shared-secret proxy/CDN/WAF header verification).
 *
 * Ensures incoming requests arrived through an authorized upstream CDN, WAF, or
 * reverse proxy that injects a pre-shared secret header, while allowing optional
 * direct-loopback bypass for local healthchecks and administration.
 */

const crypto = require('crypto');
const trustBoundary = require('./trust-boundary');

const DEFAULT_ORIGIN_VERIFY_HEADER = 'x-origin-secret';
const MIN_ORIGIN_SECRET_LENGTH = 8;

const FORBIDDEN_ORIGIN_VERIFY_HEADERS = new Set([
  'host',
  'cookie',
  'authorization',
  'content-type',
  'content-length',
  'origin',
  'referer',
  'user-agent',
  'accept',
  'accept-encoding',
  'accept-language',
  'connection',
  'upgrade',
  'transfer-encoding',
  'sec-websocket-key',
  'sec-websocket-version',
  'x-dsh-auth-token',
  'x-forwarded-for',
  'x-forwarded-proto',
  'x-forwarded-host',
  'x-real-ip',
  'cf-connecting-ip',
  'true-client-ip',
  'ali-cdn-real-ip',
  'eo-connecting-ip'
]);

// Ephemeral per-process key for digesting active WS origin-verify headers without storing plaintext secrets
const WS_DIGEST_KEY = crypto.randomBytes(32);

function computeOriginDigest(headerName, value) {
  if (!headerName || typeof value !== 'string' || !value) return '';
  return crypto
    .createHmac('sha256', WS_DIGEST_KEY)
    .update(`${String(headerName).toLowerCase()}\0${value}`, 'utf8')
    .digest('hex');
}

let sessionMod = null;
function getSession() {
  if (!sessionMod) {
    sessionMod = require('./session');
  }
  return sessionMod;
}

function isValidOriginVerifyHeader(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return false;
  return /^[a-z][a-z0-9-]{1,63}$/.test(v) && !FORBIDDEN_ORIGIN_VERIFY_HEADERS.has(v);
}

function normalizeOriginVerifyHeader(raw) {
  const v = String(raw || '').trim().toLowerCase();
  return isValidOriginVerifyHeader(v) ? v : DEFAULT_ORIGIN_VERIFY_HEADER;
}

function normalizeOriginVerifyConfig(input = {}, fallback = null) {
  const base = fallback || {
    enabled: false,
    header: DEFAULT_ORIGIN_VERIFY_HEADER,
    secret: '',
    bypassLoopback: true
  };
  const src = input && typeof input === 'object' ? input : {};
  const enabled = src.enabled !== undefined
    ? (src.enabled === true || src.enabled === '1' || src.enabled === 'true')
    : base.enabled;
  const header = src.header !== undefined
    ? normalizeOriginVerifyHeader(src.header)
    : base.header;
  const secret = src.secret !== undefined
    ? String(src.secret ?? '').trim()
    : base.secret;
  const bypassLoopback = src.bypassLoopback !== undefined
    ? src.bypassLoopback !== false
    : base.bypassLoopback;

  return { enabled, header, secret, bypassLoopback };
}

/**
 * Evaluate an incoming HTTP/WS request against an origin-verify configuration.
 */
function evaluateOriginVerify(config, req, opts = {}) {
  const { trustConfig = null, isDirectLoopback: providedDirectLoopback = undefined } = opts || {};
  const isDirectLoopback = providedDirectLoopback !== undefined
    ? Boolean(providedDirectLoopback)
    : Boolean(trustBoundary.inspectClientIp(req, trustConfig).isDirectLoopback);

  if (!config || !config.enabled) {
    return { allowed: true, reason: 'origin_verify_off', isDirectLoopback };
  }

  if (config.bypassLoopback !== false && isDirectLoopback) {
    return { allowed: true, reason: 'direct_loopback_bypass', isDirectLoopback };
  }

  // Fail closed if enabled without a configured secret
  if (!config.secret) {
    return { allowed: false, reason: 'origin_verify_secret_missing', isDirectLoopback };
  }

  const headerName = normalizeOriginVerifyHeader(config.header);
  const headers = (req && req.headers) || {};
  const val = headers[headerName];

  if (Array.isArray(val) || typeof val !== 'string') {
    return { allowed: false, reason: 'origin_verify_mismatch', isDirectLoopback };
  }

  const trimmed = val.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'origin_verify_mismatch', isDirectLoopback };
  }

  const session = getSession();
  if (session.safeEqual(trimmed, String(config.secret))) {
    return { allowed: true, reason: 'origin_verify_match', isDirectLoopback };
  }

  return { allowed: false, reason: 'origin_verify_mismatch', isDirectLoopback };
}

function createOriginVerifyManager(initialConfig = {}) {
  let active = normalizeOriginVerifyConfig(initialConfig);

  function configure(next = {}) {
    active = normalizeOriginVerifyConfig(next, active);
    return getConfig();
  }

  function getConfig() {
    return {
      enabled: Boolean(active.enabled),
      header: active.header,
      hasSecret: Boolean(active.secret),
      secretTooShort: Boolean(active.secret && active.secret.length < MIN_ORIGIN_SECRET_LENGTH),
      bypassLoopback: active.bypassLoopback !== false
    };
  }

  function getSecret() {
    return active.secret;
  }

  function evaluateRequest(req, opts = {}) {
    return evaluateOriginVerify(active, req, opts);
  }

  function fingerprintRequest(req) {
    const headerName = normalizeOriginVerifyHeader(active.header);
    const headers = (req && req.headers) || {};
    const val = headers[headerName];
    if (Array.isArray(val) || typeof val !== 'string') return '';
    const trimmed = val.trim();
    return trimmed ? computeOriginDigest(headerName, trimmed) : '';
  }

  function evaluateConnectedSocket({ isDirectLoopback = false, originVerifyDigest = '' } = {}) {
    if (!active.enabled) {
      return { allowed: true, reason: 'origin_verify_off' };
    }
    if (active.bypassLoopback !== false && isDirectLoopback) {
      return { allowed: true, reason: 'direct_loopback_bypass' };
    }
    if (!active.secret) {
      return { allowed: false, reason: 'origin_verify_secret_missing' };
    }
    if (!originVerifyDigest) {
      return { allowed: false, reason: 'origin_verify_mismatch' };
    }
    const expected = computeOriginDigest(active.header, active.secret);
    const session = getSession();
    return session.safeEqual(String(originVerifyDigest), expected)
      ? { allowed: true, reason: 'origin_verify_match' }
      : { allowed: false, reason: 'origin_verify_mismatch' };
  }

  return {
    configure,
    getConfig,
    getSecret,
    evaluateRequest,
    fingerprintRequest,
    evaluateConnectedSocket
  };
}

module.exports = {
  DEFAULT_ORIGIN_VERIFY_HEADER,
  MIN_ORIGIN_SECRET_LENGTH,
  FORBIDDEN_ORIGIN_VERIFY_HEADERS,
  isValidOriginVerifyHeader,
  normalizeOriginVerifyHeader,
  evaluateOriginVerify,
  createOriginVerifyManager
};
