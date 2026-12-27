'use strict';

/**
 * Active WebSocket connection registry for real-time IP ACL enforcement.
 * Tracks upgraded DSH & VNC sockets with their resolved clientIp / direct-loopback flag
 * so tightening IP ACL rules immediately terminates disallowed active connections.
 */

function createWsTracker() {
  const active = new Map(); // socket -> { clientIp, directIp, isDirectLoopback, pathname, connectedAt }

  function track(socket, meta = {}) {
    if (!socket) return;
    const entry = {
      clientIp: String(meta.clientIp || 'unknown'),
      directIp: String(meta.directIp || 'unknown'),
      isDirectLoopback: Boolean(meta.isDirectLoopback),
      originVerifyDigest: typeof meta.originVerifyDigest === 'string' ? meta.originVerifyDigest : '',
      pathname: String(meta.pathname || '/'),
      connectedAt: Date.now()
    };
    active.set(socket, entry);
    const cleanup = () => {
      active.delete(socket);
    };
    socket.once('close', cleanup);
    socket.once('error', cleanup);
  }

  /**
   * Disconnect every active WebSocket socket for which evaluateFn(entry) returns { allowed: false }.
   * Returns { disconnectedCount, remainingCount }.
   */
  function disconnectBlocked(evaluateFn) {
    if (typeof evaluateFn !== 'function') {
      return { disconnectedCount: 0, remainingCount: active.size };
    }
    let disconnectedCount = 0;
    for (const [socket, entry] of [...active.entries()]) {
      let allowed = true;
      try {
        const res = evaluateFn(entry);
        allowed = Boolean(res && res.allowed);
      } catch {
        allowed = false;
      }
      if (!allowed) {
        active.delete(socket);
        disconnectedCount += 1;
        try {
          socket.destroy();
        } catch {}
      }
    }
    return {
      disconnectedCount,
      remainingCount: active.size
    };
  }

  function getStats() {
    return {
      activeCount: active.size
    };
  }

  function clear() {
    active.clear();
  }

  return {
    track,
    disconnectBlocked,
    getStats,
    clear
  };
}

module.exports = {
  createWsTracker
};
