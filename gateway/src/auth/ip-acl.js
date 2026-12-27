'use strict';

/**
 * IP Access Control List (IP ACL) engine with:
 *   - Modes: 'off' | 'denylist' | 'allowlist' | 'both' (Deny always overrides Allow)
 *   - Native net.BlockList IPv4/IPv6 + CIDR matching
 *   - Direct-loopback escape hatch (never triggered by proxied/forwarded traffic)
 *   - Emergency Break-Glass env overrides (IP_ACL_MODE / IP_ALLOWLIST / IP_DENYLIST / IP_ALLOWLIST_EMERGENCY)
 *   - Dry-run self-lockout detection
 *   - 60-second confirmation & automatic rollback state machine
 */

const crypto = require('crypto');
const trustBoundary = require('./trust-boundary');

const VALID_ACL_MODES = new Set(['off', 'denylist', 'allowlist', 'both']);
const DEFAULT_CONFIRM_TIMEOUT_MS = 60 * 1000;

function normalizeAclMode(raw) {
  const v = String(raw ?? 'off').trim().toLowerCase();
  return VALID_ACL_MODES.has(v) ? v : 'off';
}

function compileAclConfig(input = {}) {
  const mode = normalizeAclMode(input.mode);
  const allowCompiled = trustBoundary.compileIpRules(input.allowlist);
  const denyCompiled = trustBoundary.compileIpRules(input.denylist);
  const emergencyCompiled = trustBoundary.compileIpRules(input.emergencyAllowlist);
  const bypassLoopback = input.bypassLoopback !== false;

  return {
    mode,
    allowlist: allowCompiled.valid,
    denylist: denyCompiled.valid,
    emergencyAllowlist: emergencyCompiled.valid,
    bypassLoopback,
    invalidAllow: allowCompiled.invalid,
    invalidDeny: denyCompiled.invalid,
    invalidEmergency: emergencyCompiled.invalid,
    _allowList: allowCompiled.blockList,
    _denyList: denyCompiled.blockList,
    _emergencyList: emergencyCompiled.blockList
  };
}

/**
 * Pure evaluation of an IP ACL policy against a resolved IP diagnostic object.
 *
 * Precedence:
 *   1. mode === 'off' => allow (reason: 'acl_off')
 *   2. emergencyAllowlist match => allow (reason: 'emergency_allowlist')
 *   3. bypassLoopback && direct true loopback (no proxy hop) => allow (reason: 'direct_loopback_bypass')
 *   4. denylist match (in 'denylist' or 'both') => DENY (reason: 'denylist_match')  [Deny > Allow]
 *   5. allowlist check (in 'allowlist' or 'both'):
 *        - match => allow (reason: 'allowlist_match')
 *        - no match => DENY (reason: 'not_in_allowlist')
 *   6. default (in 'denylist' mode when not matched) => allow (reason: 'denylist_pass')
 */
function evaluateAclForIp(compiledAcl, clientIp, { isDirectLoopback = false } = {}) {
  if (!compiledAcl || compiledAcl.mode === 'off') {
    return { allowed: true, reason: 'acl_off', clientIp };
  }

  const normIp = trustBoundary.normalizeIp(clientIp);

  if (compiledAcl.emergencyAllowlist.length > 0 && normIp && trustBoundary.matchBlockList(compiledAcl._emergencyList, normIp)) {
    return { allowed: true, reason: 'emergency_allowlist', clientIp: normIp };
  }

  if (compiledAcl.bypassLoopback && isDirectLoopback) {
    return { allowed: true, reason: 'direct_loopback_bypass', clientIp: normIp || clientIp };
  }

  if (!normIp) {
    // Unknown/unparseable IP: fail-closed in allowlist/both modes
    if (compiledAcl.mode === 'allowlist' || compiledAcl.mode === 'both') {
      return { allowed: false, reason: 'unknown_ip_denied', clientIp: clientIp || 'unknown' };
    }
    return { allowed: true, reason: 'denylist_pass', clientIp: clientIp || 'unknown' };
  }

  // Deny ALWAYS overrides Allow when active
  if ((compiledAcl.mode === 'denylist' || compiledAcl.mode === 'both') && compiledAcl.denylist.length > 0) {
    if (trustBoundary.matchBlockList(compiledAcl._denyList, normIp)) {
      return { allowed: false, reason: 'denylist_match', clientIp: normIp };
    }
  }

  if (compiledAcl.mode === 'allowlist' || compiledAcl.mode === 'both') {
    if (compiledAcl.allowlist.length > 0 && trustBoundary.matchBlockList(compiledAcl._allowList, normIp)) {
      return { allowed: true, reason: 'allowlist_match', clientIp: normIp };
    }
    return { allowed: false, reason: 'not_in_allowlist', clientIp: normIp };
  }

  return { allowed: true, reason: 'denylist_pass', clientIp: normIp };
}

