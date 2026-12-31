#!/usr/bin/env node
/**
 * 单测：gateway/src/dsh/watchdog.js（DshCoreWatchdog）。
 * 用法: node tests/unit/dsh-watchdog.test.mjs
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const watchdogPath = path.join(root, 'gateway/src/dsh/watchdog.js');
const { DshCoreWatchdog, WATCHDOG_DEFAULTS, resolveWatchdogConfig, validateWatchdogInput } = require(watchdogPath);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { console.log('   ✔ ' + m); pass++; } else { console.log('   ❌ ' + m); fail++; } };
const flush = () => new Promise((r) => setImmediate(r));
const quietLogger = { log() {}, warn() {}, error() {} };

function makeDM(overrides = {}) {
  const dm = {
    ready: true, installing: false, stopping: false, manualStopped: false, startTime: 1000,
    proc: { exitCode: null, killed: false }, restartCalls: 0,
    getStatus() {
      const running = !!(this.proc && this.proc.exitCode === null && !this.proc.killed);
      return { running, ready: this.ready, manualStopped: this.manualStopped, installing: this.installing, stopping: this.stopping, startTime: this.startTime };
    },
    async restart() { this.restartCalls++; return { ok: true }; }
  };
  return Object.assign(dm, overrides);
}

function makeWD(dm, extra = {}) {
  const fetchState = { mode: 'ok', calls: 0 };
  const fetchImpl = async () => { fetchState.calls++; if (fetchState.mode === 'ok') return { status: fetchState.status || 200 }; throw new Error('probe_timeout'); };
  const fakeTimer = { unref() {} };
  const wd = new DshCoreWatchdog(Object.assign({
    dshManager: dm, port: 3079,
    config: { enabled: true, intervalMs: 1000, probeTimeoutMs: 100, failThreshold: 3, maxRestarts: 2, restartWindowMs: 60000 },
    fetch: fetchImpl, setInterval: () => fakeTimer, clearInterval: () => {}, logger: quietLogger
  }, extra));
  return { wd, fetchState };
}

{
  const dm = makeDM(); const { wd, fetchState } = makeWD(dm); wd.start();
  ok((await wd.runOnce()) === true && fetchState.calls === 1 && wd.getStatus().consecutiveFailures === 0 && dm.restartCalls === 0 && wd.getStatus().lastProbeStatus === 'ok', 'A. 健康探活成功不重启');
  wd.stop();
}
{
  const dm = makeDM(); const { wd, fetchState } = makeWD(dm); wd.start();
  fetchState.mode = 'fail'; await wd.runOnce(); await wd.runOnce();
  ok(wd.getStatus().consecutiveFailures === 2 && dm.restartCalls === 0, 'B1. 偶发 2 次失败不重启');
  fetchState.mode = 'ok'; await wd.runOnce();
  ok(wd.getStatus().consecutiveFailures === 0 && dm.restartCalls === 0, 'B2. 恢复后失败清零');
  wd.stop();
}
{
  const dm = makeDM(); const { wd, fetchState } = makeWD(dm); wd.start();
  fetchState.mode = 'fail';
  await wd.runOnce(); await wd.runOnce(); await wd.runOnce(); await flush();
  ok(dm.restartCalls === 1 && wd.getStatus().recoverCount === 1 && wd.getStatus().consecutiveFailures === 0 && wd.getStatus().lastRestartResult === 'ok', 'C. 连续 3 次失败触发自动重启');
  wd.stop();
}
{
  const dm = makeDM({ manualStopped: true }); const { wd, fetchState } = makeWD(dm); wd.start();
  ok((await wd.runOnce()) === null && fetchState.calls === 0, 'D. 手动停止跳过探活');
  wd.stop();
}
{
  const dm = makeDM({ ready: false }); const { wd, fetchState } = makeWD(dm); wd.start();
  await wd.runOnce();
  ok(fetchState.calls === 0, 'E. 未就绪跳过探活');
  wd.stop();
}
{
  const dm = makeDM({ proc: { exitCode: 1, killed: false } }); const { wd, fetchState } = makeWD(dm); wd.start();
  await wd.runOnce();
  ok(fetchState.calls === 0 && dm.restartCalls === 0, 'F. 进程已退出跳过探活');
  wd.stop();
}
{
  const dm = makeDM(); const { wd, fetchState } = makeWD(dm); wd.start();
  fetchState.mode = 'fail';
  for (let c = 0; c < 4; c++) { await wd.runOnce(); await wd.runOnce(); await wd.runOnce(); await flush(); }
  ok(dm.restartCalls === 2 && wd.getStatus().suspended === true && !!wd.getStatus().suspendedReason, 'G. 重启风暴熔断');
  wd.stop();
}
{
  const dm = makeDM(); const { wd, fetchState } = makeWD(dm); wd.start();
  wd.pause('version-switch'); await wd.runOnce();
  ok(fetchState.calls === 0 && wd.getStatus().paused === true && wd.getStatus().pausedReason === 'version-switch', 'H1. pause 跳过探活');
  wd.resume(); await wd.runOnce();
  ok(fetchState.calls === 1, 'H2. resume 后恢复探活');
  wd.stop();
}
{
  const dm = makeDM(); const { wd, fetchState } = makeWD(dm, { config: { enabled: false } });
  wd.start(); await wd.runOnce();
  ok(fetchState.calls === 0 && wd.getStatus().running === false, 'I. disabled 时不探活');
}
{
  const out = execFileSync(process.execPath, ['-e',
    `process.env.DSH_WATCHDOG_FAIL_THRESHOLD='';process.env.DSH_WATCHDOG_TIMEOUT_MS='';process.env.DSH_WATCHDOG_INTERVAL_MS='';const {DEFAULT_CONFIG}=require(${JSON.stringify(watchdogPath)});console.log(JSON.stringify(DEFAULT_CONFIG));`
  ], { encoding: 'utf8' });
  const cfg = JSON.parse(out.trim().split('\n').pop());
  ok(cfg.failThreshold === 3 && cfg.probeTimeoutMs === 12000 && cfg.intervalMs === 30000 && cfg.maxRestarts === 3 && cfg.restartWindowMs === 1800000, 'J. numEnv 空串回退优化后保守默认值 (30s/12s/3/3/30m)');
}
{
  const dm = makeDM(); dm.restart = async function () { this.restartCalls++; return { ok: false, error: 'boom' }; };
  const { wd, fetchState } = makeWD(dm); wd.start(); fetchState.mode = 'fail';
  await wd.runOnce(); await wd.runOnce(); await wd.runOnce(); await flush();
  ok(dm.restartCalls === 1 && wd.getStatus().lastRestartResult === 'boom' && wd.getStatus().recovering === false, 'K. restart 返回失败不卡死');
  wd.stop();
}
{
  const dm = makeDM(); dm.restart = async function () { this.restartCalls++; throw new Error('crash'); };
  const { wd, fetchState } = makeWD(dm); wd.start(); fetchState.mode = 'fail';
  await wd.runOnce(); await wd.runOnce(); await wd.runOnce(); await flush();
  ok(dm.restartCalls === 1 && /crash/.test(String(wd.getStatus().lastRestartResult)) && wd.getStatus().recovering === false, 'L. restart 抛异常不卡死');
  wd.stop();
}
{
  const dm = makeDM(); dm.getStatus = function () { throw new Error('status_boom'); };
  const { wd, fetchState } = makeWD(dm); wd.start();
  ok((await wd.runOnce()) === null && fetchState.calls === 0, 'M. getStatus 异常容错跳过');
  wd.stop();
}
{
  const dm = makeDM(); const { wd, fetchState } = makeWD(dm); wd.start();
  for (const st of [401, 403, 500, 302]) {
    fetchState.status = st; fetchState.mode = 'ok';
    ok((await wd.runOnce()) === true && wd.getStatus().consecutiveFailures === 0, `N. HTTP ${st} 判存活`);
  }
  wd.stop();
}
{
  const dm = makeDM(); const { wd, fetchState } = makeWD(dm, { config: { enabled: true, intervalMs: 1000, probeTimeoutMs: 100, failThreshold: 3, maxRestarts: 1, restartWindowMs: 60000 } });
  wd.start(); fetchState.mode = 'fail';
  for (let i = 0; i < 3; i++) await wd.runOnce(); await flush();
  for (let i = 0; i < 3; i++) await wd.runOnce(); await flush();
  ok(dm.restartCalls === 1 && wd.getStatus().suspended === true, 'O1. 触发熔断');
  fetchState.mode = 'ok'; await wd.runOnce();
  ok(wd.getStatus().suspended === false && wd.getStatus().restartCountInWindow === 0, 'O2. 恢复探活解除熔断');
  wd.stop();
}
{
  const dm = makeDM(); dm.startTime = 1000; const { wd, fetchState } = makeWD(dm); wd.start();
  fetchState.mode = 'fail'; await wd.runOnce(); await wd.runOnce();
  dm.startTime = 2000; await wd.runOnce();
  ok(wd.getStatus().consecutiveFailures === 1, 'P. startTime 变化重置连续失败');
  wd.stop();
}
{
  let fakeNow = 1000000;
  const dm = makeDM();
  const { wd } = makeWD(dm, { now: () => fakeNow, config: { enabled: true, intervalMs: 1000, probeTimeoutMs: 100, failThreshold: 3, maxRestarts: 3, restartWindowMs: 1000 } });
  wd.start();
  wd._restartTimestamps = [fakeNow - 2000];
  ok(wd.getStatus().restartCountInWindow === 0, 'Q1. 过期时间戳不计入');
  wd._restartTimestamps = [fakeNow - 500];
  ok(wd.getStatus().restartCountInWindow === 1, 'Q2. 窗口内时间戳计入');
  wd.stop();
}
{
  const dm = makeDM(); const { wd, fetchState } = makeWD(dm); wd.start();
  fetchState.mode = 'fail'; await wd.runOnce(); await wd.runOnce();
  dm.ready = false; await wd.runOnce();
  ok(wd.getStatus().consecutiveFailures === 0, 'R. 未就绪跳过时清零失败计数');
  wd.stop();
}
{
  const r1 = resolveWatchdogConfig({}, {});
  ok(
    r1.config.enabled === true &&
    r1.config.intervalMs === 30000 &&
    r1.config.probeTimeoutMs === 12000 &&
    r1.sources.intervalMs === 'default' &&
    r1.sources.probeTimeoutMs === 'default',
    'S1. resolveWatchdogConfig 无配置时回落默认保守值'
  );
  const r2 = resolveWatchdogConfig({ intervalMs: 45000, probeTimeoutMs: 20000, enabled: false }, {});
  ok(
    r2.config.enabled === false &&
    r2.config.intervalMs === 45000 &&
    r2.config.probeTimeoutMs === 20000 &&
    r2.sources.enabled === 'persisted' &&
    r2.sources.intervalMs === 'persisted',
    'S2. resolveWatchdogConfig 持久化配置覆盖默认值'
  );
  const r3 = resolveWatchdogConfig(
    { intervalMs: 45000, probeTimeoutMs: 20000, enabled: false },
    { DSH_WATCHDOG_ENABLED: '1', DSH_WATCHDOG_TIMEOUT_MS: '15000', DSH_WATCHDOG_INTERVAL_MS: '' }
  );
  ok(
    r3.config.enabled === true &&
    r3.sources.enabled === 'env' &&
    r3.config.probeTimeoutMs === 15000 &&
    r3.sources.probeTimeoutMs === 'env' &&
    r3.config.intervalMs === 45000 &&
    r3.sources.intervalMs === 'persisted',
    'S3. resolveWatchdogConfig 优先级 env > persisted > default（空 env 不覆盖持久化）'
  );
}
{
  const vOk = validateWatchdogInput({ enabled: true, intervalMs: 60000, probeTimeoutMs: 15000, failThreshold: 5, maxRestarts: 2, restartWindowMs: 600000 });
  ok(vOk.ok === true && vOk.patch.intervalMs === 60000 && vOk.patch.probeTimeoutMs === 15000, 'T1. validateWatchdogInput 合法参数通过');
  const vLow = validateWatchdogInput({ probeTimeoutMs: 100 });
  ok(vLow.ok === false && vLow.field === 'probeTimeoutMs', 'T2. validateWatchdogInput 拦截低于下界 timeout');
  const vHigh = validateWatchdogInput({ intervalMs: 99999999 });
  ok(vHigh.ok === false && vHigh.field === 'intervalMs', 'T3. validateWatchdogInput 拦截超出上界 interval');
  const vFloat = validateWatchdogInput({ failThreshold: 2.5 });
  ok(vFloat.ok === false && vFloat.field === 'failThreshold', 'T4. validateWatchdogInput 拦截非整数');
  const vBoolNum = validateWatchdogInput({ maxRestarts: true });
  ok(vBoolNum.ok === false && vBoolNum.field === 'maxRestarts', 'T5. validateWatchdogInput 拦截布尔误传数字');
}
{
  const intervals = [];
  let cleared = 0;
  const dm = makeDM();
  const { wd, fetchState } = makeWD(dm, {
    setInterval: (_fn, ms) => { intervals.push(ms); return { id: intervals.length, unref() {} }; },
    clearInterval: () => { cleared++; }
  });
  wd.start();
  ok(intervals.length === 1 && intervals[0] === 1000, 'U1. 启动按初始间隔注册定时器');
  wd.updateConfig({ intervalMs: 5000, probeTimeoutMs: 20000 });
  ok(intervals.length === 2 && intervals[1] === 5000 && cleared === 1 && wd.getStatus().probeTimeoutMs === 20000, 'U2. updateConfig 热更新间隔重建定时器');
  wd.updateConfig({ enabled: false });
  ok(wd.getStatus().enabled === false && wd.getStatus().running === false, 'U3. updateConfig 热停用看门狗');
  wd.updateConfig({ enabled: true });
  ok(wd.getStatus().enabled === true && wd.getStatus().running === true && intervals.length === 3, 'U4. updateConfig 热重启看门狗');
  fetchState.mode = 'fail';
  for (let c = 0; c < 3; c++) { await wd.runOnce(); await wd.runOnce(); await wd.runOnce(); await flush(); }
  ok(wd.getStatus().suspended === true, 'U5. 触发熔断');
  wd.updateConfig({}, { unsuspend: true });
  ok(wd.getStatus().suspended === false && wd.getStatus().restartCountInWindow === 0 && wd.getStatus().consecutiveFailures === 0, 'U6. unsuspend 立即解除熔断');
  wd.stop();
}
{
  // V. 在途探活超时期间核心进入 stopping/manualStopped，不误计连续失败
  const dm = makeDM();
  let rejectProbe = null;
  const wd = new DshCoreWatchdog({
    dshManager: dm,
    port: 3079,
    config: { enabled: true, intervalMs: 1000, probeTimeoutMs: 12000, failThreshold: 3, maxRestarts: 3, restartWindowMs: 60000 },
    fetch: () => new Promise((_res, rej) => { rejectProbe = rej; }),
    setInterval: () => ({ unref() {} }),
    clearInterval: () => {},
    logger: quietLogger
  });
  wd.start();
  const p = wd.runOnce();
  dm.stopping = true;
  rejectProbe(new Error('probe_timeout'));
  const res = await p;
  ok(res === null && wd.getStatus().consecutiveFailures === 0 && wd.getStatus().lastProbeStatus === 'skip', 'V. 探活在途遇到主动停止按跳过处理，不计为失败');
  wd.stop();
}
{
  // W. 管理后台 Watchdog HTTP API E2E（GET / POST 热生效 / 持久化 / 环境变量锁定 / resetDefaults / unsuspend）
  const { createApp } = require(path.join(root, 'gateway/src/bootstrap.js'));
  const session = require(path.join(root, 'gateway/src/auth/session.js'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-wd-api-'));
  const prevCfgFile = process.env.GATEWAY_CONFIG_FILE;
  process.env.GATEWAY_CONFIG_FILE = path.join(tmpDir, 'gateway.config.json');
  const authToken = 'WatchdogApiToken#2026';
  session.updateAuthToken(authToken);

  const dmStub = makeDM();
  let wdStub = null;
  let capturedInitOpts = null;

  const app = createApp({
    persisted: { authToken },
    configState: { locked: false, files: [] },
    env: {
      PROXY_PORT: '0',
      DSH_PORT: '3079',
      AUTH_TOKEN: authToken,
      DSH_WATCHDOG_MAX_RESTARTS: '5'
    },
    services: {
      desktopManager: { getStatus: () => ({ enabled: false, running: false }), isEnabled: () => false, stop: async () => {} },
      dshManager: Object.assign(dmStub, {
        autoHealEnabled: true,
        maxAutoHealPerBoot: 5,
        boot: async () => {},
        getCurrentVersion: () => '0.4.1-alpha.1',
        setAutoHeal: () => {},
        stop: async () => {}
      }),
      versionService: { describeProjectVersion: () => ({ version: '1.0.9', versionMismatch: false, sources: [] }) },
      DshCoreWatchdog: function FakeCtor(opts) {
        capturedInitOpts = opts;
        wdStub = new DshCoreWatchdog({
          dshManager: opts.dshManager,
          port: opts.port,
          config: opts.config,
          fetch: async () => ({ status: 200 }),
          setInterval: () => ({ unref() {} }),
          clearInterval: () => {},
          logger: quietLogger
        });
        return wdStub;
      },
      backupService: {},
      pluginManager: { getPlugins: () => ({ ok: true, plugins: [] }) },
      ToolCacheHealer: null
    }
  });
  await app.bootBackgroundServices();
  ok(
    Boolean(wdStub && capturedInitOpts && capturedInitOpts.config?.maxRestarts === 5 && capturedInitOpts.config?.probeTimeoutMs === 12000),
    'W0. bootstrap.bootBackgroundServices 将 runtimeConfig.watchdog 正确传入 DshCoreWatchdog'
  );
  const port = await new Promise((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(0, '127.0.0.1', () => resolve(app.server.address().port));
  });

  try {
    const authH = { Authorization: `Bearer ${authToken}` };

    const g1 = await (await fetch(`http://127.0.0.1:${port}/admin/api/dsh/watchdog`, { headers: authH })).json();
    ok(
      g1.ok === true &&
      g1.config.intervalMs === 30000 &&
      g1.config.probeTimeoutMs === 12000 &&
      g1.config.maxRestarts === 5 &&
      g1.configSource.maxRestarts === 'env' &&
      g1.configSource.probeTimeoutMs === 'default',
      'W1. GET /admin/api/dsh/watchdog 返回保守默认值与 env 锁定来源'
    );

    const pBad = await fetch(`http://127.0.0.1:${port}/admin/api/dsh/watchdog`, {
      method: 'POST',
      headers: { ...authH, 'Content-Type': 'application/json' },
      body: JSON.stringify({ probeTimeoutMs: 50 })
    });
    ok(pBad.status === 400, 'W2. POST 非法越界参数返回 400');

    const pOk = await (await fetch(`http://127.0.0.1:${port}/admin/api/dsh/watchdog`, {
      method: 'POST',
      headers: { ...authH, 'Content-Type': 'application/json' },
      body: JSON.stringify({ intervalMs: 45000, probeTimeoutMs: 18000, failThreshold: 4, maxRestarts: 2 })
    })).json();
    const persistedRaw = JSON.parse(fs.readFileSync(process.env.GATEWAY_CONFIG_FILE, 'utf8'));
    ok(
      pOk.ok === true &&
      pOk.config.intervalMs === 45000 &&
      pOk.config.probeTimeoutMs === 18000 &&
      pOk.config.failThreshold === 4 &&
      pOk.config.maxRestarts === 5 &&
      wdStub.getStatus().intervalMs === 45000 &&
      wdStub.getStatus().probeTimeoutMs === 18000 &&
      persistedRaw.watchdog.intervalMs === 45000 &&
      persistedRaw.watchdog.maxRestarts === undefined,
      'W3. POST 热生效并持久化非锁定项，同时保护 env 锁定的 maxRestarts 不被覆盖'
    );

    const st = await (await fetch(`http://127.0.0.1:${port}/admin/api/status`, { headers: authH })).json();
    ok(
      st.watchdog?.probeTimeoutMs === 18000 &&
      st.watchdogConfig?.intervalMs === 45000 &&
      st.configSource?.watchdogMaxRestarts === 'env' &&
      st.configSource?.watchdogProbeTimeoutMs === 'persisted',
      'W4. /admin/api/status 同步暴露 watchdog 与 watchdogConfig 实时状态'
    );

    wdStub.state.suspended = true;
    wdStub.state.suspendedReason = 'test-trip';
    const pUnsuspend = await (await fetch(`http://127.0.0.1:${port}/admin/api/dsh/watchdog`, {
      method: 'POST',
      headers: { ...authH, 'Content-Type': 'application/json' },
      body: JSON.stringify({ unsuspend: true })
    })).json();
    ok(pUnsuspend.ok === true && pUnsuspend.status.suspended === false, 'W5. POST unsuspend 一键解除熔断');

    const pReset = await (await fetch(`http://127.0.0.1:${port}/admin/api/dsh/watchdog`, {
      method: 'POST',
      headers: { ...authH, 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetDefaults: true })
    })).json();
    ok(
      pReset.ok === true &&
      pReset.config.intervalMs === 30000 &&
      pReset.config.probeTimeoutMs === 12000 &&
      pReset.config.failThreshold === 3 &&
      pReset.config.maxRestarts === 5,
      'W6. POST resetDefaults 恢复非 env 锁定字段为保守默认值'
    );
  } finally {
    wdStub.stop();
    await new Promise((r) => app.server.close(() => r()));
    if (prevCfgFile === undefined) delete process.env.GATEWAY_CONFIG_FILE;
    else process.env.GATEWAY_CONFIG_FILE = prevCfgFile;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

console.log('\n[dsh-watchdog] pass=' + pass + ' fail=' + fail);
process.exit(fail === 0 ? 0 : 1);
