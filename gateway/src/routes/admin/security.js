'use strict';

/**
 * Hot-apply Network Trust-Boundary & IP Access Control Admin APIs:
 *   GET  ${ADMIN_PATH}/api/security/network   - Read config, live IP diagnostics, WS stats, pending rollback state
 *   POST ${ADMIN_PATH}/api/security/preview   - Dry-run evaluate candidate proxy + IP ACL config against caller
 *   POST ${ADMIN_PATH}/api/security/apply     - Validate, block self-lockout (409), persist, hot-apply, kick blocked WS, arm 60s rollback
 *   POST ${ADMIN_PATH}/api/security/confirm   - Confirm pending rule change and cancel rollback timer
 *   POST ${ADMIN_PATH}/api/security/rollback  - Immediately roll back pending unconfirmed rule change
 */

const trustBoundary = require('../../auth/trust-boundary');
const {
  DEFAULT_CONFIRM_TIMEOUT_MS,
  normalizeAclMode,
  compileAclConfig,
  evaluateAclForIp,
  requiresConfirmation
} = require('../../auth/ip-acl');
const gatewayConfig = require('../../config/gateway-config');
const { AppError } = require('../../i18n/errors');
const { readJsonBody } = require('../../http/body');
const { sendJson } = require('../../http/respond');

function resolveConfirmTimeoutMs() {
  const raw = Number(process.env.DSH_IP_ACL_CONFIRM_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw >= 100 && raw <= 300000) return raw;
  return DEFAULT_CONFIRM_TIMEOUT_MS;
}

function parseCandidateSecurityPayload(body, runtimeConfig) {
  const src = runtimeConfig.configSource || {};
  const inputAcl = body && body.ipAcl && typeof body.ipAcl === 'object' ? body.ipAcl : {};

  // Respect env-locked overrides while parsing user-submitted candidate fields
  const trustProxy = src.trustProxy === 'env'
    ? Boolean(runtimeConfig.trustProxy)
    : (body.trustProxy !== undefined
      ? (body.trustProxy === true || body.trustProxy === '1' || body.trustProxy === 'true')
      : Boolean(runtimeConfig.trustProxy));

  const rawTrustedProxies = src.trustedProxies === 'env'
    ? runtimeConfig.trustedProxies
    : (body.trustedProxies !== undefined ? body.trustedProxies : runtimeConfig.trustedProxies);
  const compiledProxies = trustBoundary.compileIpRules(rawTrustedProxies);

  const clientIpHeader = src.clientIpHeader === 'env'
    ? runtimeConfig.clientIpHeader
    : (body.clientIpHeader !== undefined
      ? trustBoundary.normalizeClientIpHeader(body.clientIpHeader)
      : runtimeConfig.clientIpHeader);

  const aclMode = src.ipAclMode === 'env'
    ? runtimeConfig.ipAcl.mode
    : (inputAcl.mode !== undefined ? normalizeAclMode(inputAcl.mode) : runtimeConfig.ipAcl.mode);

  const rawAllow = src.ipAllowlist === 'env'
    ? runtimeConfig.ipAcl.allowlist
    : (inputAcl.allowlist !== undefined ? inputAcl.allowlist : runtimeConfig.ipAcl.allowlist);
  const compiledAllow = trustBoundary.compileIpRules(rawAllow);

  const rawDeny = src.ipDenylist === 'env'
    ? runtimeConfig.ipAcl.denylist
    : (inputAcl.denylist !== undefined ? inputAcl.denylist : runtimeConfig.ipAcl.denylist);
  const compiledDeny = trustBoundary.compileIpRules(rawDeny);

  const bypassLoopback = inputAcl.bypassLoopback !== undefined
    ? Boolean(inputAcl.bypassLoopback)
    : runtimeConfig.ipAcl.bypassLoopback !== false;

  const invalidEntries = [
    ...compiledProxies.invalid.map((e) => ({ field: 'trustedProxies', ...e })),
    ...compiledAllow.invalid.map((e) => ({ field: 'allowlist', ...e })),
    ...compiledDeny.invalid.map((e) => ({ field: 'denylist', ...e }))
  ];

  const candidateTrust = trustBoundary.buildTrustConfig({
    trustProxy,
    trustedProxies: compiledProxies.valid,
    clientIpHeader
  });

  const candidateAcl = compileAclConfig({
    mode: aclMode,
    allowlist: compiledAllow.valid,
    denylist: compiledDeny.valid,
    emergencyAllowlist: runtimeConfig.ipAcl.emergencyAllowlist || [],
    bypassLoopback
  });

  return {
    invalidEntries,
    candidateTrust,
    candidateAcl,
    normalized: {
      trustProxy,
      trustedProxies: compiledProxies.valid,
      clientIpHeader,
      ipAcl: {
        mode: aclMode,
        allowlist: compiledAllow.valid,
        denylist: compiledDeny.valid,
        emergencyAllowlist: [...(runtimeConfig.ipAcl.emergencyAllowlist || [])],
        bypassLoopback
      }
    }
  };
}

