/**
 * Network Trust-Boundary (Real Client IP), Live Connection Diagnostics Bar,
 * and IP Access Control (Allowlist / Denylist) with 4-layer Anti-Lockout.
 *
 * Hot-applied via:
 *   GET  ${ADMIN_PATH}/api/security/network
 *   POST ${ADMIN_PATH}/api/security/preview
 *   POST ${ADMIN_PATH}/api/security/apply
 *   POST ${ADMIN_PATH}/api/security/confirm
 *   POST ${ADMIN_PATH}/api/security/rollback
 */

import { h, clear, richText } from '../lib/dom.js';
import { t } from '../lib/i18n.js';
import { apiJson } from '../lib/api.js';
import { createNotice, createTag } from '../components/pill.js';
import { showToast } from '../components/toast.js';
import {
  button, actions, section, settingRow, textInput, selectInput, switchInput, checkbox, checkboxRow, statStrip, formFooter
} from '../components/ui.js';

const BUILTIN_CLIENT_IP_HEADERS = new Set([
  'x-forwarded-for',
  'cf-connecting-ip',
  'x-real-ip',
  'true-client-ip',
  'ali-cdn-real-ip',
  'eo-connecting-ip',
  'auto'
]);
const CUSTOM_HEADER_VALUE = '__custom__';

function detectPreset({ trustProxy, trustedProxies, clientIpHeader }) {
  if (!trustProxy) return 'direct';
  const hasCustomProxies = Array.isArray(trustedProxies) && trustedProxies.length > 0;
  if (!hasCustomProxies && (clientIpHeader === 'x-forwarded-for' || !clientIpHeader)) {
    return 'reverse-proxy';
  }
  if (!hasCustomProxies && clientIpHeader === 'cf-connecting-ip') {
    return 'cloudflare';
  }
  return 'custom';
}

function sourceLabel(source) {
  if (source === 'socket') return t('settings', 'ipSourceSocket');
  if (source === 'x-forwarded-for') return 'X-Forwarded-For';
  if (source === 'cf-connecting-ip') return 'CF-Connecting-IP';
  if (source === 'x-real-ip') return 'X-Real-IP';
  if (source === 'true-client-ip') return 'True-Client-IP';
  if (source === 'ali-cdn-real-ip') return 'Ali-CDN-Real-IP';
  if (source === 'eo-connecting-ip') return 'EO-Connecting-IP';
  return String(source || 'socket');
}

function warningText(warningCode) {
  if (warningCode === 'forwarded_headers_ignored_trust_proxy_off') {
    return t('settings', 'diagWarnTrustOff');
  }
  if (warningCode === 'forwarded_headers_ignored_untrusted_peer') {
    return t('settings', 'diagWarnUntrustedPeer');
  }
  if (warningCode === 'expected_header_missing') {
    return t('settings', 'diagWarnHeaderMissing');
  }
  if (warningCode === 'malformed_client_ip_header') {
    return t('settings', 'diagWarnHeaderMalformed');
  }
  return '';
}

