'use strict';

/**
 * DSH HTTP/WS reverse proxy with:
 *   - Native streaming passthrough for JS/CSS/plugins (preserving upstream br/gzip compression)
 *   - HTML-only polyfill injection (only `/` and `*.html` request `accept-encoding: identity`)
 *   - Upstream header-wait timeout (504) and graceful 502 status pages with dynamic ADMIN_PATH
 *   - Upstream 401 session cookie invalidation & re-exchange
 */

const httpProxy = require('http-proxy');
const session = require('../auth/session');
const trustBoundary = require('../auth/trust-boundary');
const { negotiateLocale } = require('../i18n/negotiate');
const { translateServerMessage } = require('../i18n/errors');
const { renderUpstreamTimeoutPage, renderUpstreamBadGatewayPage } = require('../http/pages');
const { attachHtmlInjection } = require('./html-inject');

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLargeStreamingUploadPath(pathname) {
  return (
    pathname === '/api/deepseek-chat-import/archive' ||
    pathname === '/api/session/uploadFileBinary'
  );
}

function isOAuthCallbackPath(pathname) {
  return pathname === '/oauth/callback' || pathname.startsWith('/mcp/oauth/callback/');
}

function shouldDowngradeEncodingForHtml(pathname) {
  return pathname === '/' || pathname.endsWith('.html') || pathname.endsWith('.htm');
}

function resolveOAuthCallbackHost(req, runtimeConfig) {
  const fallbackPort = (runtimeConfig && Number(runtimeConfig.proxyPort)) || 3080;
  const headers = (req && req.headers) || {};
  const trustedPeer = trustBoundary.isTrustedProxyPeer(req, runtimeConfig);
  const xfh = trustedPeer && typeof headers['x-forwarded-host'] === 'string'
    ? headers['x-forwarded-host'].split(',')[0].trim()
    : '';
  const rawHost = xfh || String(headers.host || '').trim();
  if (!rawHost || rawHost.includes('@')) return 'localhost:' + fallbackPort;

  if (/^[^\s/:?#]+:0+$|^\[[^\]]+\]:0+$/.test(rawHost)) {
    return 'localhost:' + fallbackPort;
  }

  const isSecure = session.isSecureRequest(req, runtimeConfig);
  const scheme = isSecure ? 'https://' : 'http://';
  let parsed;
  try {
    parsed = new URL(scheme + rawHost);
  } catch {
    return 'localhost:' + fallbackPort;
  }

  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    return 'localhost:' + fallbackPort;
  }

  let port = parsed.port;
  if (!port && trustedPeer && typeof headers['x-forwarded-port'] === 'string') {
    const xfp = headers['x-forwarded-port'].split(',')[0].trim();
    if (/^[1-9][0-9]*$/.test(xfp)) port = xfp;
  }
  if (!port) {
    port = isSecure ? '443' : '80';
  }
  const portNum = Number(port);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return 'localhost:' + fallbackPort;
  }

  const hostname = LOOPBACK_HOSTS.has(parsed.hostname) ? parsed.hostname : 'localhost';
  return hostname + ':' + portNum;
}

async function alignHeadersForDsh(req, runtimeConfig, dshManager, opts = null) {
  delete req.headers.expect;
  const pathname = (req.url || '/').split('?')[0];
  const isOAuthCallback = pathname === '/oauth/callback';
  const isPublicPassthrough = Boolean(opts && opts.publicPassthrough) || isOAuthCallback;

  if (isOAuthCallback) {
    req.headers.host = resolveOAuthCallbackHost(req, runtimeConfig);
  } else {
    req.headers.host = '127.0.0.1:' + runtimeConfig.dshPort;
    if (req.headers.origin) req.headers.origin = runtimeConfig.dshTarget;
    if (req.headers['sec-fetch-site'] === 'cross-site') req.headers['sec-fetch-site'] = 'same-origin';
  }

  // Only downgrade compression for HTML entry documents; JS/CSS/plugins stream natively compressed
  if (shouldDowngradeEncodingForHtml(pathname)) {
    req.headers['accept-encoding'] = 'identity';
  }

  if (!isPublicPassthrough && dshManager && typeof dshManager.ensureValidUpstreamCookie === 'function') {
    const upstreamCookie = await dshManager.ensureValidUpstreamCookie();
    if (upstreamCookie) {
      const existing = req.headers.cookie || '';
      req.headers.cookie = existing ? existing + '; ' + upstreamCookie : upstreamCookie;
    }
  }
}

