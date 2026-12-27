'use strict';

/**
 * Unified trust-boundary & real client IP resolution engine.
 *
 * Single source of truth for:
 *   - IP normalization (IPv4, IPv6, bracketed host:port, IPv4-mapped IPv6 ::ffff:x.x.x.x)
 *   - CIDR parsing & Node.js native net.BlockList compilation
 *   - Trusted proxy peer verification (socket.remoteAddress must match trustedProxies CIDR)
 *   - Real client IP extraction (right-to-left XFF hop walking, CF-Connecting-IP, X-Real-IP, etc.)
 *   - HTTPS (isSecureRequest) trust-boundary enforcement
 *   - Live connection diagnostics for Admin UI preview & troubleshooting
 */

const net = require('net');

const DEFAULT_TRUSTED_PROXIES = Object.freeze([
  '127.0.0.1/32',
  '::1/128',
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  'fc00::/7',
  'fe80::/10'
]);

const VALID_CLIENT_IP_HEADERS = new Set([
  'x-forwarded-for',
  'cf-connecting-ip',
  'x-real-ip',
  'true-client-ip',
  'ali-cdn-real-ip',
  'eo-connecting-ip',
  'auto'
]);

const FORBIDDEN_CUSTOM_IP_HEADERS = new Set([
  'host',
  'cookie',
  'authorization',
  'content-type',
  'content-length',
  'origin',
  'referer',
  'user-agent',
  'accept',
  'accept-encoding',
  'accept-language',
  'connection',
  'upgrade',
  'transfer-encoding',
  'sec-websocket-key',
  'sec-websocket-version',
  'x-dsh-auth-token',
  'x-forwarded-proto',
  'x-forwarded-host'
]);

/**
 * Normalize an IP address string, stripping brackets, ports, and ::ffff: IPv4-mapped prefix.
 * Returns '' if not a valid IPv4 or IPv6 address.
 */
function normalizeIp(raw) {
  if (typeof raw !== 'string') return '';
  let ip = raw.trim();
  if (!ip) return '';

  // Strip IPv6 zone identifier (e.g. fe80::1%eth0)
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx > 0) {
    const bracketEnd = ip.indexOf(']');
    if (bracketEnd > zoneIdx) {
      ip = ip.slice(0, zoneIdx) + ip.slice(bracketEnd);
    } else if (bracketEnd === -1) {
      ip = ip.slice(0, zoneIdx);
    }
  }

  if (ip.startsWith('[')) {
    const end = ip.indexOf(']');
    if (end > 0) ip = ip.slice(1, end);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.slice(0, ip.lastIndexOf(':'));
  }

  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    const v4Candidate = ip.slice(7);
    if (net.isIPv4(v4Candidate)) {
      ip = v4Candidate;
    }
  }

  const family = net.isIP(ip);
  if (!family) return '';
  return family === 6 ? ip.toLowerCase() : ip;
}

function isLoopbackIp(ip) {
  const norm = normalizeIp(ip);
  if (!norm) return false;
  return norm === '127.0.0.1' || norm === '::1' || norm.startsWith('127.');
}

/**
 * Normalize a list of IP/CIDR strings from comma/newline/whitespace-separated text or array.
 */
function parseIpEntryList(raw) {
  if (Array.isArray(raw)) {
    return raw
      .flatMap((item) => String(item ?? '').split(/[\r\n,;]+/))
      .map((s) => s.trim())
      .filter((s) => Boolean(s) && !s.startsWith('#'));
  }
  if (typeof raw !== 'string') return [];
  return raw
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && !s.startsWith('#'));
}

/**
 * Parse and validate a single IP or CIDR rule.
 * Supports optional inline comment after whitespace `# ...` when coming from textarea lines.
 * Returns { ok, canonical, ip, prefix, family, isSubnet } or { ok: false, raw, reason }.
 */