function snapshotCurrentSecurity(runtimeConfig) {
  return {
    trustProxy: Boolean(runtimeConfig.trustProxy),
    trustedProxies: [...(runtimeConfig.trustedProxies || [])],
    clientIpHeader: runtimeConfig.clientIpHeader || 'x-forwarded-for',
    ipAcl: {
      mode: runtimeConfig.ipAcl ? runtimeConfig.ipAcl.mode : 'off',
      allowlist: [...((runtimeConfig.ipAcl && runtimeConfig.ipAcl.allowlist) || [])],
      denylist: [...((runtimeConfig.ipAcl && runtimeConfig.ipAcl.denylist) || [])],
      emergencyAllowlist: [...((runtimeConfig.ipAcl && runtimeConfig.ipAcl.emergencyAllowlist) || [])],
      bypassLoopback: runtimeConfig.ipAcl ? runtimeConfig.ipAcl.bypassLoopback !== false : true
    }
  };
}

function applySecuritySnapshotToRuntime(snapshot, { runtimeConfig, ipAclManager, wsTracker }) {
  runtimeConfig.trustProxy = Boolean(snapshot.trustProxy);
  runtimeConfig.trustedProxies = [...(snapshot.trustedProxies || [])];
  runtimeConfig.clientIpHeader = snapshot.clientIpHeader || 'x-forwarded-for';
  runtimeConfig.ipAcl = {
    mode: snapshot.ipAcl.mode,
    allowlist: [...(snapshot.ipAcl.allowlist || [])],
    denylist: [...(snapshot.ipAcl.denylist || [])],
    emergencyAllowlist: [...(snapshot.ipAcl.emergencyAllowlist || [])],
    bypassLoopback: snapshot.ipAcl.bypassLoopback !== false
  };

  trustBoundary.configureTrustBoundary({
    trustProxy: runtimeConfig.trustProxy,
    trustedProxies: runtimeConfig.trustedProxies,
    clientIpHeader: runtimeConfig.clientIpHeader
  });

  if (ipAclManager && typeof ipAclManager.configure === 'function') {
    ipAclManager.configure(runtimeConfig.ipAcl);
  }

  let wsKick = { disconnectedCount: 0, remainingCount: 0 };
  if (wsTracker && typeof wsTracker.disconnectBlocked === 'function' && ipAclManager) {
    wsKick = wsTracker.disconnectBlocked((entry) => ipAclManager.evaluateConnectedSocket(entry));
  }
  return wsKick;
}