function respondUpstreamTimeout(req, res, runtimeConfig, effectiveTimeoutMs) {
  if (!res || typeof res.writeHead !== 'function' || res.headersSent || res.writableEnded) return;
  const isHtml = String((req.headers && req.headers.accept) || '').includes('text/html');
  if (isHtml) {
    return renderUpstreamTimeoutPage(req, res, runtimeConfig);
  }
  const locale = negotiateLocale(req);
  const effectiveMs = Number(effectiveTimeoutMs) || runtimeConfig.proxyTimeoutMs || 30000;
  const seconds = Math.round(effectiveMs / 1000);
  const message = translateServerMessage(locale, 'UPSTREAM_TIMEOUT', { seconds });
  res.writeHead(504, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Retry-After': '5'
  });
  res.end(
    JSON.stringify({
      ok: false,
      errorCode: 'UPSTREAM_TIMEOUT',
      params: { seconds },
      error: 'upstream_timeout',
      message
    })
  );
}

function createDshProxy({ runtimeConfig, dshManager }) {
  const proxy = httpProxy.createProxyServer({
    target: runtimeConfig.dshTarget,
    ws: true,
    changeOrigin: true
  });

  proxy.on('proxyReq', (proxyReq, req) => {
    try {
      req.__dshProxyReq = proxyReq;
      const reqPath = String((req && req.url) || '/').split('?')[0];
      if (reqPath === '/oauth/callback' && req) {
        proxyReq.setHeader('host', resolveOAuthCallbackHost(req, runtimeConfig));
      }
    } catch {}
  });

  proxy.on('proxyReqWs', (proxyReq, req) => {
    try {
      req.__dshWsProxyReq = proxyReq;
    } catch {}
    const clearWs = () => {
      if (req.__dshWsTimer) {
        clearTimeout(req.__dshWsTimer);
        req.__dshWsTimer = null;
      }
    };
    proxyReq.on('upgrade', () => {
      req.__dshWsOpened = true;
      clearWs();
    });
    proxyReq.on('response', (res) => {
      clearWs();
      if (res && res.statusCode === 401 && dshManager) {
        if (typeof dshManager.invalidateUpstreamCookie === 'function') {
          try {
            dshManager.invalidateUpstreamCookie();
          } catch {}
        }
        if (typeof dshManager.exchangeSessionCookie === 'function') {
          dshManager.exchangeSessionCookie().catch(() => {});
        }
      }
    });
    proxyReq.on('error', clearWs);
    proxyReq.on('close', clearWs);
  });

  proxy.on('proxyRes', (proxyRes, req, res) => {
    if (req && req.__dshProxyTimer) {
      clearTimeout(req.__dshProxyTimer);
      req.__dshProxyTimer = null;
    }
    if (res && res.writableEnded) {
      try {
        proxyRes.destroy();
      } catch {}
      return;
    }

    if (proxyRes.statusCode === 401 && dshManager) {
      if (typeof dshManager.invalidateUpstreamCookie === 'function') {
        try {
          dshManager.invalidateUpstreamCookie();
        } catch {}
      }
      if (typeof dshManager.exchangeSessionCookie === 'function') {
        dshManager.exchangeSessionCookie().catch(() => {});
      }
    }

    const reqPath = String((req && req.url) || '/').split('?')[0];
    const ct = String(proxyRes.headers['content-type'] || '').toLowerCase();
    if (ct.includes('text/event-stream')) {
      proxyRes.headers['x-accel-buffering'] = 'no';
      proxyRes.headers['cache-control'] = 'no-cache, no-transform';
      if (res && typeof res.setHeader === 'function' && !res.headersSent) {
        res.setHeader('X-Accel-Buffering', 'no');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
      }
    } else if (ct.includes('text/html') && !isOAuthCallbackPath(reqPath)) {
      attachHtmlInjection(proxyRes, res);
    } else if (ct.includes('text/html') && isOAuthCallbackPath(reqPath)) {
      if (!proxyRes.headers['cache-control']) {
        proxyRes.headers['cache-control'] = 'private, no-store';
        if (res && typeof res.setHeader === 'function' && !res.headersSent) {
          res.setHeader('Cache-Control', 'private, no-store');
        }
      }
    } else if (!ct.includes('text/html')) {
      if ((reqPath.startsWith('/api/') || proxyRes.headers['set-cookie']) && !proxyRes.headers['cache-control']) {
        proxyRes.headers['cache-control'] = 'private, no-store';
        if (res && typeof res.setHeader === 'function' && !res.headersSent) {
          res.setHeader('Cache-Control', 'private, no-store');
        }
      }
    }
    // Non-HTML (JS, CSS, plugins, binary, streams): zero interception, native compressed streaming
  });

  proxy.on('error', (err, req, res) => {
    if (req && req.__dshProxyTimer) {
      clearTimeout(req.__dshProxyTimer);
      req.__dshProxyTimer = null;
    }
    if (req && req.__dshWsTimer) {
      clearTimeout(req.__dshWsTimer);
      req.__dshWsTimer = null;
    }
    if (req && (req.__dshProxyTimedOut || req.__dshWsTimedOut)) return;

    console.warn('[dsh-proxy] 上游连接等待中 (DSH 启动/停止阶段):', err.message);
    if (!res || typeof res.writeHead !== 'function' || res.headersSent || res.writableEnded) return;

    const isHtml = String((req.headers && req.headers.accept) || '').includes('text/html');
    if (isHtml) {
      return renderUpstreamBadGatewayPage(req, res, runtimeConfig, dshManager);
    }

    const locale = negotiateLocale(req);
    let errorCode = 'UPSTREAM_STARTING';
    let params = {};
    if (dshManager && dshManager.manualStopped) {
      errorCode = 'UPSTREAM_STOPPED';
    } else if (dshManager && dshManager.lastExitInfo && !dshManager.proc) {
      errorCode = 'UPSTREAM_EXITED';
      params = { code: dshManager.lastExitInfo.code ?? -1 };
    }
    const errorMsg = translateServerMessage(locale, errorCode, params);
    res.writeHead(502, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(
      JSON.stringify({
        ok: false,
        errorCode,
        params,
        error: errorMsg,
        exitInfo: dshManager ? dshManager.lastExitInfo : null
      })
    );
  });

  function web(req, res) {
    const pathname = String((req && req.url) || '/').split('?')[0];
    const baseTimeoutMs = runtimeConfig.proxyTimeoutMs;
    const isLargeUpload = isLargeStreamingUploadPath(pathname);
    const timeoutMs = !baseTimeoutMs
      ? baseTimeoutMs
      : isLargeUpload
        ? Math.max(baseTimeoutMs, 120000)
        : isOAuthCallbackPath(pathname)
          ? Math.max(baseTimeoutMs, 35000)
          : baseTimeoutMs;
    if (!timeoutMs) return proxy.web(req, res);

    let fired = false;
    const armTimer = (waitMs) => {
      if (fired || res.headersSent || res.writableEnded) return;
      if (req.__dshProxyTimer) {
        clearTimeout(req.__dshProxyTimer);
      }
      const timer = setTimeout(() => {
        if (fired || res.headersSent || res.writableEnded) return;
        fired = true;
        req.__dshProxyTimedOut = true;
        console.warn('[dsh-proxy] 上游 ' + waitMs + 'ms 未返回响应头，返回 504:', req.method, req.url);
        try {
          if (req.__dshProxyReq) req.__dshProxyReq.destroy(new Error('dsh_proxy_timeout'));
        } catch {}
        respondUpstreamTimeout(req, res, runtimeConfig, waitMs);
      }, waitMs);
      if (timer.unref) timer.unref();
      req.__dshProxyTimer = timer;
    };

    armTimer(timeoutMs);

    const onReqProgress = () => {
      if (!fired && req.__dshProxyTimer) {
        armTimer(timeoutMs);
      }
    };
    if (req && typeof req.on === 'function') {
      req.on('data', onReqProgress);
      req.on('end', onReqProgress);
    }

    const clear = () => {
      if (req && typeof req.removeListener === 'function') {
        req.removeListener('data', onReqProgress);
        req.removeListener('end', onReqProgress);
      }
      if (req.__dshProxyTimer) {
        clearTimeout(req.__dshProxyTimer);
        req.__dshProxyTimer = null;
      }
    };
    res.on('close', clear);
    res.on('finish', clear);
    proxy.web(req, res);
  }

  return {
    proxy,
    web,
    ws: (req, socket, head) => proxy.ws(req, socket, head),
    alignHeaders: (req, opts) => alignHeadersForDsh(req, runtimeConfig, dshManager, opts)
  };
}

module.exports = {
  isLargeStreamingUploadPath,
  isOAuthCallbackPath,
  shouldDowngradeEncodingForHtml,
  resolveOAuthCallbackHost,
  alignHeadersForDsh,
  createDshProxy
};