function parseIpOrCidr(entry) {
  if (typeof entry !== 'string') {
    return { ok: false, raw: String(entry ?? ''), reason: 'not_string' };
  }
  const cleaned = entry.split('#', 1)[0].trim();
  if (!cleaned) {
    return { ok: false, raw: entry, reason: 'empty' };
  }

  const slashIdx = cleaned.indexOf('/');
  if (slashIdx === -1) {
    const ip = normalizeIp(cleaned);
    const family = net.isIP(ip);
    if (!family) {
      return { ok: false, raw: cleaned, reason: 'invalid_ip' };
    }
    return {
      ok: true,
      raw: cleaned,
      canonical: ip,
      ip,
      prefix: family === 4 ? 32 : 128,
      family: family === 4 ? 'ipv4' : 'ipv6',
      isSubnet: false
    };
  }

  const ipPart = cleaned.slice(0, slashIdx).trim();
  const prefixPart = cleaned.slice(slashIdx + 1).trim();
  if (!/^\d{1,3}$/.test(prefixPart)) {
    return { ok: false, raw: cleaned, reason: 'invalid_prefix' };
  }

  const ip = normalizeIp(ipPart);
  const family = net.isIP(ip);
  if (!family) {
    return { ok: false, raw: cleaned, reason: 'invalid_ip' };
  }

  const prefix = Number(prefixPart);
  const maxPrefix = family === 4 ? 32 : 128;
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxPrefix) {
    return { ok: false, raw: cleaned, reason: 'prefix_out_of_range' };
  }

  return {
    ok: true,
    raw: cleaned,
    canonical: `${ip}/${prefix}`,
    ip,
    prefix,
    family: family === 4 ? 'ipv4' : 'ipv6',
    isSubnet: true
  };
}

/**
 * Validate and compile a list of IP/CIDR entries into a native net.BlockList.
 */
function compileIpRules(entries) {
  const list = parseIpEntryList(entries);
  const blockList = new net.BlockList();
  const valid = [];
  const invalid = [];
  const seen = new Set();

  for (const raw of list) {
    const parsed = parseIpOrCidr(raw);
    if (!parsed.ok) {
      if (parsed.reason !== 'empty') {
        invalid.push({ raw: parsed.raw, reason: parsed.reason });
      }
      continue;
    }
    if (seen.has(parsed.canonical)) continue;
    seen.add(parsed.canonical);
    valid.push(parsed.canonical);

    if (parsed.isSubnet) {
      blockList.addSubnet(parsed.ip, parsed.prefix, parsed.family);
    } else {
      blockList.addAddress(parsed.ip, parsed.family);
    }
  }

  return {
    blockList,
    valid,
    invalid,
    size: valid.length
  };
}

function matchBlockList(blockList, ip) {
  if (!blockList) return false;
  const norm = normalizeIp(ip);
  const family = net.isIP(norm);
  if (!family) return false;
  try {
    return blockList.check(norm, family === 4 ? 'ipv4' : 'ipv6');
  } catch {
    return false;
  }
}

function isValidClientIpHeaderName(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return false;
  if (VALID_CLIENT_IP_HEADERS.has(v)) return true;
  return /^[a-z][a-z0-9-]{1,63}$/.test(v) && !FORBIDDEN_CUSTOM_IP_HEADERS.has(v);
}

function normalizeClientIpHeader(raw) {
  const v = String(raw || '').trim().toLowerCase();
  return isValidClientIpHeaderName(v) ? v : 'x-forwarded-for';
}

function readSingleHeaderString(headers, name) {
  if (!headers) return '';
  const val = headers[name];
  if (Array.isArray(val)) return val.map((v) => String(v ?? '').trim()).filter(Boolean).join(', ');
  return typeof val === 'string' ? val.trim() : '';
}

/**
 * Parse a single-value client IP header (e.g. CF-Connecting-IP, X-Real-IP, True-Client-IP).
 * Rejects comma-separated multi-value injection.
 */
function parseSingleIpHeader(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes(',')) return '';
  return normalizeIp(trimmed);
}

/**
 * Parse X-Forwarded-For into an ordered array of normalized valid IPs (leftmost = oldest hop, rightmost = newest hop).
 */
function parseXffChain(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return raw
    .split(',')
    .map((part) => normalizeIp(part))
    .filter(Boolean);
}

// ── Global active trust-boundary state (configurable at boot & hot-updated in-process) ──

