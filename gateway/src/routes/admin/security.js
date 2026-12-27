'use strict';

/**
 * Hot-apply Network Trust-Boundary, Origin Verify & IP Access Control Admin APIs:
 *   GET  ${ADMIN_PATH}/api/security/network   - Read config, live IP diagnostics, WS stats, pending rollback state
 *   POST ${ADMIN_PATH}/api/security/preview   - Dry-run evaluate candidate proxy + IP ACL + Origin Verify config against caller
 *   POST ${ADMIN_PATH}/api/security/apply     - Validate, block self-lockout (409), persist, hot-apply, kick blocked WS, arm 60s rollback
 *   POST ${ADMIN_PATH}/api/security/confirm   - Confirm pending rule change and cancel rollback timer
 *   POST ${ADMIN_PATH}/api/security/rollback  - Immediately roll back pending unconfirmed rule change
 */

const session = require('../../auth/session');
const trustBoundary = require('../../auth/trust-boundary');
const originVerifyMod = require('../../auth/origin-verify');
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

function parseBoolFlag(val) {
  return val === true || val === '1' || val === 'true';
}

function getRedactedOriginVerify(runtimeConfig, originVerifyManager) {
  if (originVerifyManager && typeof originVerifyManager.getConfig === 'function') {
    return originVerifyManager.getConfig();
  }
  const ov = (runtimeConfig && runtimeConfig.originVerify) || {};
  const secret = typeof ov.secret === 'string' ? ov.secret : '';
  return {
    enabled: Boolean(ov.enabled),
    header: ov.header || originVerifyMod.DEFAULT_ORIGIN_VERIFY_HEADER,
    hasSecret: Boolean(secret),
    secretTooShort: Boolean(secret && secret.length < originVerifyMod.MIN_ORIGIN_SECRET_LENGTH),
    bypassLoopback: ov.bypassLoopback !== false
  };
}

