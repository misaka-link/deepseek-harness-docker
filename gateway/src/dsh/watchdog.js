'use strict';

/**
 * DshCoreWatchdog —— DSH 核心「运行时卡死」健康看门狗。
 *
 * 周期性探活 DSH 核心 HTTP 端口；连续 N 次失败判定为事件循环卡死并触发受限滑动窗口重启；
 * 处于手动停止 / 未就绪 / 停止中 / 安装或还原中 / 进程已退出时自动跳过；
 * 支持通过环境变量或管理后台热更新配置与解除熔断。
 */

const WATCHDOG_DEFAULTS = Object.freeze({
  enabled: true,
  intervalMs: 30000,
  probeTimeoutMs: 12000,
  failThreshold: 3,
  maxRestarts: 3,
  restartWindowMs: 30 * 60 * 1000,
  probeHost: '127.0.0.1',
  probePath: '/'
});

const WATCHDOG_BOUNDS = Object.freeze({
  intervalMs: Object.freeze({ min: 2000, max: 3600000 }),
  probeTimeoutMs: Object.freeze({ min: 500, max: 120000 }),
  failThreshold: Object.freeze({ min: 1, max: 100 }),
  maxRestarts: Object.freeze({ min: 1, max: 100 }),
  restartWindowMs: Object.freeze({ min: 60000, max: 24 * 3600 * 1000 })
});

function parseExplicitBool(raw) {
  if (raw === undefined || raw === null) return { hasValue: false, value: false };
  if (typeof raw === 'boolean') return { hasValue: true, value: raw };
  const s = String(raw).trim().toLowerCase();
  if (s === '') return { hasValue: false, value: false };
  if (/^(1|true|on|yes)$/i.test(s)) return { hasValue: true, value: true };
  if (/^(0|false|off|no)$/i.test(s)) return { hasValue: true, value: false };
  return { hasValue: false, value: false };
}

function clampNum(n, min, max) {
  let v = Math.round(n);
  if (typeof min === 'number' && v < min) v = min;
  if (typeof max === 'number' && v > max) v = max;
  return v;
}

function parseExplicitNum(raw, min, max) {
  if (raw === undefined || raw === null) return { hasValue: false, value: null };
  const s = String(raw).trim();
  if (s === '') return { hasValue: false, value: null };
  const n = Number(s);
  if (!Number.isFinite(n)) return { hasValue: false, value: null };
  return { hasValue: true, value: clampNum(n, min, max) };
}

function boolEnv(name, dflt, env = process.env) {
  const v = env[name];
  if (v === undefined || String(v).trim() === '') return dflt;
  return !/^(0|false|off|no)$/i.test(String(v).trim());
}

function numEnv(name, dflt, min, max, env = process.env) {
  const raw = env[name];
  if (raw === undefined || String(raw).trim() === '') return dflt;
  const n = Number(raw);
  let v = Number.isFinite(n) ? n : dflt;
  if (typeof min === 'number' && v < min) v = min;
  if (typeof max === 'number' && v > max) v = max;
  return v;
}

/**
 * 解析看门狗生效配置与字段来源（优先级：显式环境变量 > 持久化配置 > 内置保守默认值）。
 */