let activeTrustConfig = {
  trustProxy: process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true',
  trustedProxies: [],
  clientIpHeader: normalizeClientIpHeader(process.env.CLIENT_IP_HEADER),
  _compiledProxies: compileIpRules(DEFAULT_TRUSTED_PROXIES).blockList,
  _effectiveProxies: [...DEFAULT_TRUSTED_PROXIES]
};

function buildTrustConfig(input = {}) {
  const trustProxy = input.trustProxy === true || input.trustProxy === '1' || input.trustProxy === 'true';
  const rawProxies = parseIpEntryList(input.trustedProxies);
  const effectiveProxies = rawProxies.length > 0 ? rawProxies : [...DEFAULT_TRUSTED_PROXIES];
  const compiled = compileIpRules(effectiveProxies);
  const clientIpHeader = normalizeClientIpHeader(input.clientIpHeader);

  return {
    trustProxy,
    trustedProxies: rawProxies.length > 0 ? compiled.valid : [],
    clientIpHeader,
    invalidProxies: compiled.invalid,
    _compiledProxies: compiled.blockList,
    _effectiveProxies: compiled.valid.length > 0 ? compiled.valid : [...DEFAULT_TRUSTED_PROXIES]
  };
}

function configureTrustBoundary(patch = {}) {
  const next = buildTrustConfig({
    trustProxy: patch.trustProxy !== undefined ? patch.trustProxy : activeTrustConfig.trustProxy,
    trustedProxies: patch.trustedProxies !== undefined ? patch.trustedProxies : activeTrustConfig.trustedProxies,
    clientIpHeader: patch.clientIpHeader !== undefined ? patch.clientIpHeader : activeTrustConfig.clientIpHeader
  });
  activeTrustConfig = next;
  return getTrustBoundaryConfig();
}

function getTrustBoundaryConfig() {
  return {
    trustProxy: activeTrustConfig.trustProxy,
    trustedProxies: [...activeTrustConfig.trustedProxies],
    effectiveTrustedProxies: [...activeTrustConfig._effectiveProxies],
    clientIpHeader: activeTrustConfig.clientIpHeader
  };
}

function setTrustProxy(value) {
  configureTrustBoundary({ trustProxy: value });
}

function getTrustProxy() {
  return activeTrustConfig.trustProxy;
}

function resolveEffectiveConfig(overrideConfig) {
  if (!overrideConfig) return activeTrustConfig;
  if (overrideConfig._compiledProxies) return overrideConfig;
  return buildTrustConfig({
    trustProxy: overrideConfig.trustProxy !== undefined ? overrideConfig.trustProxy : activeTrustConfig.trustProxy,
    trustedProxies: overrideConfig.trustedProxies !== undefined ? overrideConfig.trustedProxies : activeTrustConfig.trustedProxies,
    clientIpHeader: overrideConfig.clientIpHeader !== undefined ? overrideConfig.clientIpHeader : activeTrustConfig.clientIpHeader
  });
}

/**
 * Determine whether the direct TCP peer (socket.remoteAddress) is an explicitly trusted proxy.
 */
function isTrustedProxyPeer(req, overrideConfig = null) {
  const cfg = resolveEffectiveConfig(overrideConfig);
  if (!cfg.trustProxy) return false;
  const directIp = normalizeIp(req && req.socket && req.socket.remoteAddress);
  if (!directIp) return false;
  return matchBlockList(cfg._compiledProxies, directIp);
}

/**
 * Resolve client IP with full diagnostic metadata.
 *
 * Security invariants:
 *   1. If trustProxy is false OR direct socket peer is NOT in trustedProxies, all proxy headers are ignored.
 *   2. For X-Forwarded-For, walks RIGHT-TO-LEFT skipping IPs in trustedProxies, returning the first untrusted hop.
 *   3. Single-value headers (CF-Connecting-IP / X-Real-IP / True-Client-IP) reject comma-injected multi-values.
 */