function parseCandidateSecurityPayload(body, runtimeConfig, originVerifyManager) {
  const safeBody = body && typeof body === 'object' ? body : {};
  const src = runtimeConfig.configSource || {};
  const inputAcl = safeBody.ipAcl && typeof safeBody.ipAcl === 'object' ? safeBody.ipAcl : {};
  const inputOv = safeBody.originVerify && typeof safeBody.originVerify === 'object' ? safeBody.originVerify : {};
  const currentOv = runtimeConfig.originVerify || {};

  // Respect env-locked overrides while parsing user-submitted candidate fields
  const trustProxy = src.trustProxy === 'env'
    ? Boolean(runtimeConfig.trustProxy)
    : (safeBody.trustProxy !== undefined
      ? parseBoolFlag(safeBody.trustProxy)
      : Boolean(runtimeConfig.trustProxy));

  const rawTrustedProxies = src.trustedProxies === 'env'
    ? runtimeConfig.trustedProxies
    : (safeBody.trustedProxies !== undefined ? safeBody.trustedProxies : runtimeConfig.trustedProxies);
  const compiledProxies = trustBoundary.compileIpRules(rawTrustedProxies);

  let invalidClientIpHeader = null;
  let clientIpHeader = runtimeConfig.clientIpHeader;
  if (src.clientIpHeader !== 'env' && safeBody.clientIpHeader !== undefined) {
    if (
      typeof trustBoundary.isValidClientIpHeaderName === 'function' &&
      !trustBoundary.isValidClientIpHeaderName(safeBody.clientIpHeader)
    ) {
      invalidClientIpHeader = String(safeBody.clientIpHeader ?? '');
    } else {
      clientIpHeader = trustBoundary.normalizeClientIpHeader(safeBody.clientIpHeader);
    }
  }

  const healthzPublicMinimal = src.healthzPublicMinimal === 'env'
    ? Boolean(runtimeConfig.healthzPublicMinimal)
    : (safeBody.healthzPublicMinimal !== undefined
      ? parseBoolFlag(safeBody.healthzPublicMinimal)
      : Boolean(runtimeConfig.healthzPublicMinimal));

  let invalidCookieSameSite = false;
  let cookieSameSite = session.normalizeCookieSameSite(runtimeConfig.cookieSameSite);
  if (src.cookieSameSite !== 'env' && safeBody.cookieSameSite !== undefined) {
    const rawSameSite = String(safeBody.cookieSameSite ?? '').trim().toLowerCase();
    if (rawSameSite !== 'strict' && rawSameSite !== 'lax') {
      invalidCookieSameSite = true;
    } else {
      cookieSameSite = rawSameSite;
    }
  }

  const wsTrustForwardedHost = src.wsTrustForwardedHost === 'env'
    ? Boolean(runtimeConfig.wsTrustForwardedHost)
    : (safeBody.wsTrustForwardedHost !== undefined
      ? parseBoolFlag(safeBody.wsTrustForwardedHost)
      : Boolean(runtimeConfig.wsTrustForwardedHost));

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

  const ovEnabled = src.originVerifyEnabled === 'env'
    ? Boolean(currentOv.enabled)
    : (inputOv.enabled !== undefined
      ? parseBoolFlag(inputOv.enabled)
      : Boolean(currentOv.enabled));

  let invalidOriginVerifyHeader = null;
  let ovHeader = currentOv.header || originVerifyMod.DEFAULT_ORIGIN_VERIFY_HEADER;
  if (src.originVerifyHeader !== 'env' && inputOv.header !== undefined) {
    if (!originVerifyMod.isValidOriginVerifyHeader(inputOv.header)) {
      invalidOriginVerifyHeader = String(inputOv.header ?? '');
    } else {
      ovHeader = originVerifyMod.normalizeOriginVerifyHeader(inputOv.header);
    }
  }

  const existingOvSecret = originVerifyManager && typeof originVerifyManager.getSecret === 'function'
    ? originVerifyManager.getSecret()
    : (currentOv.secret || '');
  const trimmedInputSecret = typeof inputOv.secret === 'string' ? inputOv.secret.trim() : '';
  const userSuppliedNewSecret = Boolean(
    src.originVerifySecret !== 'env' &&
    inputOv.clearSecret !== true &&
    trimmedInputSecret &&
    trimmedInputSecret !== '******'
  );
  let ovSecret;
  if (src.originVerifySecret === 'env') {
    ovSecret = currentOv.secret || '';
  } else if (inputOv.clearSecret === true) {
    ovSecret = '';
  } else if (userSuppliedNewSecret) {
    ovSecret = trimmedInputSecret;
  } else {
    ovSecret = existingOvSecret;
  }

  const ovBypassLoopback = inputOv.bypassLoopback !== undefined
    ? Boolean(inputOv.bypassLoopback)
    : currentOv.bypassLoopback !== false;

  const ovSecretEnvLocked = src.originVerifySecret === 'env';
  const ovSecretBothEnvLocked = src.originVerifyEnabled === 'env' && ovSecretEnvLocked;
  const userSuppliedShortSecret = Boolean(
    userSuppliedNewSecret && trimmedInputSecret.length < originVerifyMod.MIN_ORIGIN_SECRET_LENGTH
  );
  const missingOriginVerifySecret = Boolean(
    userSuppliedShortSecret ||
    (ovEnabled && !ovSecretBothEnvLocked && (
      ovSecretEnvLocked
        ? ovSecret.length === 0
        : ovSecret.length < originVerifyMod.MIN_ORIGIN_SECRET_LENGTH
    ))
  );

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
    invalidClientIpHeader,
    invalidCookieSameSite,
    invalidOriginVerifyHeader,
    missingOriginVerifySecret,
    candidateTrust,
    candidateAcl,
    normalized: {
      trustProxy,
      trustedProxies: compiledProxies.valid,
      clientIpHeader,
      healthzPublicMinimal,
      cookieSameSite,
      wsTrustForwardedHost,
      ipAcl: {
        mode: aclMode,
        allowlist: compiledAllow.valid,
        denylist: compiledDeny.valid,
        emergencyAllowlist: [...(runtimeConfig.ipAcl.emergencyAllowlist || [])],
        bypassLoopback
      },
      originVerify: {
        enabled: ovEnabled,
        header: ovHeader,
        secret: ovSecret,
        bypassLoopback: ovBypassLoopback
      }
    }
  };
}

