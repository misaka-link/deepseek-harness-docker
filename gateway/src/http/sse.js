'use strict';

/**
 * Unified Server-Sent Events (SSE) helper with localized progress/log frames
 * and reverse-proxy buffering disabled (X-Accel-Buffering: no).
 */

const { negotiateLocale } = require('../i18n/negotiate');
const { translateServerMessage } = require('../i18n/errors');

const DEFAULT_HEARTBEAT_MS = 20000;
const MAX_HEARTBEAT_MS = 300000;

function resolveHeartbeatMs(opts) {
  if (!opts || opts.heartbeatMs === undefined || opts.heartbeatMs === null) {
    return DEFAULT_HEARTBEAT_MS;
  }
  if (opts.heartbeatMs === 0 || opts.heartbeatMs === false) {
    return 0;
  }
  if (opts.heartbeatMs === true) {
    return DEFAULT_HEARTBEAT_MS;
  }
  const value = Number(opts.heartbeatMs);
  if (!Number.isFinite(value) || value <= 0) {
    return DEFAULT_HEARTBEAT_MS;
  }
  return Math.min(MAX_HEARTBEAT_MS, Math.max(1, Math.floor(value)));
}

function openSse(res, req, opts = {}) {
  const locale = negotiateLocale(req);
  if (!res.headersSent) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
  }

  let heartbeatTimer = null;

  function stopHeartbeat() {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (res && typeof res.removeListener === 'function') {
      res.removeListener('close', stopHeartbeat);
      res.removeListener('finish', stopHeartbeat);
      res.removeListener('error', stopHeartbeat);
    }
  }

  const heartbeatMs = resolveHeartbeatMs(opts);
  if (heartbeatMs > 0 && res && !res.writableEnded && !res.destroyed) {
    heartbeatTimer = setInterval(() => {
      if (!res || res.writableEnded || res.destroyed) {
        stopHeartbeat();
        return;
      }
      try {
        res.write(': keep-alive\n\n');
      } catch {
        stopHeartbeat();
      }
    }, heartbeatMs);
    if (typeof heartbeatTimer.unref === 'function') {
      heartbeatTimer.unref();
    }
    if (typeof res.on === 'function') {
      res.on('close', stopHeartbeat);
      res.on('finish', stopHeartbeat);
      res.on('error', stopHeartbeat);
    }
  }

  function send(data) {
    if (!res || res.writableEnded) return;
    try {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch {}
  }

  function progress(prog = {}) {
    const frame = { type: 'progress', ...prog };
    if (prog.labelKey && !prog.label) {
      frame.label = translateServerMessage(locale, prog.labelKey, prog.params || {});
    }
    send(frame);
  }

  function log(msgOrKey, params) {
    if (typeof msgOrKey === 'string' && msgOrKey.startsWith('sse.')) {
      const message = translateServerMessage(locale, msgOrKey, params || {});
      send({
        type: 'log',
        msgKey: msgOrKey,
        params: params || {},
        message
      });
      return;
    }
    send({ type: 'log', message: String(msgOrKey ?? '') });
  }

  function done(payload = {}) {
    send({ type: 'done', ...payload });
    end();
  }

  function end() {
    stopHeartbeat();
    if (!res || res.writableEnded) return;
    try {
      res.end();
    } catch {}
  }

  return {
    locale,
    send,
    progress,
    log,
    done,
    end
  };
}

module.exports = { openSse };