/**
 * Determine whether moving from prev to next policy can tighten access or alter client IP resolution while ACL is active.
 */
function requiresConfirmation(prevState, nextState) {
  const prev = prevState || {};
  const next = nextState || {};

  // 1. IP ACL triggers (active when nextAcl.mode !== 'off')
  const nextAcl = next.ipAcl;
  const prevAcl = prev.ipAcl;
  if (nextAcl && nextAcl.mode !== 'off') {
    // Turning ACL on from off, or switching to stricter mode
    if (!prevAcl || prevAcl.mode !== nextAcl.mode) return true;

    // Changing allowlist/denylist rules or loopback bypass
    if (prevAcl.bypassLoopback !== nextAcl.bypassLoopback) return true;
    if (JSON.stringify(prevAcl.allowlist) !== JSON.stringify(nextAcl.allowlist)) return true;
    if (JSON.stringify(prevAcl.denylist) !== JSON.stringify(nextAcl.denylist)) return true;

    // Changing proxy/real-IP settings while ACL is active could change resolved client IP
    if (Boolean(prev.trustProxy) !== Boolean(next.trustProxy)) return true;
    if (String(prev.clientIpHeader || 'x-forwarded-for') !== String(next.clientIpHeader || 'x-forwarded-for')) return true;
    if (JSON.stringify(prev.trustedProxies || []) !== JSON.stringify(next.trustedProxies || [])) return true;
  }

  // 2. Origin Verify triggers (enabling or modifying header/secret/bypassLoopback while enabled)
  const nextOv = next.originVerify;
  const prevOv = prev.originVerify || {};
  if (nextOv && Boolean(nextOv.enabled)) {
    if (!prevOv.enabled) return true;
    if (String(prevOv.header || 'x-origin-secret') !== String(nextOv.header || 'x-origin-secret')) return true;
    if (String(prevOv.secret || '') !== String(nextOv.secret || '')) return true;
    if ((prevOv.bypassLoopback !== false) !== (nextOv.bypassLoopback !== false)) return true;
  }

  return false;
}

