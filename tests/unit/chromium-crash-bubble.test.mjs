#!/usr/bin/env node
/**
 * Chromium 崩溃恢复气泡多层防御单元测试（无需 X 服务器 / Docker）。
 * 覆盖：
 *   1. scripts/chromium-docker 参数与 sh -n 语法
 *   2. Dockerfile /etc/chromium.d/no-crash-bubble 配置与经典 docker build 语法兼容性
 *   3. sanitizeChromiumCrashState() 多 Profile / Local State 修复、字段无损、幂等不改 mtime、异常容错
 *   4. cleanupStaleChromiumLocks() 跨容器断链清理与活跃 Chromium 实例保护
 *
 * 用法: node tests/unit/chromium-crash-bubble.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const dm = require(path.join(ROOT, 'gateway/src/desktop/desktop-manager.js'));
const { sanitizeChromiumCrashState, cleanupStaleChromiumLocks } = dm;

let pass = 0;
let fail = 0;

function check(name, fn) {
  try {
    fn();
    pass++;
    console.log('  ✓ ' + name);
  } catch (err) {
    fail++;
    console.log('  ✗ ' + name + '\n      ' + (err && err.message));
  }
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-chromium-crash-'));

try {
  console.log('\n[1] 启动脚本与 Dockerfile 静态契约');

  check('scripts/chromium-docker 包含 --hide-crash-restore-bubble 且 sh -n 合法', () => {
    const scriptPath = path.join(ROOT, 'scripts/chromium-docker');
    const content = fs.readFileSync(scriptPath, 'utf8');
    assert.ok(content.includes('--hide-crash-restore-bubble'), '缺少 --hide-crash-restore-bubble');
    assert.ok(!content.includes('--disable-session-crashed-bubble'), '不应使用已废弃的 --disable-session-crashed-bubble');
    const syntax = spawnSync('sh', ['-n', scriptPath], { encoding: 'utf8' });
    assert.equal(syntax.status, 0, `sh -n 语法检查失败: ${syntax.stderr}`);
  });

  check('Dockerfile 在 INSTALL_DESKTOP 分支写入 /etc/chromium.d/no-crash-bubble 且兼容经典构建', () => {
    const df = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
    const desktopBlock = /if \[ "\$INSTALL_DESKTOP" = "1" \]; then[\s\S]*?else/.exec(df);
    assert.ok(desktopBlock, '未找到 INSTALL_DESKTOP=1 分支');
    const block = desktopBlock[0];
    assert.ok(block.includes('/etc/chromium.d/no-crash-bubble'), '应在 INSTALL_DESKTOP 分支写入 /etc/chromium.d/no-crash-bubble');
    assert.ok(
      block.includes('export CHROMIUM_FLAGS="${CHROMIUM_FLAGS:-} --hide-crash-restore-bubble"'),
      '应通过 CHROMIUM_FLAGS 追加 --hide-crash-restore-bubble'
    );
    assert.ok(!/<<-?['"]?EOF/.test(block), '不应使用不兼容经典 docker build 的 heredoc 语法');

    // 验证写入 /etc/chromium.d/no-crash-bubble 的片段本身满足 POSIX sh 语法
    const snippetPath = path.join(tmpRoot, 'no-crash-bubble');
    fs.writeFileSync(snippetPath, 'export CHROMIUM_FLAGS="${CHROMIUM_FLAGS:-} --hide-crash-restore-bubble"\n', 'utf8');
    const shCheck = spawnSync('sh', ['-n', snippetPath], { encoding: 'utf8' });
    assert.equal(shCheck.status, 0, `/etc/chromium.d/no-crash-bubble 片段语法无效: ${shCheck.stderr}`);
  });

  check('desktop-manager.js 导出并在拉起 chromium-docker 前调用状态自愈与锁清理', () => {
    assert.equal(typeof sanitizeChromiumCrashState, 'function');
    assert.equal(typeof cleanupStaleChromiumLocks, 'function');
    const src = fs.readFileSync(path.join(ROOT, 'gateway/src/desktop/desktop-manager.js'), 'utf8');
    const idxLock = src.indexOf('cleanupStaleChromiumLocks(this.config.userDataDir)');
    const idxSanitize = src.indexOf('sanitizeChromiumCrashState(this.config.userDataDir)');
    const idxSpawn = src.indexOf("this._spawnTracked('chromium', 'chromium-docker'");
    assert.ok(idxLock > 0 && idxSanitize > 0 && idxSpawn > 0, '缺少关键调用点');
    assert.ok(idxLock < idxSanitize && idxSanitize < idxSpawn, '应先清理锁再自愈状态，随后再拉起 chromium-docker');
  });

  console.log('\n[2] sanitizeChromiumCrashState() 功能与幂等性');

  check('精确修复 Default/Preferences、Profile */Preferences 与 Local State 且无损保留其他字段', () => {
    const dir = path.join(tmpRoot, 'case-repair');
    fs.mkdirSync(path.join(dir, 'Default'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Profile 1'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Profile 2'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Crashpad'), { recursive: true });

    const defaultPrefPath = path.join(dir, 'Default', 'Preferences');
    const profile1PrefPath = path.join(dir, 'Profile 1', 'Preferences');
    const profile2PrefPath = path.join(dir, 'Profile 2', 'Preferences');
    const unrelatedPrefPath = path.join(dir, 'Crashpad', 'Preferences');
    const localStatePath = path.join(dir, 'Local State');

    fs.writeFileSync(defaultPrefPath, JSON.stringify({
      exited_cleanly: false,
      profile: {
        exit_type: 'Crashed',
        exited_cleanly: false,
        name: '默认用户',
        managed_user_id: ''
      },
      browser: { show_home_button: true },
      intl: { accept_languages: 'zh-CN,zh,en' },
      session: { restore_on_startup: 4, startup_urls: ['https://example.com'] }
    }), { mode: 0o600 });

    // Profile 1：缺少顶层 exited_cleanly 且 profile.exit_type 为 Crashed
    fs.writeFileSync(profile1PrefPath, JSON.stringify({
      profile: {
        exit_type: 'Crashed',
        name: '工作空间'
      },
      extensions: { settings: { abcdef: { state: 1 } } }
    }), { mode: 0o600 });

    // Profile 2：缺少 profile 对象，仅顶层 exited_cleanly=false
    fs.writeFileSync(profile2PrefPath, JSON.stringify({
      exited_cleanly: false,
      homepage: 'https://chat.deepseek.com'
    }), { mode: 0o600 });

    // 非 Profile 目录不应被改写
    fs.writeFileSync(unrelatedPrefPath, JSON.stringify({ exited_cleanly: false }));

    // Local State
    fs.writeFileSync(localStatePath, JSON.stringify({
      user_experience_metrics: {
        stability: {
          exited_cleanly: false,
          launch_count: 17,
          page_load_count: 42
        }
      },
      os_crypt: { encrypted_key: 'keep-me-intact' }
    }), { mode: 0o600 });

    const res = sanitizeChromiumCrashState(dir);
    assert.deepEqual(res.errors, []);
    assert.deepEqual(
      res.updated.sort(),
      ['Default/Preferences', 'Local State', 'Profile 1/Preferences', 'Profile 2/Preferences']
    );

    const def = JSON.parse(fs.readFileSync(defaultPrefPath, 'utf8'));
    assert.equal(def.exited_cleanly, true);
    assert.equal(def.profile.exit_type, 'Normal');
    assert.equal(def.profile.exited_cleanly, true);
    assert.equal(def.profile.name, '默认用户');
    assert.deepEqual(def.browser, { show_home_button: true });
    assert.deepEqual(def.intl, { accept_languages: 'zh-CN,zh,en' });
    assert.deepEqual(def.session, { restore_on_startup: 4, startup_urls: ['https://example.com'] });
    assert.equal(fs.statSync(defaultPrefPath).mode & 0o777, 0o600, '应保留原文件权限 0600');

    const p1 = JSON.parse(fs.readFileSync(profile1PrefPath, 'utf8'));
    assert.equal(p1.exited_cleanly, true);
    assert.equal(p1.profile.exit_type, 'Normal');
    assert.equal(p1.profile.exited_cleanly, true);
    assert.equal(p1.profile.name, '工作空间');
    assert.deepEqual(p1.extensions, { settings: { abcdef: { state: 1 } } });

    const p2 = JSON.parse(fs.readFileSync(profile2PrefPath, 'utf8'));
    assert.equal(p2.exited_cleanly, true);
    assert.equal(p2.profile.exit_type, 'Normal');
    assert.equal(p2.profile.exited_cleanly, true);
    assert.equal(p2.homepage, 'https://chat.deepseek.com');

    const unrelated = JSON.parse(fs.readFileSync(unrelatedPrefPath, 'utf8'));
    assert.equal(unrelated.exited_cleanly, false, '非 Profile 目录不得被修改');

    const ls = JSON.parse(fs.readFileSync(localStatePath, 'utf8'));
    assert.equal(ls.user_experience_metrics.stability.exited_cleanly, true);
    assert.equal(ls.user_experience_metrics.stability.launch_count, 17);
    assert.equal(ls.user_experience_metrics.stability.page_load_count, 42);
    assert.equal(ls.os_crypt.encrypted_key, 'keep-me-intact');
  });

  check('幂等性：已是 Normal/true 时不重复改写、不破坏 mtime', () => {
    const dir = path.join(tmpRoot, 'case-idempotent');
    fs.mkdirSync(path.join(dir, 'Default'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Profile 1'), { recursive: true });

    const defaultPrefPath = path.join(dir, 'Default', 'Preferences');
    const profile1PrefPath = path.join(dir, 'Profile 1', 'Preferences');
    const localStatePath = path.join(dir, 'Local State');

    fs.writeFileSync(defaultPrefPath, JSON.stringify({
      exited_cleanly: true,
      profile: { exit_type: 'Normal', exited_cleanly: true, name: 'Clean' }
    }));
    fs.writeFileSync(profile1PrefPath, JSON.stringify({
      exited_cleanly: true,
      profile: { exit_type: 'Normal', exited_cleanly: true }
    }));
    fs.writeFileSync(localStatePath, JSON.stringify({
      user_experience_metrics: { stability: { exited_cleanly: true } }
    }));

    const past = new Date('2025-01-01T00:00:00Z');
    for (const p of [defaultPrefPath, profile1PrefPath, localStatePath]) {
      fs.utimesSync(p, past, past);
    }
    const before = {
      def: fs.statSync(defaultPrefPath).mtimeMs,
      p1: fs.statSync(profile1PrefPath).mtimeMs,
      ls: fs.statSync(localStatePath).mtimeMs
    };

    const res = sanitizeChromiumCrashState(dir);
    assert.deepEqual(res.updated, []);
    assert.deepEqual(res.errors, []);
    assert.equal(fs.statSync(defaultPrefPath).mtimeMs, before.def, 'Default/Preferences mtime 不应变化');
    assert.equal(fs.statSync(profile1PrefPath).mtimeMs, before.p1, 'Profile 1/Preferences mtime 不应变化');
    assert.equal(fs.statSync(localStatePath).mtimeMs, before.ls, 'Local State mtime 不应变化');

    // Local State 缺少 user_experience_metrics 时同样不得改写
    fs.writeFileSync(localStatePath, JSON.stringify({ browser: { enabled: true } }));
    fs.utimesSync(localStatePath, past, past);
    const lsBefore = fs.statSync(localStatePath).mtimeMs;
    const res2 = sanitizeChromiumCrashState(dir);
    assert.deepEqual(res2.updated, []);
    assert.equal(fs.statSync(localStatePath).mtimeMs, lsBefore);
  });

  check('容错性：目录不存在、非法参数、JSON 损坏或类型异常时绝不抛错且继续处理其他文件', () => {
    assert.deepEqual(sanitizeChromiumCrashState(null).updated, []);
    assert.deepEqual(sanitizeChromiumCrashState('').updated, []);
    assert.deepEqual(sanitizeChromiumCrashState(path.join(tmpRoot, 'does-not-exist')).updated, []);

    const notADir = path.join(tmpRoot, 'regular-file');
    fs.writeFileSync(notADir, 'hello');
    assert.deepEqual(sanitizeChromiumCrashState(notADir).updated, []);

    const dir = path.join(tmpRoot, 'case-corrupt');
    fs.mkdirSync(path.join(dir, 'Default'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Profile 1'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Profile 2', 'Preferences'), { recursive: true }); // Preferences 误为目录
    fs.mkdirSync(path.join(dir, 'Profile 3'), { recursive: true });

    // Default 损坏 JSON
    const brokenContent = '{"profile": {"exit_type": "Crashed"';
    fs.writeFileSync(path.join(dir, 'Default', 'Preferences'), brokenContent);
    // Profile 1 根为数组
    fs.writeFileSync(path.join(dir, 'Profile 1', 'Preferences'), '[1, 2, 3]');
    // Profile 3 正常可修复
    fs.writeFileSync(path.join(dir, 'Profile 3', 'Preferences'), JSON.stringify({
      exited_cleanly: false,
      profile: { exit_type: 'Crashed', exited_cleanly: false }
    }));
    // Local State 损坏 JSON
    fs.writeFileSync(path.join(dir, 'Local State'), '{corrupt');

    const res = sanitizeChromiumCrashState(dir);
    assert.deepEqual(res.updated, ['Profile 3/Preferences']);
    assert.equal(res.errors.length, 3, '应记录 3 个损坏文件的非致命告警');
    assert.equal(fs.readFileSync(path.join(dir, 'Default', 'Preferences'), 'utf8'), brokenContent, '损坏文件原样保留');
    const p3 = JSON.parse(fs.readFileSync(path.join(dir, 'Profile 3', 'Preferences'), 'utf8'));
    assert.equal(p3.profile.exit_type, 'Normal');
    assert.equal(p3.profile.exited_cleanly, true);
  });

  console.log('\n[3] cleanupStaleChromiumLocks() 残留锁清理与活跃实例保护');

  check('无活跃 Chromium 时安全清理跨容器断链 SingletonLock / SingletonCookie / SingletonSocket', () => {
    const dir = path.join(tmpRoot, 'case-stale-locks');
    const fakeProc = path.join(tmpRoot, 'fake-proc-empty');
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(fakeProc, { recursive: true });

    // 模拟容器重建后残留的跨主机悬空符号链接
    fs.symlinkSync('old-container-id-12345', path.join(dir, 'SingletonLock'));
    fs.symlinkSync('1234567890', path.join(dir, 'SingletonCookie'));
    fs.symlinkSync('/tmp/.com.google.Chrome.dead/SingletonSocket', path.join(dir, 'SingletonSocket'));

    // 确认 existsSync 对断链确实为 false，但 lstatSync 可见
    assert.equal(fs.existsSync(path.join(dir, 'SingletonLock')), false);
    assert.ok(fs.lstatSync(path.join(dir, 'SingletonLock')).isSymbolicLink());

    const res = cleanupStaleChromiumLocks(dir, { hostname: 'new-container-id', procRoot: fakeProc });
    assert.equal(res.skippedActive, false);
    assert.deepEqual(res.cleaned.sort(), ['SingletonCookie', 'SingletonLock', 'SingletonSocket']);
    for (const f of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
      assert.throws(() => fs.lstatSync(path.join(dir, f)), { code: 'ENOENT' });
    }
  });

  check('同主机 PID 被非 Chromium 进程复用时仍识别为陈旧锁并清理', () => {
    const dir = path.join(tmpRoot, 'case-recycled-pid');
    const fakeProc = path.join(tmpRoot, 'fake-proc-recycled');
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(fakeProc, '4242'), { recursive: true });
    fs.writeFileSync(path.join(fakeProc, '4242', 'cmdline'), '/usr/local/bin/node\0/app/gateway/index.js\0');
    fs.symlinkSync('same-host-4242', path.join(dir, 'SingletonLock'));

    const res = cleanupStaleChromiumLocks(dir, {
      hostname: 'same-host',
      procRoot: fakeProc,
      isPidAlive: (pid) => pid === 4242
    });
    assert.equal(res.skippedActive, false);
    assert.deepEqual(res.cleaned, ['SingletonLock']);
  });

  check('检测到活跃 Chromium 占用时拒绝清理 Singleton 锁避免误伤', () => {
    const dir = path.join(tmpRoot, 'case-active-lock');
    const fakeProc = path.join(tmpRoot, 'fake-proc-active');
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(fakeProc, '5150'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeProc, '5150', 'cmdline'),
      `/usr/lib/chromium/chromium\0--no-sandbox\0--user-data-dir=${dir}\0`
    );
    fs.symlinkSync('same-host-5150', path.join(dir, 'SingletonLock'));
    fs.writeFileSync(path.join(dir, 'SingletonCookie'), 'cookie');

    const res = cleanupStaleChromiumLocks(dir, {
      hostname: 'same-host',
      procRoot: fakeProc,
      isPidAlive: (pid) => pid === 5150
    });
    assert.equal(res.skippedActive, true);
    assert.deepEqual(res.cleaned, []);
    assert.ok(fs.lstatSync(path.join(dir, 'SingletonLock')).isSymbolicLink(), '活跃实例锁不得删除');
    assert.ok(fs.existsSync(path.join(dir, 'SingletonCookie')), '活跃实例 Cookie 锁不得删除');

    // 即使没有 SingletonLock，/proc 中有匹配 --user-data-dir 的活跃 Chromium 也必须跳过
    const dir2 = path.join(tmpRoot, 'case-active-proc');
    const fakeProc2 = path.join(tmpRoot, 'fake-proc-active2');
    fs.mkdirSync(dir2, { recursive: true });
    fs.mkdirSync(path.join(fakeProc2, '6160'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeProc2, '6160', 'cmdline'),
      `/usr/lib/chromium/chromium\0--user-data-dir=${dir2}\0`
    );
    fs.writeFileSync(path.join(dir2, 'SingletonSocket'), 'sock');

    const res2 = cleanupStaleChromiumLocks(dir2, { hostname: 'other-host', procRoot: fakeProc2 });
    assert.equal(res2.skippedActive, true);
    assert.deepEqual(res2.cleaned, []);
    assert.ok(fs.existsSync(path.join(dir2, 'SingletonSocket')));
  });
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