function inspectClientIp(req, overrideConfig = null) {
  const cfg = resolveEffectiveConfig(overrideConfig);
  const headers = (req && req.headers) || {};
  const directIp = normalizeIp(req && req.socket && req.socket.remoteAddress) || '';
  const xffRaw = readSingleHeaderString(headers, 'x-forwarded-for');
  const xRealIpRaw = readSingleHeaderString(headers, 'x-real-ip');
  const cfIpRaw = readSingleHeaderString(headers, 'cf-connecting-ip');
  const trueClientIpRaw = readSingleHeaderString(headers, 'true-client-ip');
  const aliIpRaw = readSingleHeaderString(headers, 'ali-cdn-real-ip');
  const eoIpRaw = readSingleHeaderString(headers, 'eo-connecting-ip');
  const xfpRaw = readSingleHeaderString(headers, 'x-forwarded-proto');
  const requestHost = readSingleHeaderString(headers, 'host');
  const xForwardedHost = readSingleHeaderString(headers, 'x-forwarded-host');

  const mode = cfg.clientIpHeader;
  const xffChain = parseXffChain(xffRaw);
  const customModeHeaderRaw = mode && !VALID_CLIENT_IP_HEADERS.has(mode)
    ? readSingleHeaderString(headers, mode)
    : '';
  const hasForwardedHeaders = Boolean(
    xffRaw ||
    xRealIpRaw ||
    cfIpRaw ||
    trueClientIpRaw ||
    aliIpRaw ||
    eoIpRaw ||
    customModeHeaderRaw
  );
  const hasAnyProxyIndicator = Boolean(
    hasForwardedHeaders ||
    xfpRaw ||
    xForwardedHost ||
    readSingleHeaderString(headers, 'x-forwarded-port') ||
    readSingleHeaderString(headers, 'forwarded') ||
    readSingleHeaderString(headers, 'via') ||
    readSingleHeaderString(headers, 'cdn-loop') ||
    readSingleHeaderString(headers, 'cf-ray')
  );
  const peerTrusted = Boolean(cfg.trustProxy && directIp && matchBlockList(cfg._compiledProxies, directIp));
  const socketEncrypted = Boolean(req && req.socket && req.socket.encrypted);
  const xfpHttps = Boolean(xfpRaw && xfpRaw.split(',')[0].trim().toLowerCase() === 'https');
  const isSecure = socketEncrypted || (peerTrusted && xfpHttps);

  let clientIp = directIp || 'unknown';
  let source = 'socket';
  let warning = null;

  if (!cfg.trustProxy) {
    if (hasForwardedHeaders) {
      warning = 'forwarded_headers_ignored_trust_proxy_off';
    }
  } else if (!peerTrusted) {
    if (hasForwardedHeaders) {
      warning = 'forwarded_headers_ignored_untrusted_peer';
    }
  } else {
    // Peer is trusted; extract client IP according to configured header strategy
    const tryHeader = (headerName, rawVal) => {
      const parsed = parseSingleIpHeader(rawVal);
      if (parsed) {
        clientIp = parsed;
        source = headerName;
        return true;
      }
      if (rawVal) {
        warning = 'malformed_client_ip_header';
      }
      return false;
    };

    const walkXff = () => {
      if (xffChain.length === 0) return false;
      // Walk right-to-left skipping trusted proxies; first untrusted IP is the real client
      for (let i = xffChain.length - 1; i >= 0; i--) {
        if (!matchBlockList(cfg._compiledProxies, xffChain[i])) {
          clientIp = xffChain[i];
          source = 'x-forwarded-for';
          return true;
        }
      }
      // Every hop in XFF was inside trustedProxies (e.g. internal LAN client through internal proxy)
      clientIp = xffChain[0];
      source = 'x-forwarded-for';
      return true;
    };

    if (mode === 'cf-connecting-ip') {
      if (!tryHeader('cf-connecting-ip', cfIpRaw)) {
        warning = warning || 'expected_header_missing';
      }
    } else if (mode === 'ali-cdn-real-ip') {
      if (!tryHeader('ali-cdn-real-ip', aliIpRaw)) {
        warning = warning || 'expected_header_missing';
      }
    } else if (mode === 'eo-connecting-ip') {
      if (!tryHeader('eo-connecting-ip', eoIpRaw)) {
        warning = warning || 'expected_header_missing';
      }
    } else if (mode === 'x-real-ip') {
      if (!tryHeader('x-real-ip', xRealIpRaw)) {
        if (!walkXff()) warning = warning || 'expected_header_missing';
      }
    } else if (mode === 'true-client-ip') {
      if (!tryHeader('true-client-ip', trueClientIpRaw)) {
        if (!walkXff()) warning = warning || 'expected_header_missing';
      }
    } else if (mode === 'auto') {
      if (!tryHeader('cf-connecting-ip', cfIpRaw)) {
        if (!tryHeader('true-client-ip', trueClientIpRaw)) {
          if (!tryHeader('eo-connecting-ip', eoIpRaw)) {
            if (!tryHeader('ali-cdn-real-ip', aliIpRaw)) {
              if (!tryHeader('x-real-ip', xRealIpRaw)) {
                walkXff();
              }
            }
          }
        }
      }
    } else if (mode === 'x-forwarded-for') {
      walkXff();
    } else if (isValidClientIpHeaderName(mode)) {
      const customVal = readSingleHeaderString(headers, mode);
      if (!tryHeader(mode, customVal)) {
        warning = warning || 'expected_header_missing';
      }
    } else {
      // Fallback: 'x-forwarded-for'
      walkXff();
    }
  }

  const chain = [];
  if (source !== 'socket' && source !== 'x-forwarded-for') {
    if (clientIp && clientIp !== 'unknown') chain.push(clientIp);
    for (const hop of xffChain) {
      if (chain[chain.length - 1] !== hop) chain.push(hop);
    }
  } else {
    for (const hop of xffChain) {
      chain.push(hop);
    }
  }
  if (directIp && chain[chain.length - 1] !== directIp) {
    chain.push(directIp);
  }

  return {
    clientIp,
    directIp: directIp || 'unknown',
    source,
    trustProxy: cfg.trustProxy,
    peerTrusted,
    clientIpHeader: cfg.clientIpHeader,
    isSecure,
    isDirectLoopback: Boolean(directIp && isLoopbackIp(directIp) && source === 'socket' && !hasAnyProxyIndicator),
    requestHost,
    chain,
    headersPresent: {
      xForwardedFor: xffRaw,
      xRealIp: xRealIpRaw,
      cfConnectingIp: cfIpRaw,
      trueClientIp: trueClientIpRaw,
      aliCdnRealIp: aliIpRaw,
      eoConnectingIp: eoIpRaw,
      xForwardedProto: xfpRaw,
      xForwardedHost
    },
    warning
  };
}