function resolveWatchdogConfig(persisted = {}, env = process.env) {
  const p = persisted && typeof persisted === 'object' ? persisted : {};
  const e = env && typeof env === 'object' ? env : {};

  const envEnabled = parseExplicitBool(e.DSH_WATCHDOG_ENABLED);
  const perEnabled = parseExplicitBool(p.enabled);
  const enabledSource = envEnabled.hasValue ? 'env' : (perEnabled.hasValue ? 'persisted' : 'default');
  const enabled = envEnabled.hasValue
    ? envEnabled.value
    : (perEnabled.hasValue ? perEnabled.value : WATCHDOG_DEFAULTS.enabled);

  function pickNum(envKey, persistedKey, defaultVal, bounds) {
    const ev = parseExplicitNum(e[envKey], bounds.min, bounds.max);
    const pv = parseExplicitNum(p[persistedKey], bounds.min, bounds.max);
    if (ev.hasValue) return { value: ev.value, source: 'env' };
    if (pv.hasValue) return { value: pv.value, source: 'persisted' };
    return { value: defaultVal, source: 'default' };
  }

  const interval = pickNum('DSH_WATCHDOG_INTERVAL_MS', 'intervalMs', WATCHDOG_DEFAULTS.intervalMs, WATCHDOG_BOUNDS.intervalMs);
  const timeout = pickNum('DSH_WATCHDOG_TIMEOUT_MS', 'probeTimeoutMs', WATCHDOG_DEFAULTS.probeTimeoutMs, WATCHDOG_BOUNDS.probeTimeoutMs);
  const failThreshold = pickNum('DSH_WATCHDOG_FAIL_THRESHOLD', 'failThreshold', WATCHDOG_DEFAULTS.failThreshold, WATCHDOG_BOUNDS.failThreshold);
  const maxRestarts = pickNum('DSH_WATCHDOG_MAX_RESTARTS', 'maxRestarts', WATCHDOG_DEFAULTS.maxRestarts, WATCHDOG_BOUNDS.maxRestarts);
  const restartWindow = pickNum('DSH_WATCHDOG_RESTART_WINDOW_MS', 'restartWindowMs', WATCHDOG_DEFAULTS.restartWindowMs, WATCHDOG_BOUNDS.restartWindowMs);

  const probeHost = (e.DSH_WATCHDOG_PROBE_HOST && String(e.DSH_WATCHDOG_PROBE_HOST).trim()) || WATCHDOG_DEFAULTS.probeHost;
  const probePath = (e.DSH_WATCHDOG_PROBE_PATH && String(e.DSH_WATCHDOG_PROBE_PATH).trim()) || WATCHDOG_DEFAULTS.probePath;

  return {
    config: {
      enabled,
      intervalMs: interval.value,
      probeTimeoutMs: timeout.value,
      failThreshold: failThreshold.value,
      maxRestarts: maxRestarts.value,
      restartWindowMs: restartWindow.value,
      probeHost,
      probePath
    },
    sources: {
      enabled: enabledSource,
      intervalMs: interval.source,
      probeTimeoutMs: timeout.source,
      failThreshold: failThreshold.source,
      maxRestarts: maxRestarts.source,
      restartWindowMs: restartWindow.source
    }
  };
}

/**
 * 严格校验来自管理后台的看门狗配置补丁（拒绝非法类型与越界数值）。
 */
function validateWatchdogInput(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, field: 'watchdog' };
  }
  const patch = {};

  if (input.enabled !== undefined) {
    const parsed = parseExplicitBool(input.enabled);
    if (!parsed.hasValue) return { ok: false, field: 'enabled' };
    patch.enabled = parsed.value;
  }

  for (const key of ['intervalMs', 'probeTimeoutMs', 'failThreshold', 'maxRestarts', 'restartWindowMs']) {
    if (input[key] === undefined) continue;
    const raw = input[key];
    if (raw === null || raw === '' || typeof raw === 'boolean') {
      return { ok: false, field: key };
    }
    const n = Number(raw);
    const b = WATCHDOG_BOUNDS[key];
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < b.min || n > b.max) {
      return { ok: false, field: key };
    }
    patch[key] = n;
  }

  return { ok: true, patch };
}

const DEFAULT_CONFIG = Object.freeze({
  enabled: boolEnv('DSH_WATCHDOG_ENABLED', WATCHDOG_DEFAULTS.enabled),
  intervalMs: numEnv('DSH_WATCHDOG_INTERVAL_MS', WATCHDOG_DEFAULTS.intervalMs, WATCHDOG_BOUNDS.intervalMs.min, WATCHDOG_BOUNDS.intervalMs.max),
  probeTimeoutMs: numEnv('DSH_WATCHDOG_TIMEOUT_MS', WATCHDOG_DEFAULTS.probeTimeoutMs, WATCHDOG_BOUNDS.probeTimeoutMs.min, WATCHDOG_BOUNDS.probeTimeoutMs.max),
  failThreshold: numEnv('DSH_WATCHDOG_FAIL_THRESHOLD', WATCHDOG_DEFAULTS.failThreshold, WATCHDOG_BOUNDS.failThreshold.min, WATCHDOG_BOUNDS.failThreshold.max),
  maxRestarts: numEnv('DSH_WATCHDOG_MAX_RESTARTS', WATCHDOG_DEFAULTS.maxRestarts, WATCHDOG_BOUNDS.maxRestarts.min, WATCHDOG_BOUNDS.maxRestarts.max),
  restartWindowMs: numEnv('DSH_WATCHDOG_RESTART_WINDOW_MS', WATCHDOG_DEFAULTS.restartWindowMs, WATCHDOG_BOUNDS.restartWindowMs.min, WATCHDOG_BOUNDS.restartWindowMs.max),
  probeHost: process.env.DSH_WATCHDOG_PROBE_HOST || WATCHDOG_DEFAULTS.probeHost,
  probePath: process.env.DSH_WATCHDOG_PROBE_PATH || WATCHDOG_DEFAULTS.probePath
});