function snapshotCurrentSecurity(runtimeConfig, originVerifyManager) {
  const currentOv = (runtimeConfig && runtimeConfig.originVerify) || {};
  const currentOvCfg = originVerifyManager && typeof originVerifyManager.getConfig === 'function'
    ? originVerifyManager.getConfig()
    : currentOv;
  const currentSecret = originVerifyManager && typeof originVerifyManager.getSecret === 'function'
    ? originVerifyManager.getSecret()
    : (currentOv.secret || '');

  return {
    trustProxy: Boolean(runtimeConfig.trustProxy),
    trustedProxies: [...(runtimeConfig.trustedProxies || [])],
    clientIpHeader: runtimeConfig.clientIpHeader || 'x-forwarded-for',
    healthzPublicMinimal: Boolean(runtimeConfig.healthzPublicMinimal),
    cookieSameSite: session.normalizeCookieSameSite(runtimeConfig.cookieSameSite),
    wsTrustForwardedHost: Boolean(runtimeConfig.wsTrustForwardedHost),
    ipAcl: {
      mode: runtimeConfig.ipAcl ? runtimeConfig.ipAcl.mode : 'off',
      allowlist: [...((runtimeConfig.ipAcl && runtimeConfig.ipAcl.allowlist) || [])],
      denylist: [...((runtimeConfig.ipAcl && runtimeConfig.ipAcl.denylist) || [])],
      emergencyAllowlist: [...((runtimeConfig.ipAcl && runtimeConfig.ipAcl.emergencyAllowlist) || [])],
      bypassLoopback: runtimeConfig.ipAcl ? runtimeConfig.ipAcl.bypassLoopback !== false : true
    },
    originVerify: {
      enabled: Boolean(currentOvCfg.enabled),
      header: currentOvCfg.header || originVerifyMod.DEFAULT_ORIGIN_VERIFY_HEADER,
      secret: currentSecret,
      bypassLoopback: currentOvCfg.bypassLoopback !== false
    }
  };
}

function applySecuritySnapshotToRuntime(snapshot, { runtimeConfig, ipAclManager, originVerifyManager, wsTracker }) {
  runtimeConfig.trustProxy = Boolean(snapshot.trustProxy);
  runtimeConfig.trustedProxies = [...(snapshot.trustedProxies || [])];
  runtimeConfig.clientIpHeader = snapshot.clientIpHeader || 'x-forwarded-for';
  runtimeConfig.healthzPublicMinimal = Boolean(snapshot.healthzPublicMinimal);
  runtimeConfig.cookieSameSite = session.normalizeCookieSameSite(snapshot.cookieSameSite);
  runtimeConfig.wsTrustForwardedHost = Boolean(snapshot.wsTrustForwardedHost);
  runtimeConfig.ipAcl = {
    mode: snapshot.ipAcl.mode,
    allowlist: [...(snapshot.ipAcl.allowlist || [])],
    denylist: [...(snapshot.ipAcl.denylist || [])],
    emergencyAllowlist: [...(snapshot.ipAcl.emergencyAllowlist || [])],
    bypassLoopback: snapshot.ipAcl.bypassLoopback !== false
  };
  if (snapshot.originVerify) {
    runtimeConfig.originVerify = {
      enabled: Boolean(snapshot.originVerify.enabled),
      header: snapshot.originVerify.header || originVerifyMod.DEFAULT_ORIGIN_VERIFY_HEADER,
      secret: snapshot.originVerify.secret || '',
      bypassLoopback: snapshot.originVerify.bypassLoopback !== false
    };
  }

  trustBoundary.configureTrustBoundary({
    trustProxy: runtimeConfig.trustProxy,
    trustedProxies: runtimeConfig.trustedProxies,
    clientIpHeader: runtimeConfig.clientIpHeader
  });

  session.setCookieSameSite(runtimeConfig.cookieSameSite);

  if (ipAclManager && typeof ipAclManager.configure === 'function') {
    ipAclManager.configure(runtimeConfig.ipAcl);
  }

  if (originVerifyManager && typeof originVerifyManager.configure === 'function' && runtimeConfig.originVerify) {
    originVerifyManager.configure(runtimeConfig.originVerify);
  }

  let wsKick = { disconnectedCount: 0, remainingCount: 0 };
  if (wsTracker && typeof wsTracker.disconnectBlocked === 'function') {
    wsKick = wsTracker.disconnectBlocked((entry) => {
      if (ipAclManager && typeof ipAclManager.evaluateConnectedSocket === 'function') {
        const aclRes = ipAclManager.evaluateConnectedSocket(entry);
        if (!aclRes.allowed) return aclRes;
      }
      if (originVerifyManager && typeof originVerifyManager.evaluateConnectedSocket === 'function') {
        const ovRes = originVerifyManager.evaluateConnectedSocket(entry);
        if (!ovRes.allowed) return ovRes;
      }
      return { allowed: true };
    });
  }
  return wsKick;
}