function resolveClientIp(req, overrideConfig = null) {
  return inspectClientIp(req, overrideConfig).clientIp;
}

/**
 * Check whether the incoming request arrived over HTTPS, enforcing trust-boundary rules.
 * Direct TLS sockets are always secure; X-Forwarded-Proto: https is ONLY trusted when
 * trustProxy is enabled AND the socket peer is within trustedProxies.
 */
function isSecureRequest(req, overrideConfig = null) {
  if (!req) return false;
  try {
    if (req.socket && req.socket.encrypted) return true;
    if (!isTrustedProxyPeer(req, overrideConfig)) return false;
    const proto = readSingleHeaderString(req.headers, 'x-forwarded-proto');
    if (proto && proto.split(',')[0].trim().toLowerCase() === 'https') {
      return true;
    }
  } catch {}
  return false;
}

module.exports = {
  DEFAULT_TRUSTED_PROXIES,
  VALID_CLIENT_IP_HEADERS,
  FORBIDDEN_CUSTOM_IP_HEADERS,
  normalizeIp,
  isLoopbackIp,
  parseIpEntryList,
  parseIpOrCidr,
  compileIpRules,
  matchBlockList,
  isValidClientIpHeaderName,
  normalizeClientIpHeader,
  buildTrustConfig,
  configureTrustBoundary,
  getTrustBoundaryConfig,
  setTrustProxy,
  getTrustProxy,
  isTrustedProxyPeer,
  inspectClientIp,
  resolveClientIp,
  isSecureRequest
};