class DshCoreWatchdog {
  constructor(options = {}) {
    this.dshManager = options.dshManager;
    if (!this.dshManager) throw new Error('[watchdog] 需要 dshManager');
    this.config = Object.assign({}, DEFAULT_CONFIG, options.config || {});
    this.port = Number(options.port || process.env.DSH_PORT || 3079);

    this.fetchImpl = options.fetch || ((...args) => fetch(...args));
    this.setIntervalFn = options.setInterval || setInterval;
    this.clearIntervalFn = options.clearInterval || clearInterval;
    this.now = options.now || (() => Date.now());
    this.logger = options.logger || console;

    this._timer = null;
    this._running = false;
    this._paused = false;
    this._pausedReason = '';
    this._probing = false;
    this._recovering = false;
    this._restartTimestamps = [];
    this._lastStartTime = 0;

    this.state = {
      probeCount: 0,
      lastProbeAt: 0,
      lastProbeStatus: null,
      lastProbeOkAt: 0,
      lastProbeLatencyMs: null,
      lastProbeHttpStatus: null,
      consecutiveFailures: 0,
      lastFailureAt: 0,
      lastError: '',
      restartCountInWindow: 0,
      lastRestartAt: 0,
      lastRestartResult: null,
      recoverCount: 0,
      suspended: false,
      suspendedReason: ''
    };
  }

  _armTimer() {
    if (this._timer) {
      try { this.clearIntervalFn(this._timer); } catch {}
      this._timer = null;
    }
    this._timer = this.setIntervalFn(() => {
      this.runOnce().catch((e) => this.logger.warn && this.logger.warn('[watchdog] tick 异常:', (e && e.message) || e));
    }, this.config.intervalMs);
    if (this._timer && typeof this._timer.unref === 'function') this._timer.unref();
  }

  start() {
    if (!this.config.enabled) {
      this.logger.log && this.logger.log('[watchdog] 已禁用（DSH_WATCHDOG_ENABLED=0）');
      return;
    }
    if (this._running) return;
    this._running = true;
    this.logger.log &&
      this.logger.log(
        '[watchdog] 启动：interval=' + this.config.intervalMs + 'ms timeout=' + this.config.probeTimeoutMs +
        'ms threshold=' + this.config.failThreshold + ' maxRestarts=' + this.config.maxRestarts +
        '/' + Math.round(this.config.restartWindowMs / 1000) + 's'
      );
    this._armTimer();
  }

  stop() {
    if (this._timer) {
      try { this.clearIntervalFn(this._timer); } catch {}
      this._timer = null;
    }
    this._running = false;
  }

  pause(reason = '') { this._paused = true; this._pausedReason = reason || 'paused'; }
  resume() { this._paused = false; this._pausedReason = ''; }

  resetSuspension() {
    this.state.suspended = false;
    this.state.suspendedReason = '';
    this._restartTimestamps = [];
    this.state.restartCountInWindow = 0;
    this.state.consecutiveFailures = 0;
    this.state.lastError = '';
    this.logger.log && this.logger.log('[watchdog] 已手动解除熔断并重置失败与重启窗口计数');
  }

  /**
   * 热更新看门狗运行配置（无需重启网关或 DSH 核心）。
   */
  updateConfig(nextConfig = {}, opts = {}) {
    const prevEnabled = Boolean(this.config.enabled);
    const prevIntervalMs = this.config.intervalMs;
    const patch = nextConfig && typeof nextConfig === 'object' ? nextConfig : {};

    if (typeof patch.enabled === 'boolean') this.config.enabled = patch.enabled;
    for (const key of ['intervalMs', 'probeTimeoutMs', 'failThreshold', 'maxRestarts', 'restartWindowMs']) {
      if (patch[key] === undefined) continue;
      const b = WATCHDOG_BOUNDS[key];
      const n = Number(patch[key]);
      if (Number.isFinite(n)) {
        this.config[key] = clampNum(n, b.min, b.max);
      }
    }

    if (opts.unsuspend === true) {
      this.resetSuspension();
    } else if (this.state.suspended) {
      const now = this.now();
      this._restartTimestamps = this._restartTimestamps.filter((t) => now >= t && now - t < this.config.restartWindowMs);
      this.state.restartCountInWindow = this._restartTimestamps.length;
      if (this._restartTimestamps.length < this.config.maxRestarts) {
        this.state.suspended = false;
        this.state.suspendedReason = '';
      }
    }

    if (prevEnabled && !this.config.enabled) {
      this.stop();
      this.state.consecutiveFailures = 0;
      this.state.lastError = '';
      this.state.suspended = false;
      this.state.suspendedReason = '';
      this.logger.log && this.logger.log('[watchdog] 已热停用');
    } else if (!prevEnabled && this.config.enabled) {
      this.state.consecutiveFailures = 0;
      this.state.lastError = '';
      this.start();
    } else if (this._running && this.config.enabled && this.config.intervalMs !== prevIntervalMs) {
      this._armTimer();
      this.logger.log &&
        this.logger.log(
          '[watchdog] 已热更新配置：interval=' + this.config.intervalMs + 'ms timeout=' + this.config.probeTimeoutMs +
          'ms threshold=' + this.config.failThreshold + ' maxRestarts=' + this.config.maxRestarts +
          '/' + Math.round(this.config.restartWindowMs / 1000) + 's'
        );
    } else if (this.config.enabled) {
      this.logger.log &&
        this.logger.log(
          '[watchdog] 已热更新配置：interval=' + this.config.intervalMs + 'ms timeout=' + this.config.probeTimeoutMs +
          'ms threshold=' + this.config.failThreshold + ' maxRestarts=' + this.config.maxRestarts +
          '/' + Math.round(this.config.restartWindowMs / 1000) + 's'
        );
    }

    return this.getStatus();
  }

