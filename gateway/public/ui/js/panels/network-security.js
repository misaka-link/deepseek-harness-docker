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
  button, actions, section, settingRow, selectInput, switchInput, statStrip, formFooter
} from '../components/ui.js';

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

/**
 * Render the hot-apply Network Trust-Boundary & IP ACL section inside Settings.
 */
export function renderNetworkSecuritySection(ctx) {
  const { status } = ctx.state;
  const cfgSrc = status?.configSource || {};
  const initIpAcl = status?.ipAcl || { mode: 'off', allowlist: [], denylist: [], emergencyAllowlist: [], bypassLoopback: true };
  const initTrustedProxies = Array.isArray(status?.trustedProxies) ? status.trustedProxies : [];
  const initTrustProxy = Boolean(status?.trustProxy);
  const initHeader = status?.clientIpHeader || 'x-forwarded-for';

  let currentDiag = status?.clientDiagnostics || null;
  let currentActiveWs = Number(status?.activeWsCount) || 0;
  let pendingConfirm = status?.pendingSecurityConfirm || null;
  let confirmTimerId = null;

  const diagHost = h('div', { className: 'security-diag-host' });
  const previewNoticeHost = h('div', { className: 'security-preview-host' });
  const pendingBannerHost = h('div', { className: 'security-pending-host' });

  const trustProxyEnvLocked = cfgSrc.trustProxy === 'env';
  const trustedProxiesEnvLocked = cfgSrc.trustedProxies === 'env';
  const clientIpHeaderEnvLocked = cfgSrc.clientIpHeader === 'env';
  const aclModeEnvLocked = cfgSrc.ipAclMode === 'env';
  const allowEnvLocked = cfgSrc.ipAllowlist === 'env';
  const denyEnvLocked = cfgSrc.ipDenylist === 'env';

  const presetSelect = selectInput(
    {
      id: 'cfgProxyPreset',
      disabled: trustProxyEnvLocked && clientIpHeaderEnvLocked && trustedProxiesEnvLocked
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
    clientIpHeader: initHeader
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
      h('option', { value: 'x-forwarded-for', selected: initHeader === 'x-forwarded-for' }, t('settings', 'clientIpHeaderXff')),
      h('option', { value: 'cf-connecting-ip', selected: initHeader === 'cf-connecting-ip' }, t('settings', 'clientIpHeaderCf')),
      h('option', { value: 'x-real-ip', selected: initHeader === 'x-real-ip' }, t('settings', 'clientIpHeaderXReal')),
      h('option', { value: 'true-client-ip', selected: initHeader === 'true-client-ip' }, t('settings', 'clientIpHeaderTrueClient')),
      h('option', { value: 'auto', selected: initHeader === 'auto' }, t('settings', 'clientIpHeaderAuto'))
    ]
  );

  const trustedProxiesArea = h('textarea', {
    id: 'cfgTrustedProxies',
    className: 'input textarea acl-textarea',
    rows: 3,
    disabled: trustedProxiesEnvLocked,
    value: initTrustedProxies.join('\n'),
    placeholder: t('settings', 'trustedProxiesPlaceholder')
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

  function collectPayload() {
    return {
      trustProxy: Boolean(trustProxyCb.checked),
      trustedProxies: parseLines(trustedProxiesArea.value),
      clientIpHeader: clientIpHeaderSelect.value || 'x-forwarded-for',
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
        meta: diag.headersPresent?.xForwardedProto
          ? `X-Forwarded-Proto: ${diag.headersPresent.xForwardedProto}`
          : t('settings', 'diagNoXfpMeta')
      }
    ]);

    diagHost.appendChild(strip);

    const warnMsg = warningText(diag.warning);
    if (warnMsg) {
      diagHost.appendChild(createNotice({ level: 'warn', compact: true, body: warnMsg }));
    }
  }

  function stopConfirmTimer() {
    if (confirmTimerId) {
      clearInterval(confirmTimerId);
      confirmTimerId = null;
    }
  }

  function renderPendingBanner() {
    stopConfirmTimer();
    clear(pendingBannerHost);
    if (!pendingConfirm || !pendingConfirm.token) return;

    const countdownEl = h('span', { className: 'diag-countdown' });
    const updateCountdown = () => {
      if (!pendingBannerHost.isConnected) {
        stopConfirmTimer();
        return;
      }
      const rem = Math.max(0, Math.ceil((pendingConfirm.expiresAt - Date.now()) / 1000));
      countdownEl.textContent = t('settings', 'ipAclConfirmCountdown', { seconds: rem });
      if (rem <= 0) {
        stopConfirmTimer();
        pendingConfirm = null;
        clear(pendingBannerHost);
        ctx.actions.refreshStatus().then(() => ctx.actions.renderMain()).catch(() => {});
      }
    };
    updateCountdown();
    confirmTimerId = setInterval(updateCountdown, 1000);

    const confirmBtn = button({
      variant: 'primary',
      size: 'sm',
      iconName: 'check',
      label: t('settings', 'ipAclConfirmBtn'),
      onClick: async () => {
        confirmBtn.disabled = true;
        const r = await apiJson(`${ctx.adminPath}/api/security/confirm`, {
          method: 'POST',
          json: { token: pendingConfirm.token }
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
          json: { token: pendingConfirm.token }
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

    if (d.verdict && d.verdict.wouldSelfLockout) {
      previewNoticeHost.appendChild(
        createNotice({
          level: 'danger',
          compact: true,
          title: t('settings', 'previewSelfLockoutTitle'),
          body: t('settings', 'previewSelfLockoutBody', { ip: d.diagnostics?.clientIp || 'unknown' })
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
    label: t('settings', 'clientIpHeaderLabel'),
    htmlFor: 'cfgClientIpHeader',
    desc: t('settings', 'clientIpHeaderDesc'),
    control: clientIpHeaderSelect
  });
  const proxiesRow = settingRow({
    label: t('settings', 'trustedProxiesLabel'),
    htmlFor: 'cfgTrustedProxies',
    desc: t('settings', 'trustedProxiesDesc'),
    control: trustedProxiesArea,
    wide: true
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
    label: t('settings', 'ipAllowlistLabel'),
    htmlFor: 'cfgIpAllowlist',
    desc: h('div', { className: 'field-stack' },
      h('span', null, t('settings', 'ipAllowlistDesc')),
      h('div', { className: 'actions' }, addMyIpBtn)
    ),
    control: allowlistArea,
    wide: true
  });

  const denylistRow = settingRow({
    label: t('settings', 'ipDenylistLabel'),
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
    proxiesRow.hidden = !tp;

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

  trustProxyCb.addEventListener('change', () => {
    presetSelect.value = detectPreset({
      trustProxy: trustProxyCb.checked,
      trustedProxies: parseLines(trustedProxiesArea.value),
      clientIpHeader: clientIpHeaderSelect.value
    });
    syncVisibility();
    runPreview({ silent: true });
  });

  clientIpHeaderSelect.addEventListener('change', () => {
    presetSelect.value = detectPreset({
      trustProxy: trustProxyCb.checked,
      trustedProxies: parseLines(trustedProxiesArea.value),
      clientIpHeader: clientIpHeaderSelect.value
    });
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
      const r = await apiJson(`${ctx.adminPath}/api/security/apply`, {
        method: 'POST',
        json: collectPayload()
      });
      applyBtn.disabled = false;
      if (!r.ok) {
        showToast(r.message, { type: 'error', errorCode: r.errorCode });
        await runPreview({ silent: true });
        return;
      }
      const d = r.data;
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
        label: t('settings', 'proxyPresetLabel'),
        htmlFor: 'cfgProxyPreset',
        desc: t('settings', 'proxyPresetDesc'),
        control: presetSelect
      }),
      settingRow({
        label: t('settings', 'trustProxyLabel'),
        htmlFor: 'cfgTrustProxy',
        desc: t('settings', 'trustProxyDesc'),
        control: trustProxyCb,
        auto: true
      }),
      headerRow,
      proxiesRow,
      settingRow({
        label: t('settings', 'ipAclModeLabel'),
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