function persistSecuritySnapshot(snapshot, runtimeConfig) {
  const src = runtimeConfig.configSource || {};
  const patch = {};
  if (src.trustProxy !== 'env') patch.trustProxy = Boolean(snapshot.trustProxy);
  if (src.trustedProxies !== 'env') patch.trustedProxies = [...(snapshot.trustedProxies || [])];
  if (src.clientIpHeader !== 'env') patch.clientIpHeader = snapshot.clientIpHeader || 'x-forwarded-for';
  if (src.healthzPublicMinimal !== 'env') patch.healthzPublicMinimal = Boolean(snapshot.healthzPublicMinimal);
  if (src.cookieSameSite !== 'env') patch.cookieSameSite = session.normalizeCookieSameSite(snapshot.cookieSameSite);
  if (src.wsTrustForwardedHost !== 'env') patch.wsTrustForwardedHost = Boolean(snapshot.wsTrustForwardedHost);

  const ipAclPatch = {
    bypassLoopback: snapshot.ipAcl.bypassLoopback !== false
  };
  if (src.ipAclMode !== 'env') ipAclPatch.mode = snapshot.ipAcl.mode;
  if (src.ipAllowlist !== 'env') ipAclPatch.allowlist = [...(snapshot.ipAcl.allowlist || [])];
  if (src.ipDenylist !== 'env') ipAclPatch.denylist = [...(snapshot.ipAcl.denylist || [])];
  patch.ipAcl = ipAclPatch;

  if (snapshot.originVerify) {
    const ovPatch = {
      bypassLoopback: snapshot.originVerify.bypassLoopback !== false
    };
    if (src.originVerifyEnabled !== 'env') ovPatch.enabled = Boolean(snapshot.originVerify.enabled);
    if (src.originVerifyHeader !== 'env') {
      ovPatch.header = snapshot.originVerify.header || originVerifyMod.DEFAULT_ORIGIN_VERIFY_HEADER;
    }
    if (src.originVerifySecret !== 'env') ovPatch.secret = snapshot.originVerify.secret || '';
    patch.originVerify = ovPatch;
  }

  return gatewayConfig.mergeSaveGatewayConfig(patch);
}