function persistSecuritySnapshot(snapshot, runtimeConfig) {
  const src = runtimeConfig.configSource || {};
  const patch = {};
  if (src.trustProxy !== 'env') patch.trustProxy = Boolean(snapshot.trustProxy);
  if (src.trustedProxies !== 'env') patch.trustedProxies = [...(snapshot.trustedProxies || [])];
  if (src.clientIpHeader !== 'env') patch.clientIpHeader = snapshot.clientIpHeader || 'x-forwarded-for';

  const ipAclPatch = {
    bypassLoopback: snapshot.ipAcl.bypassLoopback !== false
  };
  if (src.ipAclMode !== 'env') ipAclPatch.mode = snapshot.ipAcl.mode;
  if (src.ipAllowlist !== 'env') ipAclPatch.allowlist = [...(snapshot.ipAcl.allowlist || [])];
  if (src.ipDenylist !== 'env') ipAclPatch.denylist = [...(snapshot.ipAcl.denylist || [])];
  patch.ipAcl = ipAclPatch;

  return gatewayConfig.mergeSaveGatewayConfig(patch);
}

const routes = [
  {
    method: 'GET',
    path: '/api/security/network',
    handler({ req, res, runtimeConfig, ipAclManager, wsTracker }) {
      const tbCfg = trustBoundary.getTrustBoundaryConfig();
      const aclCfg = ipAclManager ? ipAclManager.getConfig() : runtimeConfig.ipAcl;
      const diagnostics = trustBoundary.inspectClientIp(req);
      const src = runtimeConfig.configSource || {};

      return sendJson(res, 200, {
        ok: true,
        trustProxy: tbCfg.trustProxy,
        trustedProxies: tbCfg.trustedProxies,
        effectiveTrustedProxies: tbCfg.effectiveTrustedProxies,
        defaultTrustedProxies: [...trustBoundary.DEFAULT_TRUSTED_PROXIES],
        clientIpHeader: tbCfg.clientIpHeader,
        ipAcl: aclCfg,
        configSource: {
          trustProxy: src.trustProxy || 'default',
          trustedProxies: src.trustedProxies || 'default',
          clientIpHeader: src.clientIpHeader || 'default',
          ipAclMode: src.ipAclMode || 'default',
          ipAllowlist: src.ipAllowlist || 'default',
          ipDenylist: src.ipDenylist || 'default',
          ipEmergencyAllowlist: src.ipEmergencyAllowlist || 'default'
        },
        diagnostics,
        ws: wsTracker ? wsTracker.getStats() : { activeCount: 0 },
        pendingConfirm: ipAclManager ? ipAclManager.getPendingConfirmation() : null
      });
    }
  },
  {
    method: 'POST',
    path: '/api/security/preview',
    async handler({ req, res, runtimeConfig }) {
      const body = await readJsonBody(req);
      const parsed = parseCandidateSecurityPayload(body, runtimeConfig);
      const diagnostics = trustBoundary.inspectClientIp(req, parsed.candidateTrust);
      const verdict = evaluateAclForIp(parsed.candidateAcl, diagnostics.clientIp, {
        isDirectLoopback: diagnostics.isDirectLoopback
      });

      return sendJson(res, 200, {
        ok: true,
        valid: parsed.invalidEntries.length === 0,
        invalidEntries: parsed.invalidEntries,
        diagnostics,
        verdict: {
          allowed: verdict.allowed,
          reason: verdict.reason,
          wouldSelfLockout: !verdict.allowed
        }
      });
    }
  },
  {
    method: 'POST',
    path: '/api/security/apply',
    async handler({ req, res, runtimeConfig, ipAclManager, wsTracker }) {
      const body = await readJsonBody(req);
      const parsed = parseCandidateSecurityPayload(body, runtimeConfig);

      if (parsed.invalidEntries.length > 0) {
        const entries = parsed.invalidEntries.slice(0, 5).map((e) => e.raw).join(', ');
        throw new AppError('IP_RULE_INVALID', { entries }, 400);
      }

      // Dry-run anti-lockout check against the calling administrator's request
      const diagnostics = trustBoundary.inspectClientIp(req, parsed.candidateTrust);
      const verdict = evaluateAclForIp(parsed.candidateAcl, diagnostics.clientIp, {
        isDirectLoopback: diagnostics.isDirectLoopback
      });
      if (!verdict.allowed) {
        throw new AppError('IP_ACL_SELF_LOCKOUT', { ip: diagnostics.clientIp }, 409);
      }

      const previousSnapshot = snapshotCurrentSecurity(runtimeConfig);
      const nextSnapshot = parsed.normalized;
      const needConfirm = requiresConfirmation(previousSnapshot, nextSnapshot);

      // Persist first; fail cleanly if disk is unwritable
      const saved = persistSecuritySnapshot(nextSnapshot, runtimeConfig);
      if (!saved.ok) {
        throw new AppError('CONFIG_PERSIST_FAILED', {}, 500);
      }

      const wsKick = applySecuritySnapshotToRuntime(nextSnapshot, {
        runtimeConfig,
        ipAclManager,
        wsTracker
      });

      let pendingConfirm = null;
      if (ipAclManager) {
        if (needConfirm) {
          const timeoutMs = resolveConfirmTimeoutMs();
          pendingConfirm = ipAclManager.armPendingConfirmation({
            previousSnapshot,
            timeoutMs,
            onAutoRollback: (prevSnap, reason) => {
              applySecuritySnapshotToRuntime(prevSnap, { runtimeConfig, ipAclManager, wsTracker });
              persistSecuritySnapshot(prevSnap, runtimeConfig);
              console.log(`[ip-acl] 已完成配置回滚（触发原因: ${reason}）`);
            }
          });
        } else {
          // Non-tightening change (e.g. disabling ACL): clear any stale rollback timer
          ipAclManager.confirmPending();
        }
      }

      console.log(
        `[ip-acl] 已热应用网络与访问控制配置: trustProxy=${nextSnapshot.trustProxy} header=${nextSnapshot.clientIpHeader} mode=${nextSnapshot.ipAcl.mode} allow=${nextSnapshot.ipAcl.allowlist.length} deny=${nextSnapshot.ipAcl.denylist.length} kickedWs=${wsKick.disconnectedCount}`
      );

      return sendJson(res, 200, {
        ok: true,
        kickedWsCount: wsKick.disconnectedCount,
        activeWsCount: wsKick.remainingCount,
        pendingConfirm,
        diagnostics: trustBoundary.inspectClientIp(req),
        trustProxy: nextSnapshot.trustProxy,
        trustedProxies: nextSnapshot.trustedProxies,
        effectiveTrustedProxies: trustBoundary.getTrustBoundaryConfig().effectiveTrustedProxies,
        clientIpHeader: nextSnapshot.clientIpHeader,
        ipAcl: ipAclManager ? ipAclManager.getConfig() : nextSnapshot.ipAcl
      });
    }
  },
  {
    method: 'POST',
    path: '/api/security/confirm',
    async handler({ req, res, ipAclManager }) {
      const body = await readJsonBody(req, { allowEmpty: true });
      const token = body && typeof body.token === 'string' ? body.token.trim() : '';
      const result = ipAclManager ? ipAclManager.confirmPending(token || undefined) : { ok: false, reason: 'no_pending' };
      if (!result.ok) {
        throw new AppError('IP_ACL_CONFIRM_INVALID', {}, 409);
      }
      return sendJson(res, 200, { ok: true, confirmed: true });
    }
  },
  {
    method: 'POST',
    path: '/api/security/rollback',
    async handler({ req, res, runtimeConfig, ipAclManager }) {
      const body = await readJsonBody(req, { allowEmpty: true });
      const token = body && typeof body.token === 'string' ? body.token.trim() : '';
      const result = ipAclManager ? ipAclManager.rollbackPending(token || undefined) : { ok: false, reason: 'no_pending' };
      if (!result.ok) {
        throw new AppError('IP_ACL_CONFIRM_INVALID', {}, 409);
      }
      return sendJson(res, 200, {
        ok: true,
        rolledBack: true,
        trustProxy: runtimeConfig.trustProxy,
        trustedProxies: runtimeConfig.trustedProxies,
        clientIpHeader: runtimeConfig.clientIpHeader,
        ipAcl: ipAclManager ? ipAclManager.getConfig() : runtimeConfig.ipAcl,
        diagnostics: trustBoundary.inspectClientIp(req)
      });
    }
  }
];

module.exports = routes;