function parseLines(raw) {
  return String(raw || '')
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeHostForProtocol(rawHost, protocol) {
  const s = String(rawHost || '').trim().toLowerCase();
  if (!s) return '';
  const defaultSuffix = protocol === 'https:' ? ':443' : (protocol === 'http:' ? ':80' : '');
  if (defaultSuffix && s.endsWith(defaultSuffix)) {
    const base = s.slice(0, -defaultSuffix.length);
    if (base && (base.endsWith(']') || !base.includes(':'))) {
      return base;
    }
  }
  return s;
}

function envLockLabel(labelText, locked) {
  if (!locked) return labelText;
  return h(
    'span',
    { className: 'tag-row', style: { alignItems: 'center' } },
    h('span', null, labelText),
    createTag({ tone: 'outline', text: t('settings', 'envLockedTag') })
  );
}

/**
 * Render the hot-apply Network Trust-Boundary & IP ACL section inside Settings.
 */
export function renderNetworkSecuritySection(ctx) {
  const { status } = ctx.state;
  const cfgSrc = status?.configSource || {};
  const initIpAcl = status?.ipAcl || { mode: 'off', allowlist: [], denylist: [], emergencyAllowlist: [], bypassLoopback: true };
  const initTrustedProxies = Array.isArray(status?.trustedProxies) ? status.trustedProxies : [];
  const initTrustProxy = Boolean(status?.trustProxy);
  const initHeaderRaw = String(status?.clientIpHeader || 'x-forwarded-for').trim().toLowerCase();
  const isInitCustomHeader = Boolean(initHeaderRaw) && !BUILTIN_CLIENT_IP_HEADERS.has(initHeaderRaw);
  const initHeaderSelectVal = isInitCustomHeader ? CUSTOM_HEADER_VALUE : (initHeaderRaw || 'x-forwarded-for');
  const initHealthzPublicMinimal = Boolean(status?.healthzPublicMinimal);
  const initCookieSameSite = status?.cookieSameSite === 'lax' ? 'lax' : 'strict';
  const initWsTrustForwardedHost = Boolean(status?.wsTrustForwardedHost);
  const initOv = status?.originVerify || { enabled: false, header: 'x-origin-secret', hasSecret: false, bypassLoopback: true };

  let currentDiag = status?.clientDiagnostics || null;
  let currentActiveWs = Number(status?.activeWsCount) || 0;
  let currentHasOriginSecret = Boolean(initOv.hasSecret);
  let pendingConfirm = status?.pendingSecurityConfirm || null;
  let confirmTimerId = null;
  let confirmRefreshTimeoutId = null;

  const diagHost = h('div', { className: 'security-diag-host' });
  const previewNoticeHost = h('div', { className: 'security-preview-host' });
  const pendingBannerHost = h('div', { className: 'security-pending-host' });

  const trustProxyEnvLocked = cfgSrc.trustProxy === 'env';
  const trustedProxiesEnvLocked = cfgSrc.trustedProxies === 'env';
  const clientIpHeaderEnvLocked = cfgSrc.clientIpHeader === 'env';
  const aclModeEnvLocked = cfgSrc.ipAclMode === 'env';
  const allowEnvLocked = cfgSrc.ipAllowlist === 'env';
  const denyEnvLocked = cfgSrc.ipDenylist === 'env';
  const healthzMinimalEnvLocked = cfgSrc.healthzPublicMinimal === 'env';
  const cookieSameSiteEnvLocked = cfgSrc.cookieSameSite === 'env';
  const wsTrustFwdHostEnvLocked = cfgSrc.wsTrustForwardedHost === 'env';
  const originVerifyEnabledEnvLocked = cfgSrc.originVerifyEnabled === 'env';
  const originVerifyHeaderEnvLocked = cfgSrc.originVerifyHeader === 'env';
  const originVerifySecretEnvLocked = cfgSrc.originVerifySecret === 'env';
  const presetEnvLocked = trustProxyEnvLocked && clientIpHeaderEnvLocked && trustedProxiesEnvLocked;

  const presetSelect = selectInput(
    {
      id: 'cfgProxyPreset',
      disabled: presetEnvLocked
    },
    [
      h('option', { value: 'direct' }, t('settings', 'proxyPresetDirect')),
      h('option', { value: 'reverse-proxy' }, t('settings', 'proxyPresetReverseProxy')),
      h('option', { value: 'cloudflare' }, t('settings', 'proxyPresetCloudflare')),
      h('option', { value: 'custom' }, t('settings', 'proxyPresetCustom'))
    ]
  );
  presetSelect.value = detectPreset({
    trustProxy: initTrustProxy,
    trustedProxies: initTrustedProxies,
    clientIpHeader: initHeaderRaw
  });

  const trustProxyCb = switchInput({
    checked: initTrustProxy,
    disabled: trustProxyEnvLocked,
    ariaLabel: t('settings', 'trustProxyLabel'),
    id: 'cfgTrustProxy'
  });

  const clientIpHeaderSelect = selectInput(
    { id: 'cfgClientIpHeader', disabled: clientIpHeaderEnvLocked },
    [
      h('option', { value: 'x-forwarded-for', selected: initHeaderSelectVal === 'x-forwarded-for' }, t('settings', 'clientIpHeaderXff')),
      h('option', { value: 'cf-connecting-ip', selected: initHeaderSelectVal === 'cf-connecting-ip' }, t('settings', 'clientIpHeaderCf')),
      h('option', { value: 'x-real-ip', selected: initHeaderSelectVal === 'x-real-ip' }, t('settings', 'clientIpHeaderXReal')),
      h('option', { value: 'true-client-ip', selected: initHeaderSelectVal === 'true-client-ip' }, t('settings', 'clientIpHeaderTrueClient')),
      h('option', { value: 'ali-cdn-real-ip', selected: initHeaderSelectVal === 'ali-cdn-real-ip' }, t('settings', 'clientIpHeaderAliCdn')),
      h('option', { value: 'eo-connecting-ip', selected: initHeaderSelectVal === 'eo-connecting-ip' }, t('settings', 'clientIpHeaderEdgeOne')),
      h('option', { value: 'auto', selected: initHeaderSelectVal === 'auto' }, t('settings', 'clientIpHeaderAuto')),
      h('option', { value: CUSTOM_HEADER_VALUE, selected: initHeaderSelectVal === CUSTOM_HEADER_VALUE }, t('settings', 'clientIpHeaderCustom'))
    ]
  );

  const customIpHeaderInput = textInput({
    id: 'cfgCustomClientIpHeader',
    disabled: clientIpHeaderEnvLocked,
    value: isInitCustomHeader ? initHeaderRaw : '',
    placeholder: t('settings', 'customClientIpHeaderPlaceholder')
  });

  const trustedProxiesArea = h('textarea', {
    id: 'cfgTrustedProxies',
    className: 'input textarea acl-textarea',
    rows: 3,
    disabled: trustedProxiesEnvLocked,
    value: initTrustedProxies.join('\n'),
    placeholder: t('settings', 'trustedProxiesPlaceholder')
  });

  const healthzPublicMinimalCb = switchInput({
    checked: initHealthzPublicMinimal,
    disabled: healthzMinimalEnvLocked,
    ariaLabel: t('settings', 'healthzPublicMinimalLabel'),
    id: 'cfgHealthzPublicMinimal'
  });

  const cookieSameSiteSelect = selectInput(
    { id: 'cfgCookieSameSite', disabled: cookieSameSiteEnvLocked },
    [
      h('option', { value: 'strict', selected: initCookieSameSite === 'strict' }, t('settings', 'cookieSameSiteStrict')),
      h('option', { value: 'lax', selected: initCookieSameSite === 'lax' }, t('settings', 'cookieSameSiteLax'))
    ]
  );

  const wsTrustForwardedHostCb = switchInput({
    checked: initWsTrustForwardedHost,
    disabled: wsTrustFwdHostEnvLocked,
    ariaLabel: t('settings', 'wsTrustForwardedHostLabel'),
    id: 'cfgWsTrustForwardedHost'
  });

  const originVerifyEnabledCb = switchInput({
    checked: Boolean(initOv.enabled),
    disabled: originVerifyEnabledEnvLocked,
    ariaLabel: t('settings', 'originVerifyEnabledLabel'),
    id: 'cfgOriginVerifyEnabled'
  });

  const originVerifyHeaderInput = textInput({
    id: 'cfgOriginVerifyHeader',
    disabled: originVerifyHeaderEnvLocked,
    value: initOv.header || 'x-origin-secret',
    placeholder: 'x-origin-secret'
  });

  const originVerifySecretInput = textInput({
    type: 'password',
    id: 'cfgOriginVerifySecret',
    autocomplete: 'new-password',
    disabled: originVerifySecretEnvLocked,
    placeholder: currentHasOriginSecret
      ? t('settings', 'originVerifySecretSetPlaceholder')
      : t('settings', 'originVerifySecretUnsetPlaceholder')
  });

  const clearOriginVerifySecretCb = checkbox({
    checked: false,
    disabled: originVerifySecretEnvLocked
  });

  const clearOriginVerifySecretRow = checkboxRow({
    input: clearOriginVerifySecretCb,
    label: t('settings', 'originVerifyClearSecretLabel'),
    disabled: originVerifySecretEnvLocked
  });

  const originVerifyBypassLoopbackCb = switchInput({
    checked: initOv.bypassLoopback !== false,
    ariaLabel: t('settings', 'originVerifyBypassLoopbackLabel'),
    id: 'cfgOriginVerifyBypassLoopback'
  });

  const aclModeSelect = selectInput(
    { id: 'cfgIpAclMode', disabled: aclModeEnvLocked },
    [
      h('option', { value: 'off', selected: initIpAcl.mode === 'off' }, t('settings', 'ipAclModeOff')),
      h('option', { value: 'denylist', selected: initIpAcl.mode === 'denylist' }, t('settings', 'ipAclModeDenylist')),
      h('option', { value: 'allowlist', selected: initIpAcl.mode === 'allowlist' }, t('settings', 'ipAclModeAllowlist')),
      h('option', { value: 'both', selected: initIpAcl.mode === 'both' }, t('settings', 'ipAclModeBoth'))
    ]
  );

  const allowlistArea = h('textarea', {
    id: 'cfgIpAllowlist',
    className: 'input textarea acl-textarea',
    rows: 4,
    disabled: allowEnvLocked,
    value: (initIpAcl.allowlist || []).join('\n'),
    placeholder: t('settings', 'ipAllowlistPlaceholder')
  });

  const denylistArea = h('textarea', {
    id: 'cfgIpDenylist',
    className: 'input textarea acl-textarea',
    rows: 4,
    disabled: denyEnvLocked,
    value: (initIpAcl.denylist || []).join('\n'),
    placeholder: t('settings', 'ipDenylistPlaceholder')
  });

  const bypassLoopbackCb = switchInput({
    checked: initIpAcl.bypassLoopback !== false,
    ariaLabel: t('settings', 'ipBypassLoopbackLabel'),
    id: 'cfgIpBypassLoopback'
  });

  function effectiveClientIpHeader() {
    if (clientIpHeaderSelect.value === CUSTOM_HEADER_VALUE) {
      return customIpHeaderInput.value.trim().toLowerCase();
    }
    return clientIpHeaderSelect.value || 'x-forwarded-for';
  }

  function collectPayload() {
    const secretVal = originVerifySecretInput.value.trim();
    return {
      trustProxy: Boolean(trustProxyCb.checked),
      trustedProxies: parseLines(trustedProxiesArea.value),
      clientIpHeader: effectiveClientIpHeader(),
      healthzPublicMinimal: Boolean(healthzPublicMinimalCb.checked),
      cookieSameSite: cookieSameSiteSelect.value === 'lax' ? 'lax' : 'strict',
      wsTrustForwardedHost: Boolean(wsTrustForwardedHostCb.checked),
      originVerify: {
        enabled: Boolean(originVerifyEnabledCb.checked),
        header: originVerifyHeaderInput.value.trim().toLowerCase() || 'x-origin-secret',
        secret: secretVal || undefined,
        clearSecret: Boolean(clearOriginVerifySecretCb.checked && !secretVal),
        bypassLoopback: Boolean(originVerifyBypassLoopbackCb.checked)
      },
      ipAcl: {
        mode: aclModeSelect.value || 'off',
        allowlist: parseLines(allowlistArea.value),
        denylist: parseLines(denylistArea.value),
        bypassLoopback: Boolean(bypassLoopbackCb.checked)
      }
    };
  }

  function renderDiagnostics(diag, activeWsCount) {
    clear(diagHost);
    if (!diag) return;

    const chainText = Array.isArray(diag.chain) && diag.chain.length > 0
      ? diag.chain.join(' → ')
      : diag.directIp || '-';

    const transportMetaParts = [
      diag.headersPresent?.xForwardedProto
        ? `X-Forwarded-Proto: ${diag.headersPresent.xForwardedProto}`
        : t('settings', 'diagNoXfpMeta')
    ];
    if (diag.headersPresent?.xForwardedHost) {
      transportMetaParts.push(`X-Forwarded-Host: ${diag.headersPresent.xForwardedHost}`);
    }

    const strip = statStrip([
      {
        label: t('settings', 'diagClientIpLabel'),
        value: h('code', { className: 'diag-ip-val' }, diag.clientIp || '-'),
        aside: createTag({
          tone: diag.source === 'socket' ? 'outline' : 'info',
          text: sourceLabel(diag.source)
        }),
        meta: diag.isDirectLoopback
          ? t('settings', 'diagDirectLoopbackMeta')
          : (diag.peerTrusted ? t('settings', 'diagPeerTrustedMeta') : t('settings', 'diagPeerDirectMeta'))
      },
      {
        label: t('settings', 'diagChainLabel'),
        value: h('code', { className: 'diag-chain-val' }, diag.directIp || '-'),
        aside: createTag({
          tone: diag.peerTrusted ? 'success' : 'neutral',
          text: diag.peerTrusted ? t('settings', 'diagTrustedTag') : t('settings', 'diagDirectTag')
        }),
        meta: chainText
      },
      {
        label: t('settings', 'diagTransportLabel'),
        value: diag.isSecure ? 'HTTPS' : 'HTTP',
        aside: createTag({
          tone: diag.isSecure ? 'success' : 'outline',
          text: t('settings', 'diagActiveWsTag', { count: activeWsCount })
        }),
        meta: transportMetaParts.join(' · ')
      }
    ]);

    diagHost.appendChild(strip);

    const warnMsg = warningText(diag.warning);
    if (warnMsg) {
      diagHost.appendChild(createNotice({ level: 'warn', compact: true, body: warnMsg }));
    }

    if (
      diag.requestHost &&
      typeof window !== 'undefined' &&
      window.location &&
      window.location.host
    ) {
      const proto = window.location.protocol;
      const browserHost = normalizeHostForProtocol(window.location.host, proto);
      const reqHost = normalizeHostForProtocol(diag.requestHost, proto);
      if (browserHost && reqHost && reqHost !== browserHost) {
        const browserHostname = String(window.location.hostname || '').trim().toLowerCase();
        const publicHosts = String(ctx.state.status?.publicHost || '')
          .split(/[\r\n,;]+/)
          .map((item) => normalizeHostForProtocol(item, proto))
          .filter(Boolean);
        const coveredByPublicHost = publicHosts.some((entry) => (
          entry === browserHost || (browserHostname && entry === browserHostname)
        ));

        const xfhRaw = String(diag.headersPresent?.xForwardedHost || '').split(',')[0].trim();
        const xfhHost = normalizeHostForProtocol(xfhRaw, proto);
        const coveredByXfh = Boolean(wsTrustForwardedHostCb.checked) &&
          Boolean(diag.peerTrusted) &&
          Boolean(xfhHost) &&
          xfhHost === browserHost;

        if (!coveredByPublicHost && !coveredByXfh) {
          diagHost.appendChild(
            createNotice({
              level: 'warn',
              compact: true,
              body: t('settings', 'diagWarnHostMismatch', {
                requestHost: diag.requestHost,
                browserHost: window.location.host
              })
            })
          );
        }
      }
    }
  }

  function stopConfirmTimer() {
    if (confirmTimerId) {
      clearInterval(confirmTimerId);
      confirmTimerId = null;
    }
    if (confirmRefreshTimeoutId) {
      clearTimeout(confirmRefreshTimeoutId);
      confirmRefreshTimeoutId = null;
    }
  }

  function renderPendingBanner() {
    stopConfirmTimer();
    clear(pendingBannerHost);
    if (!pendingConfirm || !pendingConfirm.token) return;

    const activeToken = pendingConfirm.token;
    const fallbackRem = Math.max(0, Math.ceil(((pendingConfirm.expiresAt || 0) - Date.now()) / 1000));
    const hasRemainingSec = pendingConfirm.remainingSec !== null &&
      pendingConfirm.remainingSec !== undefined &&
      pendingConfirm.remainingSec !== '' &&
      Number.isFinite(Number(pendingConfirm.remainingSec));
    const initialRemSec = hasRemainingSec
      ? Math.max(0, Number(pendingConfirm.remainingSec))
      : fallbackRem;
    const localDeadline = Date.now() + initialRemSec * 1000;

    const countdownEl = h('span', { className: 'diag-countdown' });
    const updateCountdown = (isIntervalTick = false) => {
      if (isIntervalTick && !pendingBannerHost.isConnected) {
        stopConfirmTimer();
        return;
      }
      const rem = Math.max(0, Math.ceil((localDeadline - Date.now()) / 1000));
      countdownEl.textContent = t('settings', 'ipAclConfirmCountdown', { seconds: rem });
      if (rem <= 0) {
        stopConfirmTimer();
        pendingConfirm = null;
        clear(pendingBannerHost);
        confirmRefreshTimeoutId = setTimeout(() => {
          confirmRefreshTimeoutId = null;
          ctx.actions.refreshStatus().then(() => ctx.actions.renderMain()).catch(() => {});
        }, 600);
      }
    };
    updateCountdown(false);
    if (!pendingConfirm) return;
    confirmTimerId = setInterval(() => updateCountdown(true), 1000);

    const confirmBtn = button({
      variant: 'primary',
      size: 'sm',
      iconName: 'check',
      label: t('settings', 'ipAclConfirmBtn'),
      onClick: async () => {
        confirmBtn.disabled = true;
        const r = await apiJson(`${ctx.adminPath}/api/security/confirm`, {
          method: 'POST',
          json: { token: activeToken }
        });
        if (!r.ok) {
          showToast(r.message, { type: 'error', errorCode: r.errorCode });
          confirmBtn.disabled = false;
          return;
        }
        stopConfirmTimer();
        pendingConfirm = null;
        clear(pendingBannerHost);
        showToast(t('settings', 'ipAclConfirmedToast'), 'success');
        await ctx.actions.refreshStatus();
      }
    });

    const rollbackBtn = button({
      variant: 'danger',
      size: 'sm',
      iconName: 'refresh',
      label: t('settings', 'ipAclRollbackBtn'),
      onClick: async () => {
        rollbackBtn.disabled = true;
        const r = await apiJson(`${ctx.adminPath}/api/security/rollback`, {
          method: 'POST',
          json: { token: activeToken }
        });
        if (!r.ok) {
          showToast(r.message, { type: 'error', errorCode: r.errorCode });
          rollbackBtn.disabled = false;
          return;
        }
        stopConfirmTimer();
        pendingConfirm = null;
        showToast(t('settings', 'ipAclRolledBackToast'), 'info');
        await ctx.actions.refreshStatus();
        ctx.actions.renderMain();
      }
    });

    pendingBannerHost.appendChild(
      createNotice({
        level: 'warn',
        title: t('settings', 'ipAclConfirmTitle'),
        body: h('div', null,
          h('div', null, t('settings', 'ipAclConfirmBody')),
          countdownEl
        ),
        actions: actions(confirmBtn, rollbackBtn)
      })
    );
  }

  async function runPreview({ silent = false } = {}) {
    clear(previewNoticeHost);
    const payload = collectPayload();
    const r = await apiJson(`${ctx.adminPath}/api/security/preview`, {
      method: 'POST',
      json: payload
    });
    if (!r.ok) {
      if (!silent) showToast(r.message, { type: 'error', errorCode: r.errorCode });
      return null;
    }

    const d = r.data;
    if (d.diagnostics) {
      currentDiag = d.diagnostics;
      renderDiagnostics(currentDiag, currentActiveWs);
    }

    if (d.invalidClientIpHeader !== null && d.invalidClientIpHeader !== undefined && d.invalidClientIpHeader !== false) {
      const badHeader = d.invalidClientIpHeader === true
        ? (payload.clientIpHeader || '-')
        : (String(d.invalidClientIpHeader) || '-');
      previewNoticeHost.appendChild(
        createNotice({
          level: 'danger',
          compact: true,
          body: t('settings', 'previewInvalidClientIpHeader', { header: badHeader })
        })
      );
      return d;
    }

    if (d.invalidCookieSameSite !== null && d.invalidCookieSameSite !== undefined && d.invalidCookieSameSite !== false) {
      const badSameSite = d.invalidCookieSameSite === true
        ? (payload.cookieSameSite || '-')
        : (String(d.invalidCookieSameSite) || '-');
      previewNoticeHost.appendChild(
        createNotice({
          level: 'danger',
          compact: true,
          body: t('errors', 'REQ_FIELD_INVALID', { field: `cookieSameSite (${badSameSite})` })
        })
      );
      return d;
    }

    if (d.invalidOriginVerifyHeader !== null && d.invalidOriginVerifyHeader !== undefined && d.invalidOriginVerifyHeader !== false) {
      const badOvHeader = d.invalidOriginVerifyHeader === true
        ? (payload.originVerify?.header || '-')
        : (String(d.invalidOriginVerifyHeader) || '-');
      previewNoticeHost.appendChild(
        createNotice({
          level: 'danger',
          compact: true,
          body: t('settings', 'previewInvalidOriginVerifyHeader', { header: badOvHeader })
        })
      );
      return d;
    }

    if (d.missingOriginVerifySecret) {
      previewNoticeHost.appendChild(
        createNotice({
          level: 'danger',
          compact: true,
          body: t('settings', 'previewMissingOriginVerifySecret')
        })
      );
      return d;
    }

    if (!d.valid && Array.isArray(d.invalidEntries) && d.invalidEntries.length > 0) {
      const bad = d.invalidEntries.map((e) => e.raw).join(', ');
      previewNoticeHost.appendChild(
        createNotice({
          level: 'danger',
          compact: true,
          body: t('settings', 'previewInvalidEntries', { entries: bad })
        })
      );
      return d;
    }

    if (d.verdict && (d.verdict.wouldSelfLockout || d.verdict.reason === 'origin_verify_mismatch')) {
      const isOvLockout = d.verdict.reason === 'origin_verify_mismatch';
      previewNoticeHost.appendChild(
        createNotice({
          level: 'danger',
          compact: true,
          title: isOvLockout
            ? t('settings', 'previewOriginVerifyLockoutTitle')
            : t('settings', 'previewSelfLockoutTitle'),
          body: isOvLockout
            ? t('settings', 'previewOriginVerifyLockoutBody', { header: payload.originVerify?.header || 'x-origin-secret' })
            : t('settings', 'previewSelfLockoutBody', { ip: d.diagnostics?.clientIp || 'unknown' })
        })
      );
      return d;
    }

    if (!silent) {
      previewNoticeHost.appendChild(
        createNotice({
          level: 'success',
          compact: true,
          body: t('settings', 'previewAllowBody', {
            ip: d.diagnostics?.clientIp || 'unknown',
            source: sourceLabel(d.diagnostics?.source)
          })
        })
      );
    }
    return d;
  }

  // Dynamic row visibility
  const headerRow = settingRow({
    label: envLockLabel(t('settings', 'clientIpHeaderLabel'), clientIpHeaderEnvLocked),
    htmlFor: 'cfgClientIpHeader',
    desc: t('settings', 'clientIpHeaderDesc'),
    control: clientIpHeaderSelect
  });
  const customHeaderRow = settingRow({
    label: envLockLabel(t('settings', 'customClientIpHeaderLabel'), clientIpHeaderEnvLocked),
    htmlFor: 'cfgCustomClientIpHeader',
    desc: t('settings', 'customClientIpHeaderDesc'),
    control: customIpHeaderInput
  });
  const proxiesRow = settingRow({
    label: envLockLabel(t('settings', 'trustedProxiesLabel'), trustedProxiesEnvLocked),
    htmlFor: 'cfgTrustedProxies',
    desc: t('settings', 'trustedProxiesDesc'),
    control: trustedProxiesArea,
    wide: true
  });
  const wsTrustForwardedHostRow = settingRow({
    label: envLockLabel(t('settings', 'wsTrustForwardedHostLabel'), wsTrustFwdHostEnvLocked),
    htmlFor: 'cfgWsTrustForwardedHost',
    desc: t('settings', 'wsTrustForwardedHostDesc'),
    control: wsTrustForwardedHostCb,
    auto: true
  });
  const healthzMinimalRow = settingRow({
    label: envLockLabel(t('settings', 'healthzPublicMinimalLabel'), healthzMinimalEnvLocked),
    htmlFor: 'cfgHealthzPublicMinimal',
    desc: t('settings', 'healthzPublicMinimalDesc'),
    control: healthzPublicMinimalCb,
    auto: true
  });
  const cookieSameSiteRow = settingRow({
    label: envLockLabel(t('settings', 'cookieSameSiteLabel'), cookieSameSiteEnvLocked),
    htmlFor: 'cfgCookieSameSite',
    desc: t('settings', 'cookieSameSiteDesc'),
    control: cookieSameSiteSelect
  });
  const originVerifyEnabledRow = settingRow({
    label: envLockLabel(t('settings', 'originVerifyEnabledLabel'), originVerifyEnabledEnvLocked),
    htmlFor: 'cfgOriginVerifyEnabled',
    desc: t('settings', 'originVerifyEnabledDesc'),
    control: originVerifyEnabledCb,
    auto: true
  });
  const originVerifyHeaderRow = settingRow({
    label: envLockLabel(t('settings', 'originVerifyHeaderLabel'), originVerifyHeaderEnvLocked),
    htmlFor: 'cfgOriginVerifyHeader',
    desc: t('settings', 'originVerifyHeaderDesc'),
    control: originVerifyHeaderInput
  });
  const originVerifySecretRow = settingRow({
    label: envLockLabel(t('settings', 'originVerifySecretLabel'), originVerifySecretEnvLocked),
    htmlFor: 'cfgOriginVerifySecret',
    desc: h('div', { className: 'field-stack' },
      h('span', null, t('settings', 'originVerifySecretDesc')),
      clearOriginVerifySecretRow
    ),
    control: originVerifySecretInput
  });
  const originVerifyBypassRow = settingRow({
    label: t('settings', 'originVerifyBypassLoopbackLabel'),
    htmlFor: 'cfgOriginVerifyBypassLoopback',
    desc: t('settings', 'originVerifyBypassLoopbackDesc'),
    control: originVerifyBypassLoopbackCb,
    auto: true
  });

  const addMyIpBtn = button({
    size: 'sm',
    iconName: 'plus',
    label: t('settings', 'ipAddCurrentBtn'),
    disabled: allowEnvLocked,
    onClick: () => {
      const ip = currentDiag?.clientIp;
      if (!ip || ip === 'unknown') {
        showToast(t('settings', 'ipAddCurrentUnavailable'), 'error');
        return;
      }
      const existing = parseLines(allowlistArea.value);
      if (!existing.includes(ip)) {
        allowlistArea.value = existing.length > 0 ? `${allowlistArea.value.trimEnd()}\n${ip}` : ip;
        showToast(t('settings', 'ipAddCurrentDone', { ip }), 'success');
      } else {
        showToast(t('settings', 'ipAddCurrentExists', { ip }), 'info');
      }
      runPreview({ silent: true });
    }
  });

  const allowlistRow = settingRow({
    label: envLockLabel(t('settings', 'ipAllowlistLabel'), allowEnvLocked),
    htmlFor: 'cfgIpAllowlist',
    desc: h('div', { className: 'field-stack' },
      h('span', null, t('settings', 'ipAllowlistDesc')),
      h('div', { className: 'actions' }, addMyIpBtn)
    ),
    control: allowlistArea,
    wide: true
  });

  const denylistRow = settingRow({
    label: envLockLabel(t('settings', 'ipDenylistLabel'), denyEnvLocked),
    htmlFor: 'cfgIpDenylist',
    desc: t('settings', 'ipDenylistDesc'),
    control: denylistArea,
    wide: true
  });

  const bypassRow = settingRow({
    label: t('settings', 'ipBypassLoopbackLabel'),
    htmlFor: 'cfgIpBypassLoopback',
    desc: t('settings', 'ipBypassLoopbackDesc'),
    control: bypassLoopbackCb,
    auto: true
  });

  function syncVisibility() {
    const tp = Boolean(trustProxyCb.checked);
    headerRow.hidden = !tp;
    customHeaderRow.hidden = !tp || clientIpHeaderSelect.value !== CUSTOM_HEADER_VALUE;
    proxiesRow.hidden = !tp;
    wsTrustForwardedHostRow.hidden = !tp;

    const ovOn = Boolean(originVerifyEnabledCb.checked);
    const canClearOriginSecret = currentHasOriginSecret && !originVerifySecretEnvLocked;
    originVerifyHeaderRow.hidden = !ovOn;
    originVerifySecretRow.hidden = !ovOn && !canClearOriginSecret;
    originVerifyBypassRow.hidden = !ovOn;
    clearOriginVerifySecretRow.hidden = !canClearOriginSecret;

    const mode = aclModeSelect.value || 'off';
    allowlistRow.hidden = mode !== 'allowlist' && mode !== 'both';
    denylistRow.hidden = mode !== 'denylist' && mode !== 'both';
    bypassRow.hidden = mode === 'off';
  }

  presetSelect.addEventListener('change', () => {
    const v = presetSelect.value;
    if (v === 'direct') {
      if (!trustProxyEnvLocked) trustProxyCb.checked = false;
    } else if (v === 'reverse-proxy') {
      if (!trustProxyEnvLocked) trustProxyCb.checked = true;
      if (!clientIpHeaderEnvLocked) clientIpHeaderSelect.value = 'x-forwarded-for';
      if (!trustedProxiesEnvLocked) trustedProxiesArea.value = '';
    } else if (v === 'cloudflare') {
      if (!trustProxyEnvLocked) trustProxyCb.checked = true;
      if (!clientIpHeaderEnvLocked) clientIpHeaderSelect.value = 'cf-connecting-ip';
      if (!trustedProxiesEnvLocked) trustedProxiesArea.value = '';
    } else if (v === 'custom') {
      if (!trustProxyEnvLocked) trustProxyCb.checked = true;
    }
    syncVisibility();
    runPreview({ silent: true });
  });

  function syncPresetFromControls() {
    presetSelect.value = detectPreset({
      trustProxy: trustProxyCb.checked,
      trustedProxies: parseLines(trustedProxiesArea.value),
      clientIpHeader: clientIpHeaderSelect.value === CUSTOM_HEADER_VALUE
        ? CUSTOM_HEADER_VALUE
        : effectiveClientIpHeader()
    });
  }

  trustProxyCb.addEventListener('change', () => {
    syncPresetFromControls();
    syncVisibility();
    runPreview({ silent: true });
  });

  clientIpHeaderSelect.addEventListener('change', () => {
    syncPresetFromControls();
    syncVisibility();
    runPreview({ silent: true });
  });

  customIpHeaderInput.addEventListener('change', () => {
    syncPresetFromControls();
    runPreview({ silent: true });
  });

  trustedProxiesArea.addEventListener('change', () => {
    syncPresetFromControls();
    runPreview({ silent: true });
  });

  healthzPublicMinimalCb.addEventListener('change', () => {
    syncVisibility();
    runPreview({ silent: true });
  });

  cookieSameSiteSelect.addEventListener('change', () => {
    syncVisibility();
    runPreview({ silent: true });
  });

  wsTrustForwardedHostCb.addEventListener('change', () => {
    syncVisibility();
    renderDiagnostics(currentDiag, currentActiveWs);
    runPreview({ silent: true });
  });

  originVerifyEnabledCb.addEventListener('change', () => {
    syncVisibility();
    runPreview({ silent: true });
  });

  originVerifyHeaderInput.addEventListener('change', () => {
    runPreview({ silent: true });
  });

  originVerifySecretInput.addEventListener('input', () => {
    if (originVerifySecretInput.value.trim() && clearOriginVerifySecretCb.checked) {
      clearOriginVerifySecretCb.checked = false;
    }
  });

  originVerifySecretInput.addEventListener('change', () => {
    runPreview({ silent: true });
  });

  clearOriginVerifySecretCb.addEventListener('change', () => {
    if (clearOriginVerifySecretCb.checked && originVerifySecretInput.value) {
      originVerifySecretInput.value = '';
    }
    runPreview({ silent: true });
  });

  originVerifyBypassLoopbackCb.addEventListener('change', () => {
    syncVisibility();
    runPreview({ silent: true });
  });

  aclModeSelect.addEventListener('change', () => {
    syncVisibility();
    runPreview({ silent: true });
  });

  const applyBtn = button({
    variant: 'primary',
    iconName: 'shield',
    label: t('settings', 'securityApplyBtn'),
    onClick: async () => {
      applyBtn.disabled = true;
      const submittedPayload = collectPayload();
      const r = await apiJson(`${ctx.adminPath}/api/security/apply`, {
        method: 'POST',
        json: submittedPayload
      });
      applyBtn.disabled = false;
      if (!r.ok) {
        showToast(r.message, { type: 'error', errorCode: r.errorCode });
        await runPreview({ silent: true });
        return;
      }
      const d = r.data || {};
      currentHasOriginSecret = Boolean(d.originVerify?.hasSecret);
      originVerifySecretInput.value = '';
      clearOriginVerifySecretCb.checked = false;
      originVerifySecretInput.placeholder = currentHasOriginSecret
        ? t('settings', 'originVerifySecretSetPlaceholder')
        : t('settings', 'originVerifySecretUnsetPlaceholder');
      if (d.originVerify?.header) {
        originVerifyHeaderInput.value = d.originVerify.header;
      }
      if (d.clientIpHeader && clientIpHeaderSelect.value === CUSTOM_HEADER_VALUE) {
        customIpHeaderInput.value = d.clientIpHeader;
      }
      syncVisibility();
      if (d.diagnostics) {
        currentDiag = d.diagnostics;
        currentActiveWs = Number(d.activeWsCount) || 0;
        renderDiagnostics(currentDiag, currentActiveWs);
      }
      clear(previewNoticeHost);
      pendingConfirm = d.pendingConfirm || null;
      renderPendingBanner();

      if (d.kickedWsCount > 0) {
        showToast(t('settings', 'securityAppliedKickedToast', { count: d.kickedWsCount }), 'success');
      } else {
        showToast(t('settings', 'securityAppliedToast'), 'success');
      }
      await ctx.actions.refreshStatus();
    }
  });

  const previewBtn = button({
    iconName: 'refresh',
    label: t('settings', 'securityPreviewBtn'),
    onClick: () => runPreview({ silent: false })
  });

  syncVisibility();
  renderDiagnostics(currentDiag, currentActiveWs);
  renderPendingBanner();

  const emergencyNotice = createNotice({
    level: 'info',
    compact: true,
    body: richText(t('settings', 'ipAclBreakGlassHint'))
  });

  return section({
    title: t('settings', 'sectionNetworkSecurity'),
    desc: t('settings', 'sectionNetworkSecurityDesc'),
    aside: createTag({ tone: 'success', text: t('settings', 'hotAppliesTag') }),
    children: [
      diagHost,
      pendingBannerHost,
      previewNoticeHost,
      settingRow({
        label: envLockLabel(t('settings', 'proxyPresetLabel'), presetEnvLocked),
        htmlFor: 'cfgProxyPreset',
        desc: t('settings', 'proxyPresetDesc'),
        control: presetSelect
      }),
      settingRow({
        label: envLockLabel(t('settings', 'trustProxyLabel'), trustProxyEnvLocked),
        htmlFor: 'cfgTrustProxy',
        desc: t('settings', 'trustProxyDesc'),
        control: trustProxyCb,
        auto: true
      }),
      headerRow,
      customHeaderRow,
      proxiesRow,
      wsTrustForwardedHostRow,
      healthzMinimalRow,
      cookieSameSiteRow,
      originVerifyEnabledRow,
      originVerifyHeaderRow,
      originVerifySecretRow,
      originVerifyBypassRow,
      settingRow({
        label: envLockLabel(t('settings', 'ipAclModeLabel'), aclModeEnvLocked),
        htmlFor: 'cfgIpAclMode',
        desc: t('settings', 'ipAclModeDesc'),
        control: aclModeSelect
      }),
      allowlistRow,
      denylistRow,
      bypassRow,
      emergencyNotice,
      formFooter(applyBtn, previewBtn)
    ]
  });
}
