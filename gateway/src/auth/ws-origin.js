'use strict';

/**
 * WebSocket Origin verification (CSWSH protection).
 * By default strictly ignores x-forwarded-host (client-spoofable); only trusts the real Host header,
 * explicitly configured publicHosts, and loopback localhost variants for loopback peers.
 * When opts.trustForwardedHost is explicitly enabled AND the peer is a trusted proxy,
 * also accepts the validated first x-forwarded-host entry (preserving port isolation).
 */

const net = require('net');
const trustBoundary = require('./trust-boundary');

function normalizeIp(raw) {
  if (typeof raw !== 'string') return '';
  let ip = raw.trim();
  if (!ip) return '';
  if (ip.startsWith('[')) {
    const end = ip.indexOf(']');
    if (end > 0) ip = ip.slice(1, end);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.slice(0, ip.lastIndexOf(':'));
  }
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return net.isIP(ip) ? ip : '';
}

function isLoopbackPeer(req) {
  const peer = normalizeIp(req && req.socket && req.socket.remoteAddress);
  return peer === '127.0.0.1' || peer === '::1';
}

function hasExplicitPort(authority) {
  if (authority.startsWith('[')) {
    return /^\[[^\]]+\]:\d+$/.test(authority);
  }
  return /^[^:\[\]]+:\d+$/.test(authority);
}

function parseAuthority(raw, protocol) {
  if (typeof raw !== 'string') return null;
  const candidate = raw.trim();
  if (!candidate || candidate.endsWith(':') || /[\s@/?#\\]/.test(candidate)) return null;
  try {
    const parsed = new URL(`${protocol}//${candidate}`);
    if (parsed.pathname !== '/' || parsed.search || parsed.hash || parsed.username || parsed.password) {
      return null;
    }
    return {
      host: parsed.host.toLowerCase(),
      hostname: parsed.hostname.toLowerCase(),
      hasPort: hasExplicitPort(candidate)
    };
  } catch {
    return null;
  }
}

/**
 * @param {import('http').IncomingMessage} req
 * @param {string[]} [publicHosts]
 * @param {{ trustForwardedHost?: boolean, trustConfig?: object|null }|null} [opts]
 * @returns {boolean}
 */
function isAllowedWsOrigin(req, publicHosts = [], opts = null) {
  const origin = req && req.headers ? req.headers.origin : undefined;
  if (!origin) return true;

  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;

  const trustConfig = opts && opts.trustConfig ? opts.trustConfig : null;
  const allowedExactHosts = new Set();
  const allowedHostnames = new Set();

  if (req.headers.host) {
    const hostRaw = Array.isArray(req.headers.host) ? String(req.headers.host[0] || '') : String(req.headers.host);
    const parsedHost = parseAuthority(hostRaw, parsed.protocol);
    if (parsedHost) {
      allowedExactHosts.add(parsedHost.host);
    }
  }

  for (const h of publicHosts || []) {
    if (!h) continue;
    const parsedPub = parseAuthority(String(h), parsed.protocol);
    if (!parsedPub) continue;
    if (parsedPub.hasPort) {
      allowedExactHosts.add(parsedPub.host);
    } else {
      allowedHostnames.add(parsedPub.hostname);
    }
  }

  if (opts && opts.trustForwardedHost === true && trustBoundary.isTrustedProxyPeer(req, trustConfig)) {
    const xfhRaw = req.headers && req.headers['x-forwarded-host'];
    const xfhStr = Array.isArray(xfhRaw) ? String(xfhRaw[0] || '') : (typeof xfhRaw === 'string' ? xfhRaw : '');
    const candidate = xfhStr.split(',')[0].trim();
    const parsedXfh = parseAuthority(candidate, parsed.protocol);
    if (parsedXfh) {
      allowedExactHosts.add(parsedXfh.host);
    }
  }

  if (trustBoundary.inspectClientIp(req, trustConfig).isDirectLoopback) {
    allowedHostnames.add('127.0.0.1');
    allowedHostnames.add('localhost');
    allowedHostnames.add('[::1]');
  }

  const originHost = parsed.host.toLowerCase();
  const originHostname = parsed.hostname.toLowerCase();
  return allowedExactHosts.has(originHost) || allowedHostnames.has(originHostname);
}

module.exports = {
  isAllowedWsOrigin,
  normalizeIp,
  isLoopbackPeer
};