  _isSkipState(st) {
    if (st.manualStopped) return 'manualStopped';
    if (st.installing || this.dshManager.installing) return 'installing';
    if (st.stopping || this.dshManager.stopping) return 'stopping';
    if (!st.running) return 'not-running';
    if (!st.ready) return 'not-ready';
    return null;
  }

  async runOnce() {
    if (!this._running || this._paused || this._probing || this._recovering) return null;

    let st;
    try { st = this.dshManager.getStatus ? this.dshManager.getStatus() : {}; } catch { st = {}; }

    const currentStartTime = Number(st.startTime) || 0;
    if (this._lastStartTime && currentStartTime && currentStartTime !== this._lastStartTime) {
      this.state.consecutiveFailures = 0;
      this.state.lastError = '';
    }
    if (currentStartTime) this._lastStartTime = currentStartTime;

    const skipReason = this._isSkipState(st);
    if (skipReason) return this._skip(skipReason);

    this._probing = true;
    const url = 'http://' + this.config.probeHost + ':' + this.port + this.config.probePath;
    const t0 = this.now();
    try {
      const signal = (typeof AbortSignal !== 'undefined' && AbortSignal.timeout)
        ? AbortSignal.timeout(this.config.probeTimeoutMs)
        : undefined;
      const res = await this.fetchImpl(url, {
        method: 'GET',
        headers: { Host: this.config.probeHost + ':' + this.port },
        redirect: 'manual',
        signal
      });
      if (!this._running || this._paused) return null;
      const latency = this.now() - t0;
      this._recordSuccess(latency, res && res.status);
      try { if (res && res.body && typeof res.body.cancel === 'function') await res.body.cancel(); } catch {}
      return true;
    } catch (e) {
      if (!this._running || this._paused) return null;
      // 探活窗口内若核心已进入手动停止/重启/切换流程，按跳过处理，不计为卡死失败
      let postSt = {};
      try { postSt = this.dshManager.getStatus ? this.dshManager.getStatus() : {}; } catch {}
      const postSkip = this._isSkipState(postSt);
      if (postSkip) return this._skip(postSkip);

      const latency = this.now() - t0;
      this._recordFailure(e, latency);
      return false;
    } finally {
      this._probing = false;
    }
  }

  _skip(reason) {
    this.state.lastProbeStatus = 'skip';
    this.state.lastSkipReason = reason;
    this.state.consecutiveFailures = 0;
    this.state.lastError = '';
    return null;
  }

  _recordSuccess(latency, httpStatus) {
    const now = this.now();
    this.state.probeCount++;
    this.state.lastProbeAt = now;
    this.state.lastProbeStatus = 'ok';
    this.state.lastProbeOkAt = now;
    this.state.lastProbeLatencyMs = latency;
    this.state.lastProbeHttpStatus = typeof httpStatus === 'number' ? httpStatus : null;
    if (this.state.consecutiveFailures > 0) {
      this.logger.log && this.logger.log('[watchdog] 探活已恢复（此前连续失败 ' + this.state.consecutiveFailures + ' 次）');
    }
    this.state.consecutiveFailures = 0;
    this.state.lastError = '';
    if (this.state.suspended) {
      this.state.suspended = false;
      this.state.suspendedReason = '';
      this._restartTimestamps = [];
      this.state.restartCountInWindow = 0;
    }
  }

