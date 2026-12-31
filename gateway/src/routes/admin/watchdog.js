'use strict';

/**
 * Hot-apply DSH Core Watchdog Admin APIs:
 *   GET  ${ADMIN_PATH}/api/dsh/watchdog
 *   POST ${ADMIN_PATH}/api/dsh/watchdog
 */

const gatewayConfig = require('../../config/gateway-config');
const {
  WATCHDOG_DEFAULTS,
  WATCHDOG_BOUNDS,
  validateWatchdogInput
} = require('../../dsh/watchdog');
const { AppError } = require('../../i18n/errors');
const { readJsonBody } = require('../../http/body');
const { sendJson } = require('../../http/respond');

const FIELD_TO_SOURCE_KEY = Object.freeze({
  enabled: 'watchdogEnabled',
  intervalMs: 'watchdogIntervalMs',
  probeTimeoutMs: 'watchdogProbeTimeoutMs',
  failThreshold: 'watchdogFailThreshold',
  maxRestarts: 'watchdogMaxRestarts',
  restartWindowMs: 'watchdogRestartWindowMs'
});

function buildWatchdogConfigSource(runtimeConfig) {
  const src = (runtimeConfig && runtimeConfig.configSource) || {};
  return {
    enabled: src.watchdogEnabled || 'default',
    intervalMs: src.watchdogIntervalMs || 'default',
    probeTimeoutMs: src.watchdogProbeTimeoutMs || 'default',
    failThreshold: src.watchdogFailThreshold || 'default',
    maxRestarts: src.watchdogMaxRestarts || 'default',
    restartWindowMs: src.watchdogRestartWindowMs || 'default'
  };
}

function buildPublicConfig(runtimeConfig) {
  const wd = (runtimeConfig && runtimeConfig.watchdog) || WATCHDOG_DEFAULTS;
  return {
    enabled: Boolean(wd.enabled),
    intervalMs: Number(wd.intervalMs) || WATCHDOG_DEFAULTS.intervalMs,
    probeTimeoutMs: Number(wd.probeTimeoutMs) || WATCHDOG_DEFAULTS.probeTimeoutMs,
    failThreshold: Number(wd.failThreshold) || WATCHDOG_DEFAULTS.failThreshold,
    maxRestarts: Number(wd.maxRestarts) || WATCHDOG_DEFAULTS.maxRestarts,
    restartWindowMs: Number(wd.restartWindowMs) || WATCHDOG_DEFAULTS.restartWindowMs
  };
}

const routes = [
  {
    method: 'GET',
    path: '/api/dsh/watchdog',
    handler({ res, runtimeConfig, getWatchdogStatusSafe }) {
      const status = typeof getWatchdogStatusSafe === 'function'
        ? getWatchdogStatusSafe()
        : { enabled: false, running: false };
      return sendJson(res, 200, {
        ok: true,
        config: buildPublicConfig(runtimeConfig),
        status,
        defaults: {
          enabled: WATCHDOG_DEFAULTS.enabled,
          intervalMs: WATCHDOG_DEFAULTS.intervalMs,
          probeTimeoutMs: WATCHDOG_DEFAULTS.probeTimeoutMs,
          failThreshold: WATCHDOG_DEFAULTS.failThreshold,
          maxRestarts: WATCHDOG_DEFAULTS.maxRestarts,
          restartWindowMs: WATCHDOG_DEFAULTS.restartWindowMs
        },
        bounds: WATCHDOG_BOUNDS,
        configSource: buildWatchdogConfigSource(runtimeConfig)
      });
    }
  },
  {
    method: 'POST',
    path: '/api/dsh/watchdog',
    async handler({ req, res, runtimeConfig, getWatchdog, getWatchdogStatusSafe }) {
      const body = await readJsonBody(req);
      const safeBody = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
      const resetDefaults = safeBody.resetDefaults === true;
      const unsuspend = safeBody.unsuspend === true;

      let candidatePatch = {};
      if (resetDefaults) {
        candidatePatch = {
          enabled: WATCHDOG_DEFAULTS.enabled,
          intervalMs: WATCHDOG_DEFAULTS.intervalMs,
          probeTimeoutMs: WATCHDOG_DEFAULTS.probeTimeoutMs,
          failThreshold: WATCHDOG_DEFAULTS.failThreshold,
          maxRestarts: WATCHDOG_DEFAULTS.maxRestarts,
          restartWindowMs: WATCHDOG_DEFAULTS.restartWindowMs
        };
      } else {
        const validated = validateWatchdogInput(safeBody);
        if (!validated.ok) {
          throw new AppError('REQ_FIELD_INVALID', { field: validated.field }, 400);
        }
        candidatePatch = validated.patch;
      }

      if (Object.keys(candidatePatch).length === 0 && !unsuspend) {
        throw new AppError('CONFIG_NOTHING_TO_APPLY', {}, 400);
      }

      const src = runtimeConfig.configSource || {};
      const current = buildPublicConfig(runtimeConfig);
      const persistedPatch = {};
      const nextRuntime = { ...runtimeConfig.watchdog, ...current };

      for (const [field, sourceKey] of Object.entries(FIELD_TO_SOURCE_KEY)) {
        if (candidatePatch[field] === undefined) continue;
        if (src[sourceKey] === 'env') continue;
        persistedPatch[field] = candidatePatch[field];
        nextRuntime[field] = candidatePatch[field];
      }

      if (Object.keys(persistedPatch).length > 0) {
        const saved = gatewayConfig.mergeSaveGatewayConfig({ watchdog: persistedPatch });
        if (!saved.ok) {
          throw new AppError('CONFIG_PERSIST_FAILED', {}, 500);
        }
        runtimeConfig.watchdog = nextRuntime;
        runtimeConfig.configSource = runtimeConfig.configSource || {};
        for (const field of Object.keys(persistedPatch)) {
          const sourceKey = FIELD_TO_SOURCE_KEY[field];
          if (runtimeConfig.configSource[sourceKey] !== 'env') {
            runtimeConfig.configSource[sourceKey] = 'persisted';
          }
        }
      }

      const wd = typeof getWatchdog === 'function' ? getWatchdog() : null;
      if (wd && typeof wd.updateConfig === 'function') {
        wd.updateConfig(runtimeConfig.watchdog, { unsuspend });
      } else if (unsuspend && wd && typeof wd.resetSuspension === 'function') {
        wd.resetSuspension();
      }

      const status = typeof getWatchdogStatusSafe === 'function'
        ? getWatchdogStatusSafe()
        : { enabled: false, running: false };

      return sendJson(res, 200, {
        ok: true,
        config: buildPublicConfig(runtimeConfig),
        status,
        defaults: {
          enabled: WATCHDOG_DEFAULTS.enabled,
          intervalMs: WATCHDOG_DEFAULTS.intervalMs,
          probeTimeoutMs: WATCHDOG_DEFAULTS.probeTimeoutMs,
          failThreshold: WATCHDOG_DEFAULTS.failThreshold,
          maxRestarts: WATCHDOG_DEFAULTS.maxRestarts,
          restartWindowMs: WATCHDOG_DEFAULTS.restartWindowMs
        },
        bounds: WATCHDOG_BOUNDS,
        configSource: buildWatchdogConfigSource(runtimeConfig)
      });
    }
  }
];

module.exports = routes;