function createIpAclManager(initialConfig = {}) {
  let activeAcl = compileAclConfig(initialConfig);
  let pendingChange = null; // { token, createdAt, expiresAt, timeoutMs, previousSnapshot, timer, onAutoRollback }

  function clearPendingTimer() {
    if (pendingChange && pendingChange.timer) {
      clearTimeout(pendingChange.timer);
      pendingChange.timer = null;
    }
  }

  function configure(nextConfig = {}) {
    activeAcl = compileAclConfig({
      mode: nextConfig.mode !== undefined ? nextConfig.mode : activeAcl.mode,
      allowlist: nextConfig.allowlist !== undefined ? nextConfig.allowlist : activeAcl.allowlist,
      denylist: nextConfig.denylist !== undefined ? nextConfig.denylist : activeAcl.denylist,
      emergencyAllowlist: nextConfig.emergencyAllowlist !== undefined ? nextConfig.emergencyAllowlist : activeAcl.emergencyAllowlist,
      bypassLoopback: nextConfig.bypassLoopback !== undefined ? nextConfig.bypassLoopback : activeAcl.bypassLoopback
    });
    return getConfig();
  }

  function getConfig() {
    return {
      mode: activeAcl.mode,
      allowlist: [...activeAcl.allowlist],
      denylist: [...activeAcl.denylist],
      emergencyAllowlist: [...activeAcl.emergencyAllowlist],
      bypassLoopback: activeAcl.bypassLoopback
    };
  }

  /**
   * Evaluate an incoming request against the active trust-boundary + IP ACL policy.
   */
  function evaluateRequest(req, { trustConfig = null, aclConfig = null } = {}) {
    const diag = trustBoundary.inspectClientIp(req, trustConfig);
    const compiled = aclConfig ? compileAclConfig(aclConfig) : activeAcl;
    const verdict = evaluateAclForIp(compiled, diag.clientIp, {
      isDirectLoopback: diag.isDirectLoopback
    });
    return {
      ...verdict,
      diagnostics: diag
    };
  }

  /**
   * Evaluate a raw IP address (used for kicking already-open WebSocket connections).
   */
  function evaluateConnectedSocket({ clientIp, isDirectLoopback = false }) {
    return evaluateAclForIp(activeAcl, clientIp, { isDirectLoopback });
  }

  function armPendingConfirmation({ previousSnapshot, timeoutMs = DEFAULT_CONFIRM_TIMEOUT_MS, onAutoRollback }) {
    clearPendingTimer();
    const token = crypto.randomBytes(16).toString('hex');
    const now = Date.now();
    const effectiveTimeout = Math.max(100, Math.min(300000, Number(timeoutMs) || DEFAULT_CONFIRM_TIMEOUT_MS));
    const expiresAt = now + effectiveTimeout;

    const timer = setTimeout(() => {
      const current = pendingChange;
      if (!current || current.token !== token) return;
      pendingChange = null;
      console.warn('[ip-acl] 安全确认超时（60s），自动回滚至变更前的网络与 IP 名单配置');
      if (typeof current.onAutoRollback === 'function') {
        try {
          current.onAutoRollback(current.previousSnapshot, 'timeout');
        } catch (err) {
          console.error('[ip-acl] 自动回滚执行异常:', err && err.message);
        }
      }
    }, effectiveTimeout);
    if (timer.unref) timer.unref();

    pendingChange = {
      token,
      createdAt: now,
      expiresAt,
      timeoutMs: effectiveTimeout,
      previousSnapshot,
      timer,
      onAutoRollback
    };

    return getPendingConfirmation();
  }

  function getPendingConfirmation() {
    if (!pendingChange) return null;
    const remainingMs = Math.max(0, pendingChange.expiresAt - Date.now());
    return {
      token: pendingChange.token,
      createdAt: pendingChange.createdAt,
      expiresAt: pendingChange.expiresAt,
      timeoutSec: Math.round(pendingChange.timeoutMs / 1000),
      remainingSec: Math.ceil(remainingMs / 1000)
    };
  }

  function getPendingSnapshot() {
    return pendingChange ? pendingChange.previousSnapshot : null;
  }

  function updatePendingSnapshot(updaterFn) {
    if (!pendingChange || typeof updaterFn !== 'function') return false;
    const updated = updaterFn(pendingChange.previousSnapshot);
    if (updated && typeof updated === 'object') {
      pendingChange.previousSnapshot = updated;
    }
    return true;
  }

  function confirmPending(token) {
    if (!pendingChange) return { ok: false, reason: 'no_pending' };
    if (token && pendingChange.token !== token) {
      return { ok: false, reason: 'token_mismatch' };
    }
    clearPendingTimer();
    pendingChange = null;
    return { ok: true };
  }

  function rollbackPending(token) {
    if (!pendingChange) return { ok: false, reason: 'no_pending' };
    if (token && pendingChange.token !== token) {
      return { ok: false, reason: 'token_mismatch' };
    }
    const prev = pendingChange.previousSnapshot;
    const cb = pendingChange.onAutoRollback;
    clearPendingTimer();
    pendingChange = null;
    if (typeof cb === 'function') {
      cb(prev, 'manual');
    }
    return { ok: true, previousSnapshot: prev };
  }

  function dispose() {
    clearPendingTimer();
    pendingChange = null;
  }

  return {
    configure,
    getConfig,
    evaluateRequest,
    evaluateConnectedSocket,
    armPendingConfirmation,
    getPendingConfirmation,
    getPendingSnapshot,
    updatePendingSnapshot,
    confirmPending,
    rollbackPending,
    dispose
  };
}

module.exports = {
  VALID_ACL_MODES,
  DEFAULT_CONFIRM_TIMEOUT_MS,
  normalizeAclMode,
  compileAclConfig,
  evaluateAclForIp,
  requiresConfirmation,
  createIpAclManager
};