  _recordFailure(err, latency) {
    const now = this.now();
    this.state.probeCount++;
    this.state.lastProbeAt = now;
    this.state.lastProbeStatus = 'fail';
    this.state.lastProbeLatencyMs = latency;
    this.state.consecutiveFailures++;
    this.state.lastFailureAt = now;
    const name = err && err.name ? err.name + ': ' : '';
    this.state.lastError = name + ((err && err.message) || String(err) || 'probe_failed');
    this.logger.warn &&
      this.logger.warn('[watchdog] 核心探活失败 (' + this.state.consecutiveFailures + '/' + this.config.failThreshold + '): ' + this.state.lastError);

    if (this.state.consecutiveFailures >= this.config.failThreshold && !this._recovering && !this.state.suspended) {
      this._triggerRecovery(this.state.lastError).catch((e) => {
        this.logger.error && this.logger.error('[watchdog] recovery 异常:', (e && e.message) || e);
      });
    }
  }

  async _triggerRecovery(reason) {
    if (this._recovering) return;

    let st = {};
    try { st = this.dshManager.getStatus ? this.dshManager.getStatus() : {}; } catch {}
    if (
      this.dshManager.manualStopped || st.manualStopped ||
      this.dshManager.installing || st.installing ||
      this.dshManager.stopping || st.stopping ||
      !st.running || !st.ready
    ) {
      this.logger.log && this.logger.log('[watchdog] 取消自动恢复：核心处于生命周期操作或未运行状态（' + (reason || '') + '）');
      return;
    }

    const now = this.now();
    this._restartTimestamps = this._restartTimestamps.filter((t) => now - t < this.config.restartWindowMs);
    if (this._restartTimestamps.length >= this.config.maxRestarts) {
      if (!this.state.suspended) {
        this.state.suspended = true;
        this.state.suspendedReason =
          '窗口(' + Math.round(this.config.restartWindowMs / 1000) + 's)内已自动重启 ' + this._restartTimestamps.length +
          ' 次，暂停自动恢复以保护系统；请检查插件/配置或手动重启。';
        this.logger.error && this.logger.error('[watchdog] ' + this.state.suspendedReason);
      }
      return;
    }

    this._recovering = true;
    try {
      this._restartTimestamps.push(now);
      this.state.restartCountInWindow = this._restartTimestamps.length;
      this.state.lastRestartAt = now;
      this.logger.warn &&
        this.logger.warn(
          '[watchdog] 检测到 DSH 核心连续 ' + this.state.consecutiveFailures + ' 次探活失败（' + reason +
          '），自动重启核心（窗口内第 ' + this._restartTimestamps.length + '/' + this.config.maxRestarts + ' 次）...'
        );
      const r = await this.dshManager.restart();
      const ok = !!(r && r.ok);
      this.state.lastRestartResult = ok ? 'ok' : ((r && r.error) || 'unknown');
      if (ok) {
        this.state.consecutiveFailures = 0;
        this.state.recoverCount++;
        this.state.lastProbeStatus = 'restart-ok';
        this.logger.log && this.logger.log('[watchdog] 核心已自动重启并恢复');
      } else {
        this.logger.error && this.logger.error('[watchdog] 自动重启失败: ' + this.state.lastRestartResult);
      }
    } catch (e) {
      this.state.lastRestartResult = (e && e.message) || String(e);
      this.logger.error && this.logger.error('[watchdog] 自动重启异常: ' + this.state.lastRestartResult);
    } finally {
      this._recovering = false;
    }
  }

  getStatus() {
    const now = this.now();
    const activeRestarts = this._restartTimestamps.filter((t) => now >= t && now - t < this.config.restartWindowMs).length;
    return Object.assign({
      enabled: this.config.enabled,
      running: this._running,
      paused: this._paused,
      pausedReason: this._pausedReason,
      recovering: this._recovering,
      port: this.port,
      intervalMs: this.config.intervalMs,
      probeTimeoutMs: this.config.probeTimeoutMs,
      failThreshold: this.config.failThreshold,
      maxRestarts: this.config.maxRestarts,
      restartWindowMs: this.config.restartWindowMs
    }, this.state, { restartCountInWindow: activeRestarts });
  }
}

module.exports = {
  DshCoreWatchdog,
  DEFAULT_CONFIG,
  WATCHDOG_DEFAULTS,
  WATCHDOG_BOUNDS,
  resolveWatchdogConfig,
  validateWatchdogInput
};
