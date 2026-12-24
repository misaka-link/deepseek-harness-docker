'use strict';

/**
 * IP-based authentication rate limiting with unified trust-boundary IP resolution and TTL cleanup.
 */

const trustBoundary = require('./trust-boundary');

const failedAttempts = new Map(); // ip -> { count, firstAttempt, lockedUntil, lastSeen }
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 60 * 1000;
const ATTEMPT_TTL_MS = 10 * 60 * 1000;

function setTrustProxy(value) {
  trustBoundary.setTrustProxy(value);
}

function getTrustProxy() {
  return trustBoundary.getTrustProxy();
}

function normalizeIp(raw) {
  return trustBoundary.normalizeIp(raw);
}

/**
 * Resolve client IP for rate limiting via the unified trust-boundary engine.
 * Only honors forwarded headers when trustProxy is enabled AND the direct socket peer
 * belongs to trustedProxies CIDR.
 */
function resolveClientIp(req, overrideConfig = null) {
  return trustBoundary.resolveClientIp(req, overrideConfig);
}

function checkRateLimit(clientIp) {
  const now = Date.now();
  const record = failedAttempts.get(clientIp);
  if (!record) return { allowed: true };

  if (record.lockedUntil && now < record.lockedUntil) {
    const retryAfterSec = Math.ceil((record.lockedUntil - now) / 1000);
    return {
      allowed: false,
      retryAfterSec,
      error: `登录尝试次数过多，请在 ${retryAfterSec} 秒后重试`
    };
  }

  if (record.lockedUntil && now >= record.lockedUntil) {
    failedAttempts.delete(clientIp);
    return { allowed: true };
  }

  return { allowed: true };
}

function sweepExpiredAttempts(now) {
  if (failedAttempts.size < 1000) return;
  for (const [ip, entry] of failedAttempts) {
    const expiredLock = !entry.lockedUntil || entry.lockedUntil < now;
    const stale = !entry.lastSeen || (now - entry.lastSeen) > ATTEMPT_TTL_MS;
    if (expiredLock && stale) failedAttempts.delete(ip);
  }
}

function recordAuthAttempt(clientIp, success) {
  if (success) {
    failedAttempts.delete(clientIp);
    return;
  }

  const now = Date.now();
  const record = failedAttempts.get(clientIp) || { count: 0, firstAttempt: now, lockedUntil: 0 };
  record.count += 1;
  record.lastSeen = now;

  if (record.count >= MAX_FAILED_ATTEMPTS) {
    record.lockedUntil = now + LOCKOUT_WINDOW_MS;
  }

  failedAttempts.set(clientIp, record);
  sweepExpiredAttempts(now);
}

function getRateLimitTableSize() {
  return failedAttempts.size;
}

function clearRateLimitForTest() {
  failedAttempts.clear();
}

module.exports = {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_WINDOW_MS,
  ATTEMPT_TTL_MS,
  setTrustProxy,
  getTrustProxy,
  normalizeIp,
  resolveClientIp,
  checkRateLimit,
  recordAuthAttempt,
  getRateLimitTableSize,
  clearRateLimitForTest
};
