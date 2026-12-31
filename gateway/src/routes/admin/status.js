'use strict';

/**
 * Admin status and i18n catalog endpoints:
 *   GET ${ADMIN_PATH}/api/status
 *   GET ${ADMIN_PATH}/api/ui/i18n-catalog
 */

const session = require('../../auth/session');
const trustBoundary = require('../../auth/trust-boundary');
const { negotiateLocale } = require('../../i18n/negotiate');
const { getErrorCatalog } = require('../../i18n/errors');
const { sendJson } = require('../../http/respond');

const routes = [
  {
    method: 'GET',
    path: '/api/status',
    handler({ req, res, runtimeConfig, capabilities, versionService, dshManager, desktopManager, ipAclManager, originVerifyManager, wsTracker, getWatchdogStatusSafe }) {
      const npmRegistry =
        (dshManager && typeof dshManager.getNpmRegistry === 'function' ? dshManager.getNpmRegistry() : '') ||
        runtimeConfig.npmRegistry ||
        '';

      const versionDesc = typeof versionService.describeProjectVersion === 'function'
        ? versionService.describeProjectVersion()
        : {
            version: versionService.getLocalProjectVersion(),
            versionMismatch: false,
            envConflict: false,
            envVersion: null,
            imageVersion: null,
            sources: undefined
          };

      return sendJson(res, 200, {
        project: {
          version: versionDesc.version,
          versionMismatch: Boolean(versionDesc.versionMismatch),
          envConflict: Boolean(versionDesc.envConflict),
          envVersion: versionDesc.envVersion ?? null,
          imageVersion: versionDesc.imageVersion ?? null,
          versionSources: versionDesc.sources
        },
        dsh: dshManager.getStatus(),
        watchdog: typeof getWatchdogStatusSafe === 'function'
          ? getWatchdogStatusSafe()
          : { enabled: false, running: false },
        watchdogConfig: runtimeConfig.watchdog || null,
        desktop: desktopManager.getStatus(),
        paths: {
          admin: runtimeConfig.adminPath,
          vnc: capabilities.vnc.supported ? runtimeConfig.vncPathHref : null,
          proxyPort: runtimeConfig.proxyPort
        },
        capabilities,
        authEnabled: session.isAuthEnabled(),
        authToken: session.isAuthEnabled() && session.getAuthToken() ? '******' : '',
        hasAuthToken: Boolean(session.getAuthToken()),
        trustProxy: Boolean(runtimeConfig.trustProxy),
        trustedProxies: Array.isArray(runtimeConfig.trustedProxies) ? runtimeConfig.trustedProxies : [],
        effectiveTrustedProxies: trustBoundary.getTrustBoundaryConfig().effectiveTrustedProxies,
        defaultTrustedProxies: [...trustBoundary.DEFAULT_TRUSTED_PROXIES],
        clientIpHeader: runtimeConfig.clientIpHeader || 'x-forwarded-for',
        healthzPublicMinimal: Boolean(runtimeConfig.healthzPublicMinimal),
        cookieSameSite: runtimeConfig.cookieSameSite || 'strict',
        wsTrustForwardedHost: Boolean(runtimeConfig.wsTrustForwardedHost),
        ipAcl: ipAclManager ? ipAclManager.getConfig() : runtimeConfig.ipAcl,
        originVerify: originVerifyManager
          ? originVerifyManager.getConfig()
          : {
              enabled: Boolean(runtimeConfig.originVerify && runtimeConfig.originVerify.enabled),
              header: (runtimeConfig.originVerify && runtimeConfig.originVerify.header) || 'x-origin-secret',
              hasSecret: Boolean(runtimeConfig.originVerify && runtimeConfig.originVerify.secret),
              bypassLoopback: runtimeConfig.originVerify ? runtimeConfig.originVerify.bypassLoopback !== false : true
            },
        clientDiagnostics: trustBoundary.inspectClientIp(req),
        pendingSecurityConfirm: ipAclManager ? ipAclManager.getPendingConfirmation() : null,
        activeWsCount: wsTracker ? wsTracker.getStats().activeCount : 0,
        publicHost: Array.isArray(runtimeConfig.publicHosts) ? runtimeConfig.publicHosts.join(', ') : '',
        oauthCallbackPublic: Boolean(runtimeConfig.oauthCallbackPublic),
        mcpOauthCallbackPublic: Boolean(runtimeConfig.mcpOauthCallbackPublic),
        configSource: runtimeConfig.configSource || {},
        autoHealPlugins: dshManager.autoHealEnabled,
        autoHealMaxPerBoot: dshManager.maxAutoHealPerBoot,
        pruneStaleBundles: runtimeConfig.pruneStaleBundles,
        pruneBundlesExtra: runtimeConfig.pruneBundlesExtra,
        npmRegistry,
        autoIsolatedEvents: typeof dshManager.getAutoIsolatedEvents === 'function'
          ? dshManager.getAutoIsolatedEvents()
          : []
      });
    }
  },
  {
    method: 'GET',
    path: '/api/ui/i18n-catalog',
    handler({ req, res }) {
      const locale = negotiateLocale(req);
      return sendJson(res, 200, {
        ok: true,
        ...getErrorCatalog(locale)
      });
    }
  }
];

module.exports = routes;