const routes = [
  {
    method: 'GET',
    path: '/api/security/network',
    handler({ req, res, runtimeConfig, ipAclManager, originVerifyManager, wsTracker }) {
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
        healthzPublicMinimal: Boolean(runtimeConfig.healthzPublicMinimal),
        cookieSameSite: session.normalizeCookieSameSite(runtimeConfig.cookieSameSite),
        wsTrustForwardedHost: Boolean(runtimeConfig.wsTrustForwardedHost),
        ipAcl: aclCfg,
        originVerify: getRedactedOriginVerify(runtimeConfig, originVerifyManager),
        configSource: {
          trustProxy: src.trustProxy || 'default',
          trustedProxies: src.trustedProxies || 'default',
          clientIpHeader: src.clientIpHeader || 'default',
          healthzPublicMinimal: src.healthzPublicMinimal || 'default',
          cookieSameSite: src.cookieSameSite || 'default',
          wsTrustForwardedHost: src.wsTrustForwardedHost || 'default',
          ipAclMode: src.ipAclMode || 'default',
          ipAllowlist: src.ipAllowlist || 'default',
          ipDenylist: src.ipDenylist || 'default',
          ipEmergencyAllowlist: src.ipEmergencyAllowlist || 'default',
          originVerifyEnabled: src.originVerifyEnabled || 'default',
          originVerifyHeader: src.originVerifyHeader || 'default',
          originVerifySecret: src.originVerifySecret || 'default'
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
    async handler({ req, res, runtimeConfig, originVerifyManager }) {
      const body = await readJsonBody(req);
      const parsed = parseCandidateSecurityPayload(body, runtimeConfig, originVerifyManager);
      const diagnostics = trustBoundary.inspectClientIp(req, parsed.candidateTrust);
      const aclVerdict = evaluateAclForIp(parsed.candidateAcl, diagnostics.clientIp, {
        isDirectLoopback: diagnostics.isDirectLoopback
      });
      const ovVerdict = originVerifyMod.evaluateOriginVerify(parsed.normalized.originVerify, req, {
        trustConfig: parsed.candidateTrust
      });
      const combinedAllowed = aclVerdict.allowed && ovVerdict.allowed;
      const combinedReason = !aclVerdict.allowed
        ? aclVerdict.reason
        : (!ovVerdict.allowed ? ovVerdict.reason : aclVerdict.reason);

      const valid =
        parsed.invalidEntries.length === 0 &&
        parsed.invalidClientIpHeader === null &&
        !parsed.invalidCookieSameSite &&
        parsed.invalidOriginVerifyHeader === null &&
        !parsed.missingOriginVerifySecret;

      return sendJson(res, 200, {
        ok: true,
        valid,
        invalidEntries: parsed.invalidEntries,
        invalidClientIpHeader: parsed.invalidClientIpHeader,
        invalidCookieSameSite: parsed.invalidCookieSameSite,
        invalidOriginVerifyHeader: parsed.invalidOriginVerifyHeader,
        missingOriginVerifySecret: parsed.missingOriginVerifySecret,
        diagnostics,
        verdict: {
          allowed: combinedAllowed,
          reason: combinedReason,
          wouldSelfLockout: !combinedAllowed
        }
      });
    }
  },
  {
    method: 'POST',
    path: '/api/security/apply',
    async handler({ req, res, runtimeConfig, ipAclManager, originVerifyManager, wsTracker }) {
      const body = await readJsonBody(req);
      const parsed = parseCandidateSecurityPayload(body, runtimeConfig, originVerifyManager);

      if (parsed.invalidEntries.length > 0) {
        const entries = parsed.invalidEntries.slice(0, 5).map((e) => e.raw).join(', ');
        throw new AppError('IP_RULE_INVALID', { entries }, 400);
      }
      if (parsed.invalidClientIpHeader !== null) {
        throw new AppError('REQ_FIELD_INVALID', { field: 'clientIpHeader' }, 400);
      }
      if (parsed.invalidCookieSameSite) {
        throw new AppError('REQ_FIELD_INVALID', { field: 'cookieSameSite' }, 400);
      }
      if (parsed.invalidOriginVerifyHeader !== null) {
        throw new AppError('ORIGIN_VERIFY_INVALID_HEADER', {}, 400);
      }
      if (parsed.missingOriginVerifySecret) {
        throw new AppError('ORIGIN_VERIFY_SECRET_REQUIRED', {}, 400);
      }

      // Dry-run anti-lockout check against the calling administrator's request (IP ACL + Origin Verify)
      const diagnostics = trustBoundary.inspectClientIp(req, parsed.candidateTrust);
      const verdict = evaluateAclForIp(parsed.candidateAcl, diagnostics.clientIp, {
        isDirectLoopback: diagnostics.isDirectLoopback
      });
      if (!verdict.allowed) {
        throw new AppError('IP_ACL_SELF_LOCKOUT', { ip: diagnostics.clientIp }, 409);
      }
      const ovVerdict = originVerifyMod.evaluateOriginVerify(parsed.normalized.originVerify, req, {
        trustConfig: parsed.candidateTrust
      });
      if (!ovVerdict.allowed) {
        throw new AppError('ORIGIN_VERIFY_SELF_LOCKOUT', {}, 409);
      }

      const previousSnapshot = snapshotCurrentSecurity(runtimeConfig, originVerifyManager);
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
        originVerifyManager,
        wsTracker
      });

      let pendingConfirm = null;
      if (ipAclManager) {
        if (needConfirm) {
          const existingPending = ipAclManager.getPendingConfirmation();
          const existingBaseline = existingPending && typeof ipAclManager.getPendingSnapshot === 'function'
            ? ipAclManager.getPendingSnapshot()
            : null;
          const rollbackBaseline = existingBaseline || previousSnapshot;
          const timeoutMs = resolveConfirmTimeoutMs();
          pendingConfirm = ipAclManager.armPendingConfirmation({
            previousSnapshot: rollbackBaseline,
            timeoutMs,
            onAutoRollback: (prevSnap, reason) => {
              applySecuritySnapshotToRuntime(prevSnap, { runtimeConfig, ipAclManager, originVerifyManager, wsTracker });
              persistSecuritySnapshot(prevSnap, runtimeConfig);
              console.log(`[ip-acl] 已完成配置回滚（触发原因: ${reason}）`);
            }
          });
        } else if (nextSnapshot.ipAcl.mode === 'off' && !nextSnapshot.originVerify.enabled) {
          // Access restrictions have been turned off: clear any pending rollback timer
          ipAclManager.confirmPending();
        } else if (ipAclManager.getPendingConfirmation()) {
          // Keep active rollback timer alive while preserving non-ACL toggles across rollback
          if (typeof ipAclManager.updatePendingSnapshot === 'function') {
            ipAclManager.updatePendingSnapshot((prev) => ({
              ...prev,
              healthzPublicMinimal: nextSnapshot.healthzPublicMinimal,
              cookieSameSite: nextSnapshot.cookieSameSite,
              wsTrustForwardedHost: nextSnapshot.wsTrustForwardedHost
            }));
          }
          pendingConfirm = ipAclManager.getPendingConfirmation();
        }
      }

      console.log(
        `[ip-acl] 已热应用网络与访问控制配置: trustProxy=${nextSnapshot.trustProxy} header=${nextSnapshot.clientIpHeader} mode=${nextSnapshot.ipAcl.mode} allow=${nextSnapshot.ipAcl.allowlist.length} deny=${nextSnapshot.ipAcl.denylist.length} originVerify=${nextSnapshot.originVerify.enabled} sameSite=${nextSnapshot.cookieSameSite} wsTrustXfh=${nextSnapshot.wsTrustForwardedHost} healthzMin=${nextSnapshot.healthzPublicMinimal} kickedWs=${wsKick.disconnectedCount}`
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
        healthzPublicMinimal: nextSnapshot.healthzPublicMinimal,
        cookieSameSite: nextSnapshot.cookieSameSite,
        wsTrustForwardedHost: nextSnapshot.wsTrustForwardedHost,
        ipAcl: ipAclManager ? ipAclManager.getConfig() : nextSnapshot.ipAcl,
        originVerify: getRedactedOriginVerify(runtimeConfig, originVerifyManager)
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
    async handler({ req, res, runtimeConfig, ipAclManager, originVerifyManager }) {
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
        healthzPublicMinimal: Boolean(runtimeConfig.healthzPublicMinimal),
        cookieSameSite: session.normalizeCookieSameSite(runtimeConfig.cookieSameSite),
        wsTrustForwardedHost: Boolean(runtimeConfig.wsTrustForwardedHost),
        ipAcl: ipAclManager ? ipAclManager.getConfig() : runtimeConfig.ipAcl,
        originVerify: getRedactedOriginVerify(runtimeConfig, originVerifyManager),
        diagnostics: trustBoundary.inspectClientIp(req)
      });
    }
  }
];

module.exports = routes;
